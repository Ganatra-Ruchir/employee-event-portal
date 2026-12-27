"use client";
import {useCallback,useEffect,useRef,useState} from "react";
import {AlertCircle,CheckCircle2,Clock3,Mail,MessageCircle,RefreshCw,Send,ThumbsDown,ThumbsUp,Users,X} from "lucide-react";
import {useConfirm} from "@/components/ui/confirm-dialog";
import GmailConnection,{istTime} from "./gmail-connection";
import CompanyHandlers from "./company-handlers";

type Row={id:string;email:string;response:string;responded_at:string|null;speaker_name:string;speaker_company:string;event_id:string;event_title:string;event_status:string;starts_at:string;organization:string;state:string;email_status:string;last_error:string;next_try:string|null;sent_at:string|null;sender_ready:boolean};
type Totals={total:number;sent:number;pending:number;failed:number;accepted:number;declined:number;awaiting:number;discussion:number};
type MailState={root:boolean;handler:string|null;canConnect:boolean;enabled:boolean;connected:boolean;needsReconnect:boolean;usedToday:number;limit:number;testMode:boolean};
type History={id:string;action:string;detail:string;created_at:string;kind:string|null;actor:string};
type ActionName="send"|"retry"|"resend"|"revoke";
const EMAIL:Record<string,[string,string]>={not_sent:["Not sent",""],queued:["Waiting","wait"],sending:["Sending","wait"],sent:["Accepted by Gmail","good"],failed:["Failed","bad"],uncertain:["Not confirmed","bad"],superseded:["Not sent",""]};
const RESPONSE:Record<string,[string,string]>={pending:["No answer yet",""],accepted:["Accepted","good"],declined:["Declined","bad"],discussion:["Wants to discuss","wait"],revoked:["Revoked",""]};
const KIND:Record<string,string>={invitation:"Invitation email",revoked:"Withdrawal email",event_update:"Event change email",cancellation:"Cancellation email"};
const HISTORY:Record<string,string>={queued:"was queued",sent:"was accepted by Gmail",failed:"was not sent",uncertain:"was not confirmed",retry_scheduled:"will be tried again",requeued:"is waiting again",superseded:"was no longer needed"};
const EVENTS:Record<string,string>={revoked:"Invitation revoked",answered:"Speaker answered",page_opened:"Invitation page opened",retry_requested:"Retry requested",resend_requested:"Resend requested"};
const istDay=(v:string)=>new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata"}).format(new Date(v));
const none={search:"",event:"",company:"",state:"",email:"",response:"",from:"",to:""};
function Badge({value,map}:{value:string;map:Record<string,[string,string]>}){const [label,tone]=map[value]||[value,""];return <span className={"tr-badge "+tone}>{label}</span>;}

