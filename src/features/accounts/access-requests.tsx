"use client";
import {useCallback,useEffect,useState} from "react";
import {Check,X} from "lucide-react";
import {useConfirm} from "@/components/ui/confirm-dialog";
import AccountProvision from "./account-provision";
type Request={email:string;full_name:string;requested_at:string};
/** People who signed in with Google but were never added. Only the website admin sees this. */
export default function AccessRequests({companies,onCreate}:{companies:{id:string;name:string;domains:string[]}[];onCreate:(details:Record<string,unknown>)=>Promise<string|null>}){
 const confirm=useConfirm();
 const [items,setItems]=useState<Request[]|null>(null),[error,setError]=useState(""),[notice,setNotice]=useState(""),[busy,setBusy]=useState(""),[open,setOpen]=useState<Request|null>(null);
 const load=useCallback(async()=>{
  try{const r=await fetch("/api/access-requests",{cache:"no-store"}),d=await r.json();if(!r.ok)throw Error(d.error);setItems(d.requests);setError("");}
  catch(e){setError(e instanceof Error&&e.message?e.message:"Access requests could not be loaded");}
 },[]);
 // eslint-disable-next-line react-hooks/set-state-in-effect -- loads the list from the server
 useEffect(()=>{void load();},[load]);
 async function reject(r:Request){
  if(busy||!(await confirm({title:"Reject this request?",message:r.full_name+" ("+r.email+") won't get access. You can still add them yourself later.",confirmLabel:"Reject",danger:true})).confirmed)return;
  setBusy(r.email);setNotice("");
  try{const res=await fetch("/api/access-requests",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({email:r.email})}),d=await res.json();if(!res.ok)throw Error(d.error);setNotice(r.full_name+"'s request was rejected.");await load();}
  catch(e){setError(e instanceof Error&&e.message?e.message:"The request could not be rejected");}finally{setBusy("");}
 }
 return <section className="ep-panel" aria-labelledby="access-requests-title" style={{marginBottom:16}}><h2 id="access-requests-title">Access requests{items?.length?" ("+items.length+")":""}</h2><p className="ep-hint">People who signed in with Google but haven&apos;t been added. They can&apos;t see anything until you approve them.</p>
  {error&&<p role="alert" className="ep-error">{error} <button type="button" className="ep-button plain" onClick={()=>void load()}>Try again</button></p>}{notice&&<p role="status" className="ep-success">{notice}</p>}
  {!items?!error&&<p role="status">Loading requests…</p>:!items.length?<p>No one is waiting.</p>:<div className="ep-table-scroll"><table><thead><tr><th>Person</th><th>Requested</th><th>Action</th></tr></thead><tbody>{items.map(r=><tr key={r.email}><td><strong>{r.full_name}</strong><small>{r.email}</small></td><td>{new Date(r.requested_at).toLocaleString("en-IN",{timeZone:"Asia/Kolkata",day:"numeric",month:"short",hour:"numeric",minute:"2-digit"})}</td><td><div style={{display:"flex",gap:8,flexWrap:"wrap"}}><button type="button" className="ep-button primary" disabled={Boolean(busy)} onClick={()=>{setNotice("");setOpen(r);}}><Check size={15}/> Approve</button><button type="button" className="ep-button secondary" disabled={Boolean(busy)} onClick={()=>void reject(r)}><X size={15}/> Reject</button></div></td></tr>)}</tbody></table></div>}
  {open&&<AccountProvision request={open} companies={companies} onClose={()=>setOpen(null)} onCreate={async details=>{const issue=await onCreate(details);if(!issue){setNotice(open.full_name+" was approved and can now sign in with Google.");setOpen(null);await load();}return issue;}}/>}
 </section>;
}
