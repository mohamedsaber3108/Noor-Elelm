import { NextRequest, NextResponse } from "next/server";
import {getCurrentUser,isReviewer,sameOrigin} from '@/app/auth';
import { env } from "cloudflare:workers";
import { trialQuestions } from "@/lib/quiz-bank";
import { featureOn, firstCorrectPoints } from "@/lib/settings";
import { approvedQuestions } from "@/lib/question-admin";
import { recordEvent } from "@/lib/events";
export async function POST(request:NextRequest){
 if(!sameOrigin(request))return NextResponse.json({error:'BAD_ORIGIN'},{status:403});
 const db=env.DB;if(!db)return NextResponse.json({error:"DATABASE_UNAVAILABLE"},{status:503});
 if(!await featureOn(db,"feature.game_enabled"))return NextResponse.json({error:"FEATURE_OFF"},{status:503});
 const u=await getCurrentUser();if(!u)return NextResponse.json({error:"SIGN_IN_REQUIRED"},{status:401});
 let body:{questionId?:string;answerKey?:string;token?:string};try{body=await request.json()}catch{return NextResponse.json({error:"INVALID_JSON"},{status:400})}
 const q=[...trialQuestions,...await approvedQuestions(db)].find(x=>x.id===body.questionId); // trial bank plus APPROVED admin questions only
 const keys=body.answerKey?.split(',')||[];
 const valid=!!q&&(q.type==='ordering'||q.type==='matching'?keys.length===q.options.length&&new Set(keys).size===q.options.length&&keys.every(k=>q.options.some(o=>o.key===k)):q.options.some(x=>x.key===body.answerKey));
 if(!valid||!body.token||!body.token.match(/^[0-9a-f-]{36}$/))return NextResponse.json({error:"INVALID_ANSWER"},{status:400});
 const quota=await db.prepare("SELECT COUNT(*) AS total FROM quiz_attempts WHERE user_id=? AND created_at>=datetime('now','-1 hour')").bind(u.userId).first<{total:number}>();
 if((quota?.total??0)>=120)return NextResponse.json({error:'HOURLY_LIMIT'},{status:429});
 // NOOR-U3-02: claiming the token, the attempt and the coin are ONE batch (one transaction), so a failure rolls all three back
 // and the same token can be sent again. The attempt and the coin are inserted only if THIS request claimed the token
 // (quiz_served.attempt_id = our attempt id). The coin is also once per user and question: unique index coin_once_per_question.
 const correct=body.answerKey===q.correct,attemptId=crypto.randomUUID();
 const mine="EXISTS(SELECT 1 FROM quiz_served WHERE token=? AND attempt_id=?)";
 const statements=[
  db.prepare("UPDATE quiz_served SET consumed_at=CURRENT_TIMESTAMP,attempt_id=? WHERE token=? AND user_id=? AND question_id=? AND consumed_at IS NULL AND expires_at>CURRENT_TIMESTAMP").bind(attemptId,body.token,u.userId,q.id),
  db.prepare("INSERT INTO quiz_attempts(id,user_id,question_id,answer_key,correct) SELECT ?,?,?,?,? WHERE "+mine).bind(attemptId,u.userId,q.id,body.answerKey,correct?1:0,body.token,attemptId)];
 // O19-10a: the amount comes from the audited setting points.first_correct; 0 means no new points (no ledger row).
 const points=correct?await firstCorrectPoints(db):0;
 if(points>0)statements.push(db.prepare("INSERT OR IGNORE INTO point_ledger(id,user_id,question_id,kind,delta,attempt_id) SELECT ?,?,?,'FIRST_CORRECT',?,? WHERE "+mine).bind(crypto.randomUUID(),u.userId,q.id,points,attemptId,body.token,attemptId));
 let results;
 try{results=await db.batch(statements)}catch(e){console.error('quiz answer failed',e);return NextResponse.json({error:'ANSWER_FAILED'},{status:500})}
 const claimed=results[0].meta.changes===1;
 if(claimed)await recordEvent(db,"QUIZ_ANSWERED",u.userId,q.id,correct); // S03: off by default, never throws
 let first={correct,coinsAwarded:claimed&&points>0?Number(results[2]?.meta.changes??0)*points:0};
 if(!claimed){
  // Same token again (double submit, parallel submit or a retry after the reply was lost): answer with the FIRST result, no new coin.
  const prior=await db.prepare("SELECT a.correct AS correct FROM quiz_served s JOIN quiz_attempts a ON a.id=s.attempt_id WHERE s.token=? AND s.user_id=? AND s.question_id=?").bind(body.token,u.userId,q.id).first<{correct:number}>();
  if(!prior)return NextResponse.json({error:'INVALID_OR_USED_QUESTION_TOKEN'},{status:409});
  first={correct:prior.correct===1,coinsAwarded:0};
 }
 const balance=await db.prepare("SELECT COALESCE(SUM(delta),0) AS balance FROM point_ledger WHERE user_id=?").bind(u.userId).first<{balance:number}>();
 return NextResponse.json({correct:first.correct,correctKey:q.correct,explanation:q.explanation,source:q.source,balance:balance?.balance??0,coinsAwarded:first.coinsAwarded,trial:true});
}