export default function TrackingPage(){
 const confirm=useConfirm();
 const [data,setData]=useState<{rows:Row[];totals:Totals;mail:MailState;truncated:boolean}|null>(null),[error,setError]=useState(""),[loading,setLoading]=useState(true);
 const [filters,setFilters]=useState(none),[busy,setBusy]=useState(""),[note,setNote]=useState<[boolean,string]|null>(null),[history,setHistory]=useState<{row:Row;items:History[]|null;error:string}|null>(null);
 const dialog=useRef<HTMLDialogElement>(null),[mailVersion,setMailVersion]=useState(0);
 const refresh=useCallback(async()=>{
  setLoading(true);setError("");
  try{const r=await fetch("/api/speaker-tracking",{cache:"no-store"}),d=await r.json();if(!r.ok)throw Error(d.error);setData(d);}
  catch(e){setError(e instanceof Error&&e.message?e.message:"Tracking could not be loaded");}
  finally{setLoading(false);}
 },[]);

 useEffect(()=>{void refresh();},[refresh]);
 useEffect(()=>{if(history&&!dialog.current?.open)dialog.current?.showModal();},[history]);
 async function act(row:Row,action:ActionName){
  if(busy)return;
  const ask=action==="resend"?{title:"Send this invitation again?",message:(row.email_status==="uncertain"?"Gmail never confirmed the last email, so "+row.speaker_name+" may receive two. ":"")+"A new email goes to "+row.email+". The link in the earlier email stops working.",confirmLabel:"Send again"}
   :action==="revoke"?{title:"Revoke this invitation?",message:row.speaker_name+" can no longer answer or appear as a confirmed speaker."+(row.sent_at?" They will be told by email if the event is still ahead.":""),confirmLabel:"Revoke invitation",danger:true}:null;
  if(ask&&!(await confirm(ask)).confirmed)return;
  setBusy(row.id);setNote(null);
  try{const r=await fetch("/api/speaker-tracking",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({id:row.id,action})}),d=await r.json();setNote([r.ok&&d.ok,row.speaker_name+": "+(r.ok?d.message:d.error||"That didn't work. Try again.")]);}
  catch{setNote([false,"The portal could not be reached. Refresh to see the current status before trying again."]);}
  finally{setBusy("");setMailVersion(v=>v+1);await refresh();}
 }
 async function openHistory(row:Row){
  setHistory({row,items:null,error:""});
  const show=(items:History[]|null,problem:string)=>setHistory(h=>h?.row.id===row.id?{row,items,error:problem}:h);
  try{const r=await fetch("/api/speaker-tracking/"+encodeURIComponent(row.id),{cache:"no-store"}),d=await r.json();if(!r.ok)throw Error(d.error);show(d.rows,"");}
  catch(e){show(null,e instanceof Error&&e.message?e.message:"The history could not be loaded");}
 }
 const rows=data?.rows||[],totals=data?.totals,mail=data?.mail,set=(key:keyof typeof none,value:string)=>setFilters(f=>({...f,[key]:value}));
 const options=(pick:(r:Row)=>string)=>Array.from(new Set(rows.map(pick).filter(Boolean))).sort((a,b)=>a.localeCompare(b));
 const text=filters.search.trim().toLowerCase();
 const visible=rows.filter(r=>(!text||[r.speaker_name,r.email,r.speaker_company,r.event_title].some(v=>v.toLowerCase().includes(text)))&&(!filters.event||r.event_id===filters.event)&&(!filters.company||r.organization===filters.company)&&(!filters.state||r.state===filters.state)
  &&(!filters.email||(filters.email==="not_sent"?["not_sent","superseded"]:[filters.email]).includes(r.email_status))&&(!filters.response||r.response===filters.response)&&(!filters.from||Boolean(r.sent_at)&&istDay(r.sent_at!)>=filters.from)&&(!filters.to||Boolean(r.sent_at)&&istDay(r.sent_at!)<=filters.to));
 const filtered=Object.values(filters).some(Boolean);
 function buttons(row:Row){
  const open=row.event_status==="published"&&Date.parse(row.starts_at)>Date.now()&&row.response!=="revoked",off=Boolean(busy)||!mail?.enabled||!row.sender_ready;
  const action:[ActionName,string]|null=!open?null:row.email_status==="failed"&&row.response==="pending"?["retry","Retry"]:["not_sent","superseded","queued"].includes(row.email_status)&&row.response==="pending"?["send",row.email_status==="queued"?"Send now":"Send email"]:["sent","uncertain"].includes(row.email_status)&&["pending","discussion"].includes(row.response)?["resend","Resend"]:null;
  return <div className="tr-row-actions">{action&&<button className="ep-button primary" disabled={off} title={off&&!busy?mail?.enabled?"This company's handler needs to allow sending first":"Email sending is switched off":undefined} onClick={()=>void act(row,action[0])}>{busy===row.id?"Working…":action[1]}</button>}
   <button className="ep-button secondary" onClick={()=>void openHistory(row)}>History</button>
   {row.response!=="revoked"&&row.event_status!=="cancelled"&&<button className="ep-button secondary" disabled={Boolean(busy)} onClick={()=>void act(row,"revoke")}>Revoke</button>}</div>;
 }
 const kpis:[string,number|undefined,typeof Mail][]=[["Total invitations",totals?.total,Users],["Emails sent",totals?.sent,Send],["Pending emails",totals?.pending,Clock3],["Failed emails",totals?.failed,AlertCircle],["Accepted",totals?.accepted,ThumbsUp],["Declined",totals?.declined,ThumbsDown],["Awaiting response",totals?.awaiting,Mail],["Discussion requests",totals?.discussion,MessageCircle]];
 const select=(label:string,key:keyof typeof none,items:[string,string][])=><label>{label}<select value={filters[key]} onChange={e=>set(key,e.target.value)}><option value="">All</option>{items.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>;
 return <div className="tr-page">
  <div className="ep-page-head"><div><h1>Tracking</h1><p>Speaker invitations, emails and answers. All times are India time.</p></div><button className="ep-button secondary" disabled={loading} onClick={()=>{setMailVersion(v=>v+1);void refresh();}}><RefreshCw size={16}/> {loading?"Refreshing…":"Refresh status"}</button></div>
  {error&&<div className="ep-error" role="alert">{error}{data?". Showing the last loaded information.":""}</div>}
  <div className="tr-kpis">{kpis.map(([label,value,Icon])=><div className="cc-kpi" key={label}><Icon size={20}/><strong>{value??"–"}</strong><span>{label}</span></div>)}</div>
  {mail?.root?<CompanyHandlers version={mailVersion} onChange={()=>void refresh()}/>:mail?.canConnect?<GmailConnection version={mailVersion} onChange={()=>void refresh()}/>:mail&&(!mail.enabled||!mail.connected||mail.needsReconnect)&&<p className="tr-note bad"><AlertCircle size={18}/>{!mail.enabled?"Email sending is switched off. Invitations are saved but not sent.":mail.handler?"Emails are waiting. "+mail.handler+", your company's handler, needs to sign in with Google and allow sending.":"Your company has no handler yet, so emails are waiting. Ask the website admin to choose one."}</p>}
  {mail?.enabled&&mail.usedToday>=mail.limit&&<p className="tr-note bad"><AlertCircle size={18}/>Today&apos;s limit of {mail.limit} emails is used up. Waiting emails go out tomorrow.</p>}
  {note&&<p className={"tr-note "+(note[0]?"good":"bad")} role={note[0]?"status":"alert"}>{note[0]?<CheckCircle2 size={18}/>:<AlertCircle size={18}/>}{note[1]}</p>}
  <section className="ep-panel tr-list" aria-label="Speaker invitations" aria-busy={loading}>
   <div className="tr-filters"><label className="tr-search">Search<input type="search" value={filters.search} placeholder="Speaker, email, company or event" onChange={e=>set("search",e.target.value)}/></label>
    {select("Event","event",Array.from(new Map(rows.map(r=>[r.event_id,r.event_title]))))}{select("Organisation","company",options(r=>r.organization).map(x=>[x,x]))}{select("State","state",options(r=>r.state).map(x=>[x,x]))}
    {select("Email status","email",Object.entries(EMAIL).filter(([k])=>k!=="superseded").map(([k,v])=>[k,v[0]]))}{select("Response","response",Object.entries(RESPONSE).map(([k,v])=>[k,v[0]]))}
    <label>Sent from<input type="date" value={filters.from} max={filters.to||undefined} onChange={e=>set("from",e.target.value)}/></label><label>Sent to<input type="date" value={filters.to} min={filters.from||undefined} onChange={e=>set("to",e.target.value)}/></label>
    {filtered&&<button className="ep-button secondary" onClick={()=>setFilters(none)}>Clear filters</button>}</div>
   {data?.truncated&&<p className="ep-hint">Showing the newest 1,000 invitations. The totals above include all of them.</p>}
   {!data?<p className="tr-empty" role="status">{loading?"Loading invitations…":"Nothing to show."}</p>:!visible.length?<p className="tr-empty">{rows.length?"No invitations match these filters.":"No speaker invitations yet. Add a speaker with an email address under Optional settings when you create an event."}</p>:
    <div className="tr-scroll"><table className="tr-table"><thead><tr>{["Speaker","Event","Company","Response","Email","Sent","Answered","Actions"].map(h=><th scope="col" key={h}>{h}</th>)}</tr></thead><tbody>{visible.map(r=><tr key={r.id}>
     <td data-label="Speaker"><strong>{r.speaker_name||"Speaker"}</strong><small>{r.email}</small></td><td data-label="Event"><span>{r.event_title}</span><small>{[r.event_status==="published"?"":r.event_status==="draft"?"Draft":"Cancelled",istTime(r.starts_at)].filter(Boolean).join(" · ")}</small></td><td data-label="Company">{r.speaker_company||"—"}</td>
     <td data-label="Response"><Badge value={r.response} map={RESPONSE}/></td><td data-label="Email"><Badge value={r.email_status} map={EMAIL}/>{r.last_error&&["failed","uncertain","queued"].includes(r.email_status)&&<small>{r.last_error}{r.next_try&&Date.parse(r.next_try)>Date.now()?". Next try "+istTime(r.next_try):""}</small>}</td>
     <td data-label="Sent">{istTime(r.sent_at)}</td><td data-label="Answered">{istTime(r.responded_at)}</td><td data-label="Actions">{buttons(r)}</td></tr>)}</tbody></table></div>}
   <p className="ep-hint">“Accepted by Gmail” means Gmail took the email for sending. It doesn&apos;t prove it was delivered or read.</p>
  </section>
  {history&&<dialog ref={dialog} className="evs-confirm tr-history" aria-labelledby="tr-history-title" onClose={()=>setHistory(null)}><div className="evs-confirm-head"><Mail size={22}/><h2 id="tr-history-title">{history.row.speaker_name}</h2><button type="button" aria-label="Close history" onClick={()=>dialog.current?.close()}><X size={18}/></button></div><p>{history.row.event_title}</p>
   {history.error?<p className="ep-error" role="alert">{history.error}</p>:!history.items?<p role="status">Loading history…</p>:!history.items.length?<p>Nothing has happened yet.</p>:<ol>{history.items.map(h=><li key={h.id}><time dateTime={h.created_at}>{istTime(h.created_at)}</time><strong>{EVENTS[h.action]||(KIND[h.kind||""]||"Email")+" "+(HISTORY[h.action]||h.action)}{h.action==="answered"?": "+(RESPONSE[h.detail]?.[0]||h.detail):""}</strong><small>{[h.action==="answered"||h.detail==="Accepted by Gmail"?"":h.detail,h.action==="page_opened"?"Mail security scanners can also open links":"",h.actor?"by "+h.actor:""].filter(Boolean).join(" · ")}</small></li>)}</ol>}</dialog>}
 </div>;
}
