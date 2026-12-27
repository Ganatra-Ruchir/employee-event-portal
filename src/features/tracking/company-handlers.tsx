"use client";
import {useCallback,useEffect,useState} from "react";
import {useConfirm} from "@/components/ui/confirm-dialog";
type Manager={id:string;name:string;email:string};
type Company={id:string;name:string;handler_id:string|null;managers:Manager[];mail:"connected"|"reconnect"|"not_connected";waiting:number};
const MAIL:Record<Company["mail"],[string,string]>={connected:["Connected","good"],reconnect:["Needs reconnecting","bad"],not_connected:["Waiting for handler","wait"]};
/** The website admin decides which manager's Google address sends each company's emails. */
export default function CompanyHandlers({version,onChange}:{version:number;onChange:()=>void}){
 const confirm=useConfirm();
 const [items,setItems]=useState<Company[]|null>(null),[error,setError]=useState(""),[note,setNote]=useState(""),[busy,setBusy]=useState("");
 const load=useCallback(async()=>{
  try{const r=await fetch("/api/company-handlers",{cache:"no-store"}),d=await r.json();if(!r.ok)throw Error(d.error);setItems(d.companies);setError("");}
  catch(e){setError(e instanceof Error&&e.message?e.message:"Company handlers could not be loaded");}
 },[]);
 // eslint-disable-next-line react-hooks/set-state-in-effect -- loads the list from the server
 useEffect(()=>{void load();},[load,version]);
 async function choose(c:Company,m:Manager){
  if(busy)return;
  if(c.handler_id&&!(await confirm({title:"Make "+m.name+" the handler of "+c.name+"?",message:"Emails will be sent only from "+m.email+". They wait until "+m.name+" signs in with Google and allows sending. The previous address stops sending at once.",confirmLabel:"Change handler"})).confirmed)return;
  setBusy(c.id);setNote("");
  try{const r=await fetch("/api/company-handlers",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({companyId:c.id,userId:m.id})}),d=await r.json();if(!r.ok)throw Error(d.error);setNote(m.name+" is now the handler of "+c.name+".");await load();onChange();}
  catch(e){setError(e instanceof Error&&e.message?e.message:"The handler could not be changed");}finally{setBusy("");}
 }
 return <section className="ep-panel tr-mail" aria-labelledby="tr-handlers-title">
  <div className="tr-mail-head"><div><h2 id="tr-handlers-title">Company handlers</h2><p>Each company&apos;s emails are sent only from its handler&apos;s Google address. The handler signs in with Google and allows sending once.</p></div></div>
  {error&&<p className="ep-error" role="alert">{error} <button type="button" className="ep-button plain" onClick={()=>void load()}>Try again</button></p>}{note&&<p className="tr-note good" role="status">{note}</p>}
  {!items?!error&&<p role="status">Loading companies…</p>:!items.length?<p>No companies yet.</p>:<div className="tr-scroll"><table className="tr-table"><thead><tr>{["Company","Handler","Sends from","Email"].map(h=><th scope="col" key={h}>{h}</th>)}</tr></thead><tbody>{items.map(c=>{const handler=c.managers.find(m=>m.id===c.handler_id);return <tr key={c.id}>
   <td data-label="Company"><strong>{c.name}</strong></td>
   <td data-label="Handler">{c.managers.length?<select className="tr-handler" aria-label={"Handler of "+c.name} value={handler?.id||""} disabled={Boolean(busy)} onChange={e=>{const m=c.managers.find(x=>x.id===e.target.value);if(m)void choose(c,m);}}>{!handler&&<option value="">Choose a manager</option>}{c.managers.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</select>:<span>Add a manager under Companies</span>}</td>
   <td data-label="Sends from">{handler?.email||"—"}</td>
   <td data-label="Email">{handler?<span className={"tr-badge "+MAIL[c.mail][1]}>{MAIL[c.mail][0]}</span>:<span className="tr-badge bad">No handler</span>}{c.waiting>0&&<small>{c.waiting} waiting</small>}</td></tr>;})}</tbody></table></div>}
 </section>;
}
