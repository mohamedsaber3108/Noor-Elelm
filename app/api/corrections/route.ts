import { NextRequest, NextResponse } from 'next/server';
import { env } from 'cloudflare:workers';
import {clientIp,getCurrentUser,isReviewer,sameOrigin} from '@/app/auth';
import {AUDIT_UNAVAILABLE,auditStatement,runAudited} from '@/lib/audit';
import {featureOn} from '@/lib/settings';
import records from '@/data/archive-summaries.json';
import {recordEvent} from '@/lib/events';
import {triageByReport} from '@/lib/corrections';

const known = new Set((records as {id:string}[]).map(x=>x.id));

export async function POST(req:NextRequest){if(!sameOrigin(req))return NextResponse.json({error:'BAD_ORIGIN'},{status:403});
  const u=await getCurrentUser(); if(!u)return NextResponse.json({error:'SIGN_IN_REQUIRED'},{status:401});
  if(!env.DB)return NextResponse.json({error:'DATABASE_UNAVAILABLE'},{status:503});
  if(!await featureOn(env.DB,'feature.corrections_enabled'))return NextResponse.json({error:'FEATURE_OFF'},{status:503});
  let body:{contentId?:string;message?:string;sourceUrl?:string};
  try{body=await req.json()}catch{return NextResponse.json({error:'INVALID_JSON'},{status:400})}
  const contentId=body.contentId?.trim()||'',message=body.message?.trim()||'',sourceUrl=body.sourceUrl?.trim()||'';
  if(!known.has(contentId)||message.length<20||message.length>2000||sourceUrl.length>500)
    return NextResponse.json({error:'INVALID_REPORT'},{status:400});
  if(sourceUrl){try{const url=new URL(sourceUrl);if(!['https:','http:'].includes(url.protocol))throw Error()}catch{return NextResponse.json({error:'INVALID_URL'},{status:400})}}
  const recent=await env.DB.prepare("SELECT COUNT(*) AS n FROM audit_events WHERE actor_id=? AND action='CORRECTION_REPORT' AND created_at>=datetime('now','-1 day')").bind(u.userId).first<{n:number}>();
  if((recent?.n||0)>=5)return NextResponse.json({error:'DAILY_LIMIT'},{status:429});
  const id=crypto.randomUUID();
  const db=env.DB;
  const done=await runAudited(db,async()=>[await auditStatement(db,{id,actorId:u.userId,actorRole:u.role,action:'CORRECTION_REPORT',targetId:contentId,detail:{message,sourceUrl,status:'OPEN'},source:clientIp(req)})]);
  if(!done)return NextResponse.json({error:AUDIT_UNAVAILABLE},{status:503});
  await recordEvent(db,'CORRECTION_SENT',u.userId,contentId); // S03: id only, never the message
  return NextResponse.json({id,status:'RECEIVED'}, {status:201});
}

export async function GET(){
  const u=await getCurrentUser();if(!u||!isReviewer(u))return NextResponse.json({error:'REVIEWER_ACCESS_REQUIRED'},{status:403});
  if(!env.DB)return NextResponse.json({error:'DATABASE_UNAVAILABLE'},{status:503});
  const rows=await env.DB.prepare("SELECT id,target_id,detail_json,created_at FROM audit_events WHERE action='CORRECTION_REPORT' ORDER BY created_at DESC LIMIT 100").all<{id:string}>();
  // NOOR-ADM-09: each report carries its latest triage (no triage row = OPEN).
  const triage=await triageByReport(env.DB);
  return NextResponse.json({reports:rows.results.map(r=>{const t=triage.get(r.id);return {...r,status:t?.status??'OPEN',triage_note:t?.note??'',triaged_at:t?.at??null}})});
}
