"use client";
import {CORRECTION_CONSENT_AR} from '@/lib/privacy-text';
import {useEffect,useState} from 'react';
import Link from '@/components/full-page-link';
import {AdminShell} from '@/components/admin-shell';
import {AdminState} from '@/components/admin-state';
import {TRIAGE_AR,type TriageStatus} from '@/lib/corrections';

export function CorrectionForm({id}:{id:string}){
 const [message,setMessage]=useState(''),[sourceUrl,setSourceUrl]=useState(''),[state,setState]=useState(''),[busy,setBusy]=useState(false),[off,setOff]=useState(false);
 async function submit(e:React.FormEvent){e.preventDefault();setBusy(true);setState('');try{const r=await fetch('/api/corrections',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({contentId:id,message,sourceUrl})});if(r.status===401){setState('سجّل الدخول أولًا حتى نستطيع متابعة البلاغ معك.');return}if(r.status===503&&(await r.json().catch(()=>({})) as {error?:string}).error==='FEATURE_OFF'){setOff(true);return}if(!r.ok)throw Error();setState('وصل البلاغ إلى سجل المراجعة. شكرًا لتنبيهك.');setMessage('');setSourceUrl('')}catch{setState('تعذر حفظ البلاغ. راجع المدخلات وحاول مرة أخرى.')}finally{setBusy(false)}}
 return <main className="page-main"><div className="page-hero"><span className="eyebrow">الأمانة العلمية</span><h1>أبلغ عن تصحيح.</h1><p>اذكر موضع الخطأ ومرجعًا للتحقق إن توفر. يُحفظ بلاغك للمراجعين ولا يغيّر المادة تلقائيًا.</p></div><div className="correction-panel">{off&&<div role="status" className="error-note"><p lang="ar" dir="rtl">استقبال بلاغات التصحيح متوقف مؤقتًا. حاول لاحقًا.</p><p lang="en" dir="ltr">Correction reports are paused for now. Please try again later.</p></div>}<p>معرّف المادة: <strong dir="ltr">{id}</strong></p><form onSubmit={submit}><label>ما الذي يحتاج تصحيحًا؟<textarea required minLength={20} maxLength={2000} value={message} onChange={e=>setMessage(e.target.value)} placeholder="اشرح المعلومة والسبب والموضع بدقة"/></label><label>رابط مرجع للتحقق (اختياري)<input type="url" value={sourceUrl} onChange={e=>setSourceUrl(e.target.value)} placeholder="https://"/></label><p className="consent-note">{CORRECTION_CONSENT_AR}</p><button className="btn-primary" disabled={busy||message.trim().length<20}>{busy?'جار الحفظ…':'إرسال البلاغ'}</button></form>{state&&<p role="status">{state} {state.startsWith('سجّل')&&<a target="_top" href={'/login?return_to='+encodeURIComponent('/corrections/'+id)}>تسجيل الدخول</a>}</p>}<Link href={'/archive/'+id}>العودة إلى المادة</Link></div></main>
}
type Report={id:string;target_id:string;detail_json:string;created_at:string;status?:TriageStatus;triage_note?:string;triaged_at?:string|null};
/** One report: its text, its status, and the triage buttons (NOOR-ADM-09). A failed save says so and keeps the old status. */
function ReportCard({r,onSaved}:{r:Report;onSaved:()=>void}){
 const [note,setNote]=useState(""),[busy,setBusy]=useState(false),[msg,setMsg]=useState("");
 let d:{message?:string;sourceUrl?:string}={};try{d=JSON.parse(r.detail_json)}catch{}
 const status=r.status??"OPEN";
 async function set(next:TriageStatus){setBusy(true);setMsg("");try{const res=await fetch("/api/admin/corrections",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({id:r.id,status:next,note})});if(res.status===401||res.status===403){setMsg("ليست لديك صلاحية لتغيير حالة البلاغ.");return}if(!res.ok)throw Error();setNote("");onSaved()}catch{setMsg("تعذر حفظ الحالة. حاول مرة أخرى.")}finally{setBusy(false)}}
 return <article className={"triage-"+status.toLowerCase()}><small>{r.created_at} · {r.id}</small><h2><Link href={"/archive/"+r.target_id}>{r.target_id}</Link></h2><p>{d.message}</p>{d.sourceUrl&&<a href={d.sourceUrl} target="_blank" rel="noopener noreferrer">المرجع المقترح</a>}
  <p className="status-chip">الحالة: {TRIAGE_AR[status]}{r.triaged_at?" · "+r.triaged_at:""}{r.triage_note?" · "+r.triage_note:""}</p>
  <label>ملاحظة المراجع (اختيارية)<input value={note} maxLength={500} onChange={e=>setNote(e.target.value)}/></label>
  <div className="triage-actions">{status!=="RESOLVED"&&<button type="button" className="btn-primary" disabled={busy} onClick={()=>set("RESOLVED")}>تم التصحيح</button>}{status!=="DISMISSED"&&<button type="button" className="btn-outline" disabled={busy} onClick={()=>set("DISMISSED")}>لا يلزم تصحيح</button>}{status!=="OPEN"&&<button type="button" className="btn-outline" disabled={busy} onClick={()=>set("OPEN")}>إعادة فتح</button>}</div>
  {msg&&<p role="alert">{msg}</p>}</article>
}
export function CorrectionInbox(){
 const [rows,setRows]=useState<Report[]>([]),[status,setStatus]=useState<"loading"|"ok"|"denied"|"error">("loading"),[tick,setTick]=useState(0),[openOnly,setOpenOnly]=useState(true);
 useEffect(()=>{setStatus("loading");fetch("/api/corrections").then(async r=>{if(r.status===401||r.status===403){setStatus("denied");return}if(!r.ok)throw Error();const d=await r.json() as {reports:Report[]};setRows(d.reports);setStatus("ok")}).catch(()=>setStatus("error"))},[tick]);
 const open=rows.filter(r=>(r.status??"OPEN")==="OPEN"),shown=openOnly?open:rows;
 return <main className="page-main"><AdminShell><div className="page-hero"><span className="eyebrow">لوحة المراجعة</span><h1>بلاغات التصحيح</h1><p>البلاغات محفوظة في سجل التدقيق، ولا تغيّر حالة الاعتماد أو النشر تلقائيًا. كل تغيير في حالة البلاغ يُسجَّل في السجل نفسه.</p></div>{status==="ok"&&<label className="triage-filter"><input type="checkbox" checked={openOnly} onChange={e=>setOpenOnly(e.target.checked)}/> المفتوحة فقط ({open.length.toLocaleString("ar-EG")} من {rows.length.toLocaleString("ar-EG")})</label>}{status==="loading"?<AdminState kind="loading"/>:status==="denied"?<AdminState kind="denied" loginHref="/login?return_to=%2Fadmin%2Fcorrections"/>:status==="error"?<AdminState kind="error" onRetry={()=>setTick(t=>t+1)}/>:!shown.length?<AdminState kind="empty"/>:<div className="correction-list">{shown.map(r=><ReportCard key={r.id} r={r} onSaved={()=>setTick(t=>t+1)}/>)}</div>}</AdminShell></main>
}
