"use client";
import {useEffect,useRef,useState} from "react";
import {ShieldCheck,X} from "lucide-react";
import {fetchV3Workspace} from "@/lib/client/v3-client-cache";
import type {Person} from "@/lib/portal-model";
type Geography={countries:{organization_id:string;code:string;name:string}[];states:{id:string;organization_id:string;country_code:string;name:string}[];branches:{id:string;organization_id:string;country_code:string;state_id:string;name:string}[]};
export default function AccountApproval({person,companyName,onClose,onApprove}:{person:Person;companyName:string;onClose:()=>void;onApprove:(details:{reference:string;identityConfirmed:boolean;countryCode:string;stateId:string;branchId:string})=>Promise<string|null>}){
 const dialog=useRef<HTMLDialogElement>(null);
 const [geo,setGeo]=useState<Geography|null>(null),[countryChoice,setCountry]=useState(""),[stateChoice,setState]=useState(""),[branch,setBranch]=useState("");
 const [reference,setReference]=useState(""),[confirmed,setConfirmed]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState("");
 useEffect(()=>{dialog.current?.showModal();let active=true;if(!person.pendingManager)void fetchV3Workspace<Geography>({force:true}).then(g=>{if(active)setGeo(g);}).catch(()=>{if(active)setError("Unable to load hierarchy. Close and try again.");});return()=>{active=false;};},[person.pendingManager]);
 // A single location is used automatically and, if the company has none, the server creates one; only a real choice is asked for.
 const countries=(geo?.countries||[]).filter(c=>c.organization_id===person.companyId),country=countries.length===1?countries[0].code:countryChoice,states=(geo?.states||[]).filter(s=>s.organization_id===person.companyId&&s.country_code===country),state=states.length===1?states[0].id:stateChoice,needsChoice=countries.length>1&&!country||states.length>1&&!state,branches=(geo?.branches||[]).filter(b=>b.organization_id===person.companyId&&b.country_code===country&&b.state_id===state);
 async function submit(e:React.FormEvent){e.preventDefault();if(busy||!confirmed||!/^[0-9A-F]{18}$/.test(reference.trim().toUpperCase())||!person.pendingManager&&(!geo||needsChoice))return;setBusy(true);setError("");try{const issue=await onApprove({reference:reference.trim().toUpperCase(),identityConfirmed:confirmed,countryCode:country,stateId:state,branchId:branch});if(issue)setError(issue);}catch{setError("Unable to approve request. Try again.");}finally{setBusy(false);}}
 return <dialog ref={dialog} className="evs-confirm" aria-labelledby="evs-approval-title" onCancel={e=>{e.preventDefault();if(!busy)onClose();}}><form onSubmit={submit}>
 <div className="evs-confirm-head"><ShieldCheck size={22}/><h2 id="evs-approval-title">Review account request</h2><button type="button" aria-label="Close" disabled={busy} onClick={onClose}><X size={18}/></button></div>
 <p><strong>{person.fullName}</strong><br/>{person.email}<br/>{companyName} · {person.pendingManager?"Country manager"+(person.pendingCountry?" ("+person.pendingCountry+")":""):"Employee"}</p>
 {person.pendingManager?<p>Manager access follows the existing invitation. Country permissions cannot be changed here.</p>:<>
 {countries.length>1&&<label>Country<select required value={country} onChange={e=>{setCountry(e.target.value);setState("");setBranch("");}}><option value="">Select country</option>{countries.map(c=><option key={c.code} value={c.code}>{c.name}</option>)}</select></label>}
 {states.length>1&&<label>State<select required value={state} disabled={!country} onChange={e=>{setState(e.target.value);setBranch("");}}><option value="">Select state</option>{states.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>}
 {branches.length>0&&<label>Branch (optional)<select value={branch} disabled={!state} onChange={e=>setBranch(e.target.value)}><option value="">State-wide employee</option>{branches.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label>}
 {geo&&!states.length&&!needsChoice&&<p>This company has no locations yet, so a default “Main office” will be created.</p>}</>}
 <label>Applicant’s request reference<input required autoComplete="off" value={reference} onChange={e=>setReference(e.target.value.toUpperCase())} maxLength={18} pattern="[0-9A-F]{18}" placeholder="18-character reference"/></label>
 <label style={{display:"flex",alignItems:"flex-start",gap:8}}><input type="checkbox" required checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/><span>I independently confirmed this person&apos;s identity using a known contact.</span></label>
 {error&&<p role="alert" className="ep-error">{error}</p>}
 <div className="evs-confirm-actions"><button type="button" className="ep-button secondary" disabled={busy} onClick={onClose}>Cancel</button><button type="submit" className="ep-button primary" disabled={busy||!confirmed||!person.pendingManager&&(!geo||needsChoice)}>{busy?"Approving…":"Approve request"}</button></div></form></dialog>;
}
