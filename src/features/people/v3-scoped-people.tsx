"use client";
import {useEffect,useRef,useState} from "react";
import {useConfirm} from "@/components/ui/confirm-dialog";

type Entry=Record<string,string|number|null>;
const asText=(value:unknown)=>typeof value==="string"?value:"";
type EmployeeDraft={userId:string;name:string;email:string;department:string;jobTitle:string;phone:string;stateId:string;branchId:string};
/** Same form as shown on the Attendance page. */
const shownId=(id:string)=>id.startsWith("EMP-")?id:"EMP-"+id.slice(0,8);
const emptyDraft:EmployeeDraft={userId:"",name:"",email:"",department:"",jobTitle:"",phone:"",stateId:"",branchId:""};

/** Access control is enforced in /api/v3 using the employee's real membership. */
export default function V3ScopedPeople({members,scope,states,branches,domains,onRefresh}:{members:Entry[];scope:Entry|null;states:Entry[];branches:Entry[];domains:string[];onRefresh:()=>Promise<void>}){
 const confirm=useConfirm();
 const [query,setQuery]=useState(""),[draft,setDraft]=useState<EmployeeDraft>(emptyDraft);
 const [expandedId,setExpandedId]=useState<string|null>(null),[showAll,setShowAll]=useState(false);
 const [busy,setBusy]=useState(false),[error,setError]=useState(""),[success,setSuccess]=useState("");
 const [credentials,setCredentials]=useState<{email:string;temporaryPassword:string;employeeId:string}|null>(null);
 const employees=members.filter(m=>m.level==="employee");
 const visible=employees.filter(m=>[m.full_name,m.email,m.department,m.user_id,shownId(asText(m.user_id))].join(" ").toLowerCase().includes(query.trim().toLowerCase()));
 const selected=employees.find(m=>m.user_id===draft.userId);
 // These open above the list, which can be long, so move the reader to them.
 const formRef=useRef<HTMLFormElement>(null),resultRef=useRef<HTMLDivElement>(null);
 useEffect(()=>{if(draft.userId){formRef.current?.scrollIntoView({block:"nearest"});formRef.current?.querySelector("input")?.focus();}},[draft.userId]);
 useEffect(()=>{if(credentials||error)resultRef.current?.focus();},[credentials,error]);
 const payload=(person:Entry)=>({
  organization_id:asText(scope?.organization_id),country_code:asText(scope?.country_code),
  state_id:asText(person.state_id)||null,branch_id:asText(person.branch_id)||null,user_id:asText(person.user_id)
 });
 async function execute(action:"employeeUpdate"|"employeeStatus"|"employeeReset"|"employeeDelete",person:Entry,fields:Record<string,unknown>={}){
  setBusy(true);setError("");setSuccess("");setCredentials(null);
  try{
   const response=await fetch("/api/v3",{method:"POST",headers:{"Content-Type":"application/json"},cache:"no-store",body:JSON.stringify({action,...payload(person),...fields})});
   const result=await response.json();
   if(!response.ok)throw Error(result.error||"Unable to update employee");
   if(action==="employeeReset"&&result.temporaryPassword)setCredentials({email:result.email,employeeId:result.employeeId,temporaryPassword:result.temporaryPassword});
   try{await onRefresh();}catch{setError("Saved, but refresh failed. Reload before making further changes.");}
   setSuccess(action==="employeeReset"?"New one-time credentials generated.":action==="employeeStatus"?"Employee status updated.":action==="employeeDelete"?"Unused account deleted.":"Employee details updated.");
   if(action==="employeeUpdate"||action==="employeeDelete"){setDraft(emptyDraft);setExpandedId(null);}
  }catch(e){setError(e instanceof Error?e.message:"Unable to update employee");}
  finally{setBusy(false);}
 }
 return <section className="v3-scoped-people" aria-label="Employees assigned to your country or state">
  <div className="v3-daily-actions" style={{justifyContent:"space-between",alignItems:"center"}}>
   <div><h3>Manage assigned employees ({employees.length})</h3><p className="ep-hint">Only employees in your assigned country or state appear here. Employee permissions are checked by the server.</p></div>
   <label>Search employees<input type="search" value={query} onChange={e=>{setQuery(e.target.value);setShowAll(false);setExpandedId(null);setDraft(emptyDraft);}} placeholder="Name, email or employee ID"/></label>
  </div>
  <div ref={resultRef} tabIndex={-1}>
  {error&&<div className="ep-error" role="alert">{error}</div>}
  {success&&<div className="ep-success" role="status">{success}</div>}
  {credentials&&<div className="ep-info" role="status">
   <strong>One-time reset credentials</strong><p>Login email: {credentials.email}</p><p>Employee ID: {credentials.employeeId}</p>
   <p>Temporary password: <code>{credentials.temporaryPassword}</code></p><p>Valid for 24 hours. Share privately; first sign-in requires a new password.</p>
   <button type="button" className="ep-button secondary" onClick={()=>{void navigator.clipboard.writeText(credentials.email+"\n"+credentials.temporaryPassword).catch(()=>setError("Copy unavailable; select the credentials manually."));}}>Copy credentials</button>
   <button type="button" className="ep-button plain" onClick={()=>setCredentials(null)}>Hide credentials</button>
  </div>}
  </div>
  {selected&&<form ref={formRef} className="ep-panel v3-form" onSubmit={e=>{e.preventDefault();void execute("employeeUpdate",selected,{name:draft.name,email:draft.email,department:draft.department,job_title:draft.jobTitle,phone:draft.phone,target_state_id:draft.stateId,target_branch_id:draft.branchId||null});}}>
    <h3>Edit {asText(selected.full_name)}</h3>
    <label>Full name<input required minLength={2} maxLength={100} value={draft.name} onChange={e=>setDraft(d=>({...d,name:e.target.value}))}/></label>
    <label>Work email<input required type="email" maxLength={254} value={draft.email} onChange={e=>setDraft(d=>({...d,email:e.target.value}))}/><small>Approved domains: {domains.join(", ")||"None configured"}. Changing email signs out the account.</small></label>
    <label>Department<input maxLength={100} value={draft.department} onChange={e=>setDraft(d=>({...d,department:e.target.value}))}/></label>
    <label>Job title<input maxLength={100} value={draft.jobTitle} onChange={e=>setDraft(d=>({...d,jobTitle:e.target.value}))}/></label>
    <label>Phone<input type="tel" maxLength={25} value={draft.phone} onChange={e=>setDraft(d=>({...d,phone:e.target.value}))}/></label>
    <label>Assigned state<select required value={draft.stateId} disabled={busy||scope?.level==="state_admin"} onChange={e=>setDraft(d=>({...d,stateId:e.target.value,branchId:""}))}>{states.map(s=><option key={asText(s.id)} value={asText(s.id)}>{s.name}</option>)}</select></label>
    <label>Assigned branch<select value={draft.branchId} disabled={busy} onChange={e=>setDraft(d=>({...d,branchId:e.target.value}))}><option value="">State-wide (no branch)</option>{branches.filter(b=>b.state_id===draft.stateId).map(b=><option key={asText(b.id)} value={asText(b.id)}>{b.name}</option>)}</select></label>
    <div className="v3-daily-actions"><button className="ep-button primary" type="submit" disabled={busy}>Save changes</button><button className="ep-button secondary" type="button" disabled={busy} onClick={()=>setDraft(emptyDraft)}>Cancel</button></div>
   </form>}
  <div className="v3-list">{(showAll?visible:visible.slice(0,5)).map(m=><div key={asText(m.user_id)}>
   <strong>{asText(m.full_name)}</strong>
   <span>{asText(m.email)} · {asText(m.department)||"No department"} · {asText(m.status)||"active"}</span>
   <span>State: {asText(states.find(s=>s.id===m.state_id)?.name)||"Not assigned"} · Branch: {asText(branches.find(b=>b.id===m.branch_id)?.name)||"State-wide"}</span>
   <button type="button" className="ep-button secondary" aria-expanded={expandedId===asText(m.user_id)} onClick={()=>{setExpandedId(v=>v===asText(m.user_id)?null:asText(m.user_id));setDraft(emptyDraft);}}>{expandedId===asText(m.user_id)?"Hide actions":"Manage employee"}</button>
   {expandedId===asText(m.user_id)&&<div className="v3-daily-actions cc-employee-actions">
    <button type="button" className="ep-button secondary" disabled={busy} onClick={()=>{setCredentials(null);setDraft({userId:asText(m.user_id),name:asText(m.full_name),email:asText(m.email),department:asText(m.department),jobTitle:asText(m.job_title),phone:asText(m.phone),stateId:asText(m.state_id),branchId:asText(m.branch_id)});}}>Edit</button>
    <button type="button" className="ep-button secondary" disabled={busy} onClick={async()=>{const status=m.status==="suspended"?"active":"suspended";if((await confirm({title:(status==="suspended"?"Suspend ":"Reactivate ")+asText(m.full_name)+"?",message:status==="suspended"?"This employee will be signed out.":"This employee will be allowed to sign in.",confirmLabel:status==="suspended"?"Suspend":"Reactivate",danger:status==="suspended"})).confirmed)void execute("employeeStatus",m,{status});}}>{m.status==="suspended"?"Reactivate":"Suspend"}</button>
    <button type="button" className="ep-button secondary" disabled={busy} onClick={async()=>{if((await confirm({title:"Reset employee password?",message:"Existing sessions will be signed out for "+asText(m.email)+".",confirmLabel:"Reset password",danger:true})).confirmed)void execute("employeeReset",m);}}>Reset password</button>
    {m.status==="suspended"&&<button type="button" className="ep-button secondary" disabled={busy} onClick={async()=>{if((await confirm({title:"Delete suspended employee?",message:"Only accounts without historical records can be deleted. Otherwise retain the suspended account.",confirmLabel:"Delete employee",danger:true})).confirmed)void execute("employeeDelete",m);}}>Delete employee</button>}
   </div>}
  </div>)}
  {visible.length>5&&<button type="button" className="ep-button secondary" onClick={()=>setShowAll(v=>!v)}>{showAll?"Show first 5":"Show all "+visible.length+" employees"}</button>}
  {!visible.length&&<p>{query?"No employees match your search.":"No employees assigned yet. Use Create employee above."}</p>}</div>
 </section>;
}
