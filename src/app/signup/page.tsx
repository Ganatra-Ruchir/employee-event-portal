"use client";
import {useState} from "react";
import Link from "next/link";
import {ArrowRight,CheckCircle2,ShieldCheck,Clock} from "lucide-react";
import "@/styles/features/signup.css";
export default function SignupPage(){
 const [name,setName]=useState(""),[email,setEmail]=useState(""),[department,setDepartment]=useState("");
 const [password,setPassword]=useState(""),[confirm,setConfirm]=useState("");
 const [message,setMessage]=useState(""),[busy,setBusy]=useState(false),[reference,setReference]=useState("");
 const mail=email.trim().toLowerCase();
 const formattedName=name.trim().replace(/\s+/g," ").replace(/(^|\s)\p{L}/gu,c=>c.toLocaleUpperCase());
 async function submit(e:React.FormEvent){
  e.preventDefault();setMessage("");
  if(password.length<12||password!==confirm){setMessage("Use a password of at least 12 characters and confirm it correctly.");return;}
  setBusy(true);
  try{
   const r=await fetch("/api/portal/register",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({name:formattedName,email:mail,department:department.trim(),password})});
   const data=await r.json();
   if(!r.ok){setMessage(data.error||"Unable to submit your request.");return;}
   if(!data.requestReference){setMessage("Request saved. Contact the platform administrator.");return;}
   setReference(data.requestReference);setPassword("");setConfirm("");
  }catch{setMessage("Connection failed. Try again.");}finally{setBusy(false);}
 }
 return <main className="join-page"><section className="join-wrap">
  <header className="join-top"><Link href="/login">← Back to sign in</Link><strong>Employee Volunteer System</strong></header>
  <div className="join-grid"><article className="join-panel">
   <small>ACCOUNT REQUEST · ADMIN APPROVAL</small>
   <h1>{reference?"Request submitted":"Create your account"}</h1>
   <p>{reference?"Your request is pending. You can sign in after the platform administrator approves it.":"Use your work email and choose a password. Your account requires platform administrator approval."}</p>
   {!reference?<form onSubmit={submit}>
    <label>Full name<input required autoComplete="name" value={name} onChange={e=>setName(e.target.value)} minLength={2} maxLength={100} placeholder="Your full name"/></label>
    <label>Work email<input required type="email" autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="name@company.com"/></label>
    <label>Department (optional)<input value={department} onChange={e=>setDepartment(e.target.value)} maxLength={100} placeholder="HR / IT / Operations"/></label>
    <label>Password<input required type="password" minLength={12} maxLength={128} autoComplete="new-password" value={password} onChange={e=>setPassword(e.target.value)} placeholder="At least 12 characters"/></label>
    <label>Confirm password<input required type="password" minLength={12} maxLength={128} autoComplete="new-password" value={confirm} onChange={e=>setConfirm(e.target.value)}/></label>
    {message&&<div role="alert" className="join-feedback">{message}</div>}
    <button disabled={busy} type="submit">{busy?"Submitting…":"Submit account request"}<ArrowRight size={17}/></button>
   </form>:<div className="join-done">
    <CheckCircle2 size={38}/><strong>Pending approval</strong>
    <p>Save this request reference and share it privately with the platform administrator through a known contact. It expires after 48 hours and is shown only once. Never share your password.</p>
    <code style={{fontSize:18,letterSpacing:1,wordBreak:"break-all"}}>{reference}</code>
    <button type="button" onClick={()=>void navigator.clipboard.writeText(reference).then(()=>setMessage("Reference copied."),()=>setMessage("Select and copy the reference manually."))}>Copy request reference</button>
    {message&&<div role="status">{message}</div>}
    <Link href="/login">Back to sign in</Link>
   </div>}
  </article>
  <aside className="join-panel join-aside"><ShieldCheck size={36}/><h2>Administrator-approved access</h2><p>Only the platform administrator can approve account requests. Manager permissions are based on the approved invitation, not selected during signup.</p><div className="join-tip"><Clock size={18}/> No email code is required. Contact the administrator to confirm your identity and request reference.</div></aside></div>
 </section></main>;
}
