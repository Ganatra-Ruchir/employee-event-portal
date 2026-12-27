"use client";
import {useEffect,useRef,useState} from "react";
import {Trash2} from "lucide-react";
/** Deleting can't be undone, so the company must already be suspended and its name typed in full. */
export default function DeleteCompany({company,accounts,events,onDelete}:{company:{id:string;name:string;status:string};accounts:number;events:number;onDelete:(name:string)=>Promise<string|null>}){
 const dialog=useRef<HTMLDialogElement>(null),[open,setOpen]=useState(false),[typed,setTyped]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState("");
 useEffect(()=>{if(open)dialog.current?.showModal();},[open]);
 const suspended=company.status!=="active",close=()=>{if(!busy){setOpen(false);setTyped("");setError("");}};
 async function submit(e:React.FormEvent){
  e.preventDefault();if(busy||typed.trim()!==company.name)return;setBusy(true);setError("");
  try{const issue=await onDelete(typed.trim());if(issue)setError(issue);}catch{setError("The company could not be deleted. Refresh and check before trying again.");}finally{setBusy(false);}
 }
 return <section className="ep-panel evs-delete-company" aria-labelledby="delete-company-title"><div><h3 id="delete-company-title">Delete company</h3><p className="ep-hint">{suspended?"Permanently removes the company with all its accounts, events and records.":"Suspend the company first. That signs everyone out, and you can still undo it."}</p></div>
  <button type="button" className="ep-button danger" disabled={!suspended} onClick={()=>setOpen(true)}><Trash2 size={16}/> Delete company</button>
  {open&&<dialog ref={dialog} className="evs-confirm" aria-labelledby="delete-company-ask" onCancel={e=>{e.preventDefault();close();}}><form onSubmit={submit}>
   <h2 id="delete-company-ask">Delete {company.name}?</h2>
   <p>This permanently deletes {accounts} {accounts===1?"account":"accounts"}, {events} {events===1?"event":"events"}, and all their registrations, attendance, volunteer hours, invitations and locations. It can&apos;t be undone.</p>
   <label><span>Type <strong>{company.name}</strong> to confirm</span><input autoComplete="off" value={typed} onChange={e=>{setTyped(e.target.value);setError("");}}/></label>
   {error&&<p role="alert" className="ep-error">{error}</p>}
   <div className="evs-confirm-actions"><button type="button" className="ep-button secondary" disabled={busy} onClick={close}>Cancel</button><button type="submit" className="ep-button danger" disabled={busy||typed.trim()!==company.name}>{busy?"Deleting…":"Delete permanently"}</button></div>
  </form></dialog>}
 </section>;
}
