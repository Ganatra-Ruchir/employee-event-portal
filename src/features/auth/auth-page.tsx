"use client";
import {useState} from "react";
import {ArrowLeft, ArrowRight} from "lucide-react";
import {DEMO_PASSWORD} from "@/lib/portal-model";
import type {PortalData} from "@/lib/portal-model";
import {EventArtwork} from "@/features/events/event-artwork";
import {GoogleSignIn,googleSignIn} from "@/features/auth/google-sign-in";
import {Action, FormRow} from "@/components/ui/form-controls";

type AuthView="login"|"signup"|"verify"|"forgot";
export function AuthPage({data,onLogin,onSignup,onVerified,onReset,remoteMode=false,notice="",onBack}:{notice?:string;data:PortalData;onLogin:(email:string,password:string)=>Promise<string|null>;onSignup:(fullName:string,email:string,department:string,password:string)=>Promise<string|null>;onVerified:(id:string)=>void;onReset:(email:string)=>string;remoteMode?:boolean;onBack?:()=>void}){
  const [mode,setMode]=useState<AuthView>("login");
  const [email,setEmail]=useState("");
  const [pass,setPass]=useState("");
  const [name,setName]=useState("");
  const [department,setDepartment]=useState("");
  const [error,setError]=useState("");
  const [message,setMessage]=useState(notice);
  const [verifyId,setVerifyId]=useState("");
  const [busy,setBusy]=useState(false);
  const [showPassword,setShowPassword]=useState(false);
  async function submit(e:React.FormEvent){
    e.preventDefault();setBusy(true);setError("");setMessage("");
    if(mode==="login"){
      const issue=await onLogin(email,pass);if(issue)setError(issue);
    }else if(mode==="signup"){
      const issue=await onSignup(name,email,department,pass);if(issue)setError(issue);
      else if(remoteMode){setMode("login");setMessage("Account created. An administrator must approve it before sign-in.");setPass("");}
      else{const u=data.users.find(p=>p.email===email.toLowerCase().trim());setVerifyId(u?.id||"");setMode("verify");}
    }else if(mode==="forgot"){setMessage(onReset(email));}
    setBusy(false);
  }
  return <div className="ep-auth-layout ep-auth-v2">
    <main className="ep-auth-card" id="sign-in">
      {onBack&&<button type="button" className="ep-back" onClick={onBack}><ArrowLeft size={16}/> Back to events home</button>}
      <div className="ep-auth-heading"><span className="ep-login-mark" aria-hidden="true">E</span><span className="ep-product-name">Employee Volunteer System</span></div>
      <div className="ep-auth-intro">
        <span className="ed-eyebrow">{mode==="login"?"WELCOME BACK":mode==="signup"?"JOIN YOUR COMPANY":mode==="forgot"?"ACCOUNT RECOVERY":"EMAIL VERIFICATION"}</span>
        <h1>{mode==="login"?"Sign in to your events":mode==="signup"?"Join your team":mode==="forgot"?(remoteMode?"Forgot your password?":"Reset your demo password"):"Verify your demo email"}</h1>
        <p className="ep-subtle">{mode==="login"?"Discover events, manage your registrations and bring your team together.":mode==="signup"?"Use your work email. We'll find your organization from its domain.":mode==="forgot"?(remoteMode?"Your password can be reset by an administrator. They give you a temporary password, and you choose a new one when you sign in.":"This prototype can reset a demo password locally. No email is sent."):"Confirm your sample account to continue. Verification is simulated in this browser."}</p>
      </div>
      {mode==="login"&&remoteMode&&googleSignIn&&<GoogleSignIn/>}
      {mode==="forgot"&&remoteMode?<div className="ep-verify-content">
        <ol className="ep-steps"><li><strong>Employees:</strong> ask your company&apos;s event admin to reset your password from their People page.</li><li><strong>Company admins:</strong> ask the Elixir Foundation platform team to reset it from Companies.</li><li>Sign in with the temporary password, then set a new one.</li></ol>
      </div>:mode==="verify"?<div className="ep-verify-content">
        <div className="ep-info">This is demonstration verification, not a real email or security system.</div>
        <Action onClick={()=>{const u=data.users.find(x=>x.email===email.toLowerCase().trim());onVerified(u?.id||verifyId);setMode("login");setMessage("Sample email confirmed. Sign in to continue.");setPass("");}}>Confirm demo email <ArrowRight size={17}/></Action>
      </div>:<form onSubmit={submit} className="ep-auth-form">
        {mode==="signup"&&<><FormRow label="Full name"><input required minLength={2} maxLength={100} autoComplete="name" value={name} onChange={e=>setName(e.target.value)} placeholder="Your full name"/></FormRow><FormRow label="Department"><input value={department} maxLength={100} onChange={e=>setDepartment(e.target.value)} placeholder="e.g. Operations"/></FormRow></>}
        <FormRow label={mode==="signup"?"Work email address":"Email or employee ID"}><input type={mode==="login"?"text":"email"} autoComplete={mode==="login"?"username":"email"} required value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@company.com"/></FormRow>
        {mode!=="forgot"&&<div className="ep-field"><label htmlFor="ep-password">Password</label><div className="ep-password-wrap"><input id="ep-password" type={showPassword?"text":"password"} minLength={6} autoComplete={mode==="login"?"current-password":"new-password"} required value={pass} onChange={e=>setPass(e.target.value)} placeholder="Enter password"/><button type="button" onClick={()=>setShowPassword(v=>!v)} aria-label={showPassword?"Hide password":"Show password"}>{showPassword?"Hide":"Show"}</button></div></div>}
        
        {!remoteMode&&mode==="login"&&<div className="ep-info"><strong>Demo accounts (browser only)</strong><p className="ep-hint">Accounts created in another browser or device are not available here. This demo does not synchronize users or passwords.</p><div>Root: admin@elixir.example</div><div>Common password: <strong>Demo@2026!</strong></div>{["elixir","micron","microsoft"].map(org=><details key={org} className="cc-demo-account-group"><summary>{org==="elixir"?"Elixir Foundation":org==="micron"?"Micron":"Microsoft"}</summary>{["country","state","employee"].map(role=><button key={role} type="button" className="cc-demo-login" onClick={()=>{setEmail(role+"@"+org+".example");setPass(DEMO_PASSWORD);}}>{role==="country"?"Country admin":role==="state"?"State admin":"Employee"} · {role}@{org}.example</button>)}</details>)}</div>}
        {error&&<div role="alert" className="ep-error">{error}</div>}
        {message&&<div role="status" className="ep-success">{message}</div>}
        <button type="submit" className="ep-auth-submit" disabled={busy}>{busy?"Working…":mode==="login"?"Sign in":mode==="signup"?"Create account":"Reset demo password"}<ArrowRight size={18}/></button>
      </form>}
      <div className="ep-auth-links">
        {mode!=="login"&&<button type="button" onClick={()=>{setMode("login");setError("");setMessage("");}}>Back to sign in</button>}
        {mode==="login"&&<><button type="button" onClick={()=>{if(remoteMode){window.location.href="/signup";return;}setMode("signup");setError("");setMessage("");}}>Create an account</button><button type="button" onClick={()=>{setMode("forgot");setError("");setMessage("");}}>Forgot password?</button>{!remoteMode&&<><button type="button" onClick={()=>{const u=data.users.find(p=>p.email===email.toLowerCase().trim()&&!p.verified);if(!u){setError("Enter the email of an unverified demonstration account.");return;}setVerifyId(u.id);setMode("verify");setError("");}}>Verify demo email</button></>}</>}
      </div>
      <p className="ep-auth-footnote">{"Your organization’s event workspace"}</p>
    </main>
    <aside className="ep-auth-aside evs-playful" aria-label="About Employee Volunteer System">
      <div className="ep-auth-aside-content"><div className="evs-auth-art"><EventArtwork category="Volunteering"/></div>
      <h2>Good things happen when teams show up.</h2><p>Find events, save your place and see the difference you make.</p>
      </div>
    </aside>
  </div>;
}
