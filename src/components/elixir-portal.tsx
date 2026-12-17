"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import PublicLanding from "@/components/public-landing";

import {SDG_NAMES,eventGoal} from "@/lib/employee-impact";
import {previewActor} from "@/lib/v3-preview";
import {navigationForLevel} from "@/lib/v3-navigation";
import {portalPath,eventPath,resolvePortalLocation,needsPortalLogin} from "@/lib/portal-routing";
import {invalidateV3Workspace,fetchV3Workspace} from "@/lib/v3-client-cache";
import {fetchPortalSnapshot,invalidatePortalSnapshot} from "@/lib/portal-client-cache";
import {createDemoData,DEMO_DATA_VERSION} from "@/lib/demo-data";
import {GoingFaces, EventCover} from "@/components/event-discovery";
import dynamic from "next/dynamic";
import {WorkspaceSkeleton,ContextSkeleton,SkeletonContext,InitialSkeleton,LoadingError} from "@/components/workspace-skeleton";
const EventSkeleton=()=> <WorkspaceSkeleton kind="events"/>;
const TableSkeleton=()=> <WorkspaceSkeleton kind="table"/>;
const DashboardSkeleton=()=> <WorkspaceSkeleton kind="dashboard"/>;
const FormSkeleton=()=> <WorkspaceSkeleton kind="form"/>;
const EventQrPanel=dynamic(()=>import("@/components/event-qr-panel"),{loading:FormSkeleton});
const EventFeedback=dynamic(()=>import("@/components/event-feedback"),{loading:FormSkeleton});
const CertificateTemplateEditor=dynamic(()=>import("@/components/certificate-template-editor"),{loading:FormSkeleton});
const ProfileRecognition=dynamic(()=>import("@/components/profile-recognition"),{loading:()=> <WorkspaceSkeleton kind="achievements"/>});
const EmployeeEvents=dynamic(()=>import("@/components/employee-events"),{loading:EventSkeleton});
const EventsWorkspace=dynamic(()=>import("@/components/events-workspace"),{loading:EventSkeleton});
const V3Workspace=dynamic(()=>import("@/components/v3-workspace"),{loading:ContextSkeleton});
const SpeakerGallery=dynamic(()=>import("@/components/speaker-gallery").then(m=>m.SpeakerGallery),{loading:FormSkeleton});
import {CompanyOverview,WorkspaceHeading,WorkspaceSection} from "@/components/admin-workspace";
const RoleDashboard=dynamic(()=>import("@/components/role-dashboard"),{loading:DashboardSkeleton});
const CompanyDirectory=dynamic(()=>import("@/components/admin-directory").then(m=>m.CompanyDirectory),{loading:TableSkeleton});
const PeopleDirectory=dynamic(()=>import("@/components/admin-directory").then(m=>m.PeopleDirectory),{loading:TableSkeleton});
const AccountProvision=dynamic(()=>import("@/components/account-provision"),{loading:FormSkeleton});
const AccountApproval=dynamic(()=>import("@/components/account-approval"),{loading:FormSkeleton});
const AccountDirectory=dynamic(()=>import("@/components/admin-directory").then(m=>m.AccountDirectory),{loading:TableSkeleton});
const InvitationDirectory=dynamic(()=>import("@/components/admin-directory").then(m=>m.InvitationDirectory),{loading:TableSkeleton});
const CompanyApplicationsAdmin=dynamic(()=>import("@/components/company-applications-admin"),{loading:TableSkeleton});
const EmployeeEditor=dynamic(()=>import("@/components/employee-editor").then(m=>m.EmployeeEditor),{loading:FormSkeleton});
import {makeRecurringDrafts} from "@/lib/recurring-events";
import InstallApp from "@/components/install-app";
import {ConfirmProvider,useConfirm} from "@/components/confirm-dialog";
import {PersonAvatar} from "@/components/person-avatar";
import {optimizeLocalAvatar,optimizePngAvatar,MAX_AVATAR_SOURCE_BYTES} from "@/lib/avatar-optimization";
import {EventQuickActions} from "@/components/event-quick-actions";
import {FirstLoginPasswordChange} from "@/components/first-login-password-change";
import {EmployeeEventNotifications} from "@/components/employee-event-notifications";
import {
  ArrowLeft, ArrowRight, CalendarDays, MapPin, ChevronRight, House, SquarePlus, FileText,
  Download, LogOut, Menu, Plus, Search, X, LayoutDashboard, Building2, Users, Mail, UserRound, Network, UserRoundCheck, Award
} from "lucide-react";
import {
  activeRegistrations, canCancel, canRegister, cancelLocally, CATEGORIES, dateText, DEMO_PASSWORD,
  eventAccess, exportCsv, isPersonalDomain, makeId, registrationLabel, registrationState, remainingPlaces,
  registerLocally, registrationsFor, shortDate, signupCompany, toInput, validateEvent,
  waitlistedRegistrations, waitlistPosition, promoteWaitlistLocally
} from "@/lib/portal-model";
import type { Company, EventFormat, EventStatus, Invitation, Person, PortalData, PortalEvent, Role } from "@/lib/portal-model";

type View="impact"|"certificates"|"home"|"achievements"|"events"|"people"|"companies"|"invitations"|"users"|"profile"|"attendance"|"hierarchy"|"event"|"eventForm"|"companyForm";
type AuthView="login"|"signup"|"verify"|"forgot";
const STORE="elixir-events-data-v3",SESSION="elixir-events-session-v2";
/** New events default to 09:00–12:00 local time one week from today, never a fixed date that goes stale. */
function defaultEventWindow(){
  const start=new Date();start.setDate(start.getDate()+7);start.setHours(9,0,0,0);
  const end=new Date(start);end.setHours(12);
  return {startsAt:start.toISOString(),endsAt:end.toISOString()};
}
const initialEvent=(companyId:string,userId:string):PortalEvent=>({
  id:makeId("event"),companyId,title:"",summary:"",description:"",category:"Volunteering",
  format:"in_person",location:"",onlineLink:"",...defaultEventWindow(),capacity:25,deadline:"",
  contactEmail:"",status:"draft",cancellationReason:"",createdBy:userId
});
const roleName=(role:Role)=>role==="platform_admin"?"Platform admin":role==="company_admin"?"Company admin":"Employee";
const pageName=(view:View)=>({impact:"Impact",certificates:"Certificates",
  home:"Discover",achievements:"Achievements",events:"Events",people:"People",companies:"Companies",
  invitations:"Invitations",users:"Accounts",profile:"Profile & settings",attendance:"Attendance",hierarchy:"Hierarchy",event:"Event details",eventForm:"Event form",companyForm:"Company form"
})[view];
const emailOk=(e:string)=>/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e.trim());
const parseDomains=(s:string)=>[...new Set(s.split(/[,\s]+/).map(x=>x.trim().toLowerCase()).filter(Boolean))];
async function encodePassword(password:string,salt=crypto.randomUUID()){
  const raw=new TextEncoder().encode(salt+":"+password);
  const digest=await crypto.subtle.digest("SHA-256",raw);
  return "sha256:"+salt+":"+Array.from(new Uint8Array(digest)).map(b=>b.toString(16).padStart(2,"0")).join("");
}
async function passwordMatches(saved:string,provided:string){
  if(!saved.startsWith("sha256:"))return saved===provided;
  const parts=saved.split(":");
  return await encodePassword(provided,parts[1])===saved;
}
function FormRow({label,children}:{label:string;children:React.ReactNode}){return <label className="ep-field"><span>{label}</span>{children}</label>;}
function Chip({children,tone="neutral"}:{children:React.ReactNode;tone?:"neutral"|"green"|"red"|"orange"}){return <span className={"ep-chip "+tone}>{children}</span>;}
function EmptyState({title,description}:{title:string;description:string}){return <div className="ep-empty"><h3>{title}</h3><p>{description}</p></div>;}
function Action({children,onClick,kind="primary",disabled=false,type="button"}:{children:React.ReactNode;onClick?:()=>void;kind?:"primary"|"secondary"|"plain"|"danger";disabled?:boolean;type?:"button"|"submit"}) {
  return <button className={"ep-button "+kind} type={type} onClick={onClick} disabled={disabled}>{children}</button>;
}

function calendarStamp(iso:string){return new Date(iso).toISOString().replace(/[-:]/g,"").replace(/\.\d{3}/,"");}
function calendarText(s:string){return s.replace(/\\/g,"\\\\").replace(/\n/g,"\\n").replace(/,/g,"\\,").replace(/;/g,"\\;");}
function saveCalendarEvent(event:PortalEvent){
  const contents=["BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//Elixir Foundation//Employee Volunteer System//EN",
    "BEGIN:VEVENT","UID:"+event.id+"@elixir-events.example",
    "DTSTAMP:"+calendarStamp(new Date().toISOString()),
    "DTSTART:"+calendarStamp(event.startsAt),"DTEND:"+calendarStamp(event.endsAt),
    "SUMMARY:"+calendarText(event.title),"DESCRIPTION:"+calendarText(event.summary),
    "LOCATION:"+calendarText(event.format==="online"?"Online":event.location),"END:VEVENT","END:VCALENDAR"].join("\r\n");
  const url=URL.createObjectURL(new Blob([contents],{type:"text/calendar;charset=utf-8"}));
  const anchor=document.createElement("a");anchor.href=url;anchor.download="elixir-event-"+event.id+".ics";anchor.click();URL.revokeObjectURL(url);
}
function googleCalendarUrl(event:PortalEvent){
  const params=new URLSearchParams({action:"TEMPLATE",text:event.title,
    dates:calendarStamp(event.startsAt)+"/"+calendarStamp(event.endsAt),
    details:event.summary,location:event.format==="online"?"Online":event.location});
  return "https://calendar.google.com/calendar/render?"+params.toString();
}
function EventEditor({event,data,now,onSave,onBack}:{event:PortalEvent;data:PortalData;now:number;onSave:(event:PortalEvent)=>Promise<string|null>;onBack:()=>void}){
  const [form,setForm]=useState<PortalEvent>({...event});
  const [error,setError]=useState(""),[busy,setBusy]=useState(false),[uploading,setUploading]=useState(false);
  const [advanced,setAdvanced]=useState(!event.contactEmail),errorRef=useRef<HTMLDivElement>(null);
  const confirm=useConfirm(),isNew=!data.events.some(e=>e.id===event.id);
  const started=!isNew&&Date.parse(event.startsAt)<=now,published=!isNew&&event.status==="published";
  const dirty=JSON.stringify(form)!==JSON.stringify(event),booked=activeRegistrations(event.id,data).length;
  const update=<K extends keyof PortalEvent>(key:K,value:PortalEvent[K])=>setForm(old=>({...old,[key]:value}));
  const fail=(message:string)=>{setError(message);requestAnimationFrame(()=>errorRef.current?.focus());};
  async function leave(){if(busy||uploading)return;if(dirty&&!(await confirm({title:"Discard unsaved changes?",message:"Your event changes have not been saved.",confirmLabel:"Discard changes",danger:true})).confirmed)return;onBack();}
  const [nowInput]=useState(()=>toInput(new Date(Date.now()+60_000).toISOString()));
  function dateChange(key:"startsAt"|"endsAt"|"deadline",value:string){const ms=Date.parse(value);update(key,Number.isFinite(ms)?new Date(ms).toISOString():"");}
  async function uploadBanner(file?:File){
   if(!file||busy||uploading)return;setError("");
   if(!["image/jpeg","image/png","image/webp"].includes(file.type)||file.size>5*1024*1024){fail("Choose a JPG, PNG or WebP image up to 5 MB.");return;}
   setUploading(true);
   try{const image=await createImageBitmap(file);try{const canvas=document.createElement("canvas");canvas.width=1200;canvas.height=675;const ctx=canvas.getContext("2d");if(!ctx)throw Error("Image processor unavailable");const scale=Math.max(1200/image.width,675/image.height),w=image.width*scale,h=image.height*scale;ctx.drawImage(image,(1200-w)/2,(675-h)/2,w,h);const result=canvas.toDataURL("image/webp",.78);if(result.length>1800000)throw Error("Image is too large.");update("bannerDataUrl",result);}finally{image.close();}}catch(e){fail(e instanceof Error?e.message:"Unable to process image.");}finally{setUploading(false);}
  }
  async function submit(e:React.FormEvent<HTMLFormElement>){
    e.preventDefault();if(busy||uploading)return;
    const intent=(e.nativeEvent as SubmitEvent).submitter?.getAttribute("value");
    const status:EventStatus=published||intent==="published"?"published":"draft";
    const start=new Date(form.startsAt),end=new Date(form.endsAt),deadline=form.deadline?new Date(form.deadline):null;
    if(!Number.isFinite(start.getTime())||!Number.isFinite(end.getTime())||deadline&&!Number.isFinite(deadline.getTime())){fail("Enter valid dates and times.");return;}
    if(end<=start){fail("End time must be after start time.");return;}
    if(deadline&&deadline>start){setAdvanced(true);fail("Registration deadline must be before the event starts.");return;}
    if((isNew||start.getTime()!==Date.parse(event.startsAt))&&start.getTime()<=Date.now()){fail("Start time must be in the future.");return;}
    if(started&&(start.getTime()!==Date.parse(event.startsAt)||end.getTime()!==Date.parse(event.endsAt))){fail("An event that has started cannot change its dates.");return;}
    if(status==="published"&&!published&&start.getTime()<=Date.now()){fail("Move the draft to a future date before publishing.");return;}
    if(deadline&&deadline.getTime()!==Date.parse(event.deadline)&&deadline.getTime()<=Date.now()){setAdvanced(true);fail("Registration deadline must be in the future.");return;}
    const next:PortalEvent={...form,status,title:form.title.trim(),description:form.description.trim(),location:form.location.trim(),onlineLink:form.format==="in_person"?"":form.onlineLink.trim(),contactEmail:form.contactEmail.trim(),summary:form.description.trim().replace(/\s+/g," ").slice(0,180),bannerAlt:form.title.trim()+" event banner",startsAt:start.toISOString(),endsAt:end.toISOString(),deadline:deadline?deadline.toISOString():""};
    const issue=validateEvent(next,data);if(issue){if(!emailOk(next.contactEmail))setAdvanced(true);fail(issue);return;}
    setBusy(true);setError("");try{const failure=await onSave(next);if(failure)fail(failure);}catch{fail("Unable to save event. Try again.");}finally{setBusy(false);}
  }
  return <div className="evs-compact-event-editor">
   <div className="evs-editor-head"><button className="ep-back" type="button" disabled={busy||uploading} onClick={()=>void leave()}><ArrowLeft size={16}/> Back</button><div><h1>{isNew?"Create event":"Edit event"}</h1><span className="ep-hint">{isNew?"Event setup":event.title}</span></div>{!isNew&&<Chip tone={published?"green":"neutral"}>{published?"Published":"Draft"}</Chip>}</div>
   <form className="ep-panel ep-form evs-event-form" onSubmit={submit}>
    <fieldset disabled={busy||uploading} className="evs-event-fields">
     <section className="evs-event-form-section"><h2>Event details</h2>
      <FormRow label="Event title"><input required minLength={3} maxLength={160} placeholder="e.g. Community tree planting" value={form.title} onChange={e=>update("title",e.target.value)}/></FormRow>
      <FormRow label="Description"><textarea required rows={3} placeholder="What will volunteers do?" value={form.description} onChange={e=>update("description",e.target.value)}/></FormRow>
      <div className="evs-event-form-grid">
       <FormRow label="Category"><select value={form.category} onChange={e=>update("category",e.target.value)}>{CATEGORIES.map(x=><option key={x}>{x}</option>)}</select></FormRow>
       <FormRow label="Format"><select value={form.format} onChange={e=>update("format",e.target.value as EventFormat)}><option value="in_person">In person</option><option value="online">Online</option><option value="hybrid">Hybrid</option></select></FormRow>
      </div>
      {form.format!=="online"&&<FormRow label="Venue or address"><input required maxLength={300} placeholder="Location" value={form.location} onChange={e=>update("location",e.target.value)}/></FormRow>}
      {form.format!=="in_person"&&<FormRow label="Meeting link"><input type="url" required value={form.onlineLink} onChange={e=>update("onlineLink",e.target.value)} placeholder="https://…"/></FormRow>}
     </section>
     <section className="evs-event-form-section"><div className="evs-event-section-head"><h2>Schedule & capacity</h2><small>Local time</small></div>
      <div className="evs-event-form-grid">
       <FormRow label="Starts"><input required disabled={started} type="datetime-local" min={isNew?nowInput:undefined} value={toInput(form.startsAt)} onChange={e=>dateChange("startsAt",e.target.value)}/></FormRow>
       <FormRow label="Ends"><input required disabled={started} type="datetime-local" value={toInput(form.endsAt)} onChange={e=>dateChange("endsAt",e.target.value)}/></FormRow>
      </div>
      <FormRow label="Maximum participants"><input required min={Math.max(1,booked)} max={100000} type="number" step={1} value={form.capacity} onChange={e=>update("capacity",Number(e.target.value))}/></FormRow>
      {booked>0&&<small className="ep-hint">{booked} already registered</small>}
      {started&&<small className="ep-hint">Schedule is locked because the event has started. Other details remain editable.</small>}
      <label className="ep-check"><input type="checkbox" checked={form.waitlistEnabled!==false} onChange={e=>update("waitlistEnabled",e.target.checked)}/> Allow waitlist</label>
     </section>
     <details className="evs-event-advanced" open={advanced} onToggle={e=>setAdvanced(e.currentTarget.open)}><summary>Optional settings <span>Banner, SDG, deadline, contact</span></summary>
      <div className="evs-event-advanced-body"><div className="evs-event-form-grid">
       <FormRow label="Registration deadline"><input type="datetime-local" value={toInput(form.deadline)} onChange={e=>dateChange("deadline",e.target.value)}/></FormRow>
       <FormRow label="Primary SDG"><select value={eventGoal(form)||0} onChange={e=>update("primarySdg",Number(e.target.value))}><option value={0}>Not assigned</option>{SDG_NAMES.map((name,i)=><option key={i} value={i+1}>SDG {i+1} — {name}</option>)}</select></FormRow>
       <FormRow label="Organiser email"><input type="email" value={form.contactEmail} maxLength={254} onChange={e=>update("contactEmail",e.target.value)}/></FormRow>
       <FormRow label="Event banner (up to 5 MB)"><input type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>void uploadBanner(e.target.files?.[0])}/></FormRow>
      </div>{form.bannerDataUrl&&<div className="evs-event-banner"><Image src={form.bannerDataUrl} width={280} height={158} unoptimized alt="Event banner preview"/><Action kind="secondary" onClick={()=>update("bannerDataUrl","")}>Remove banner</Action></div>}</div>
     </details>
    </fieldset>
    {error&&<div className="ep-error" role="alert" ref={errorRef} tabIndex={-1}>{error}</div>}
    <div className="evs-event-form-footer"><button type="button" className="ep-button secondary" disabled={busy||uploading} onClick={()=>void leave()}>Cancel</button><div>{published?<button type="submit" value="published" className="ep-button primary" disabled={busy||uploading}>{busy?"Saving…":"Save changes"}</button>:<><button type="submit" value="draft" className="ep-button secondary" disabled={busy||uploading}>{busy?"Saving…":"Save draft"}</button><button type="submit" value="published" className="ep-button primary" disabled={busy||uploading}>Publish event</button></>}</div></div>
   </form>
  </div>;
}
function CompanyEditor({company,data,onSave,onBack}:{company?:Company;data:PortalData;onSave:(company:Company)=>void;onBack:()=>void}){
  const [name,setName]=useState(company?.name||"");
  const [domains,setDomains]=useState((company?.domains||[]).join(", "));
  const [error,setError]=useState("");
  function submit(e:React.FormEvent){
    e.preventDefault();const ds=parseDomains(domains);
    if(name.trim().length<3){setError("Enter a company name with at least three characters.");return;}
    if(ds.length===0||ds.some(d=>!/^([a-z0-9-]+\.)+[a-z]{2,}$/.test(d))){setError("Enter valid company email domains separated by commas.");return;}
    const personal=ds.find(isPersonalDomain);
    if(personal){setError(personal+" is a public email provider. Anyone can create an address there, so it can't be an organization's work domain.");return;}
    const conflict=data.companies.some(c=>c.id!==company?.id&&c.domains.some(d=>ds.includes(d)));
    if(conflict){setError("A domain is already assigned to another company.");return;}
    onSave({id:company?.id||makeId("company"),name:name.trim(),domains:ds,status:company?.status||"active",createdAt:company?.createdAt||new Date().toISOString()});
  }
  return <><button className="ep-back" onClick={onBack}><ArrowLeft size={16}/> Back to organizations</button>
    <WorkspaceHeading eyebrow="PARTNER MANAGEMENT" title={company?"Edit organization":"Add organization"} description="Manage the partner identity and its approved work email domains."/>
    <form onSubmit={submit} className="ep-panel ep-form aw-organization-editor">
      <span className="ed-eyebrow">ORGANIZATION INFORMATION</span>
      <h2>Company details</h2>
      <FormRow label="Company name"><input required value={name} onChange={e=>setName(e.target.value)}/></FormRow>
      <FormRow label="Work email domains (comma separated)"><textarea rows={3} required value={domains} onChange={e=>setDomains(e.target.value)} placeholder="northwind.example, northwind-group.example"/></FormRow>
      <p className="ep-hint">To change a company email domain, add the new domain first, update existing account emails, then remove the old domain. Domains still used by accounts cannot be removed.</p>
      {error&&<div className="ep-error" role="alert">{error}</div>}
      <div className="ep-actions"><Action kind="secondary" onClick={onBack}>Discard</Action><Action type="submit">Save company</Action></div>
    </form>
  </>;
}
function AuthPage({data,onLogin,onSignup,onVerified,onReset,remoteMode=false,onBack}:{data:PortalData;onLogin:(email:string,password:string)=>Promise<string|null>;onSignup:(fullName:string,email:string,department:string,password:string)=>Promise<string|null>;onVerified:(id:string)=>void;onReset:(email:string)=>string;remoteMode?:boolean;onBack?:()=>void}){
  const [mode,setMode]=useState<AuthView>("login");
  const [email,setEmail]=useState("");
  const [pass,setPass]=useState("");
  const [name,setName]=useState("");
  const [department,setDepartment]=useState("");
  const [error,setError]=useState("");
  const [message,setMessage]=useState("");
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
      {mode==="forgot"&&remoteMode?<div className="ep-verify-content">
        <ol className="ep-steps"><li><strong>Employees:</strong> ask your company&apos;s event admin to reset your password from their People page.</li><li><strong>Company admins:</strong> ask the Elixir Foundation platform team to reset it from Accounts.</li><li>Sign in with the temporary password, then set a new one.</li></ol>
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
    <aside className="ep-auth-aside" aria-label="About Employee Volunteer System">
      <div className="ep-auth-aside-content"><span className="ep-auth-side-label">EVENTS THAT BRING TEAMS TOGETHER</span>
      <h2>Good events start with people.</h2><p>Volunteering, learning and connecting—with everything your team needs in one place.</p>
      <div className="ep-auth-feature-card"><div className="ep-auth-card-art"><span>COMMUNITY</span><strong>Make room for meaningful moments.</strong></div>
       <div className="ep-auth-feature-footer"><span><CalendarDays size={16}/> Events & volunteering</span><span><ArrowRight size={17}/></span></div>
      </div>
      <div className="ep-auth-side-bottom">For company employees, event hosts and Elixir Foundation.</div>
      </div>
    </aside>
  </div>;
}

export default function ElixirPortal(){return <ConfirmProvider><PortalApplication/></ConfirmProvider>;}
function PortalApplication(){
  const confirmAction=useConfirm();
  const [data,setData]=useState<PortalData>(()=>({companies:[],users:[],events:[],registrations:[],invitations:[]}));
  const [remote,setRemote]=useState(false);
  const [remoteRole,setRemoteRole]=useState<"root"|"country_admin"|"state_admin"|"employee"|null>(null);
  const [remoteStateId,setRemoteStateId]=useState<string|null>(null);
  const [remoteCountryCode,setRemoteCountryCode]=useState<string|null>(null);
  const [remoteError,setRemoteError]=useState("");
  const [session,setSession]=useState<string|null>(null);
  const [ready,setReady]=useState(false);
  const [now,setNow]=useState(0);
  const [view,setView]=useState<View>("home");
  const [selectedEvent,setSelectedEvent]=useState<string|null>(null);
  const [selectedCompany,setSelectedCompany]=useState<string|null>(null);
  const [editingEvent,setEditingEvent]=useState<PortalEvent|null>(null);
  const [editingCompany,setEditingCompany]=useState<Company|null>(null);
  const [notice,setNotice]=useState("");
  const [directorySearch,setDirectorySearch]=useState("");
  const [,setSignedOut]=useState(false);
  const [showAuth,setShowAuth]=useState(false);
  useEffect(()=>{void Promise.resolve().then(()=>{if(needsPortalLogin(window.location.pathname,window.location.search))setShowAuth(true);});},[]);
  const [showAttendees,setShowAttendees]=useState(false);
  const [accountMenuOpen,setAccountMenuOpen]=useState(false);
  const accountMenuRef=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    if(!accountMenuOpen)return;
    const onPointer=(event:PointerEvent)=>{if(!accountMenuRef.current?.contains(event.target as Node))setAccountMenuOpen(false);};
    const onKey=(event:KeyboardEvent)=>{if(event.key==="Escape")setAccountMenuOpen(false);};
    document.addEventListener("pointerdown",onPointer);
    document.addEventListener("keydown",onKey);
    return ()=>{document.removeEventListener("pointerdown",onPointer);document.removeEventListener("keydown",onKey);};
  },[accountMenuOpen]);

  const [menu,setMenu]=useState(false);
  const [inviteEmail,setInviteEmail]=useState("");
  const [inviteName,setInviteName]=useState("");
  const [inviteCompany,setInviteCompany]=useState("");
  const [inviteCountry,setInviteCountry]=useState("");
  const [inviteCountries,setInviteCountries]=useState<{organization_id:string;code:string;name:string}[]>([]);
  const [inviteError,setInviteError]=useState("");
  const [approvalPerson,setApprovalPerson]=useState<Person|null>(null);
  const [profileMode,setProfileMode]=useState<"view"|"edit"|"security">("view");
  const [profileName,setProfileName]=useState<string|null>(null);
  const [profileDepartment,setProfileDepartment]=useState<string|null>(null);
  const [profileJobTitle,setProfileJobTitle]=useState<string|null>(null);
  const [profilePhone,setProfilePhone]=useState<string|null>(null);
  const [profilePhotoBusy,setProfilePhotoBusy]=useState(false);
  const [photoError,setPhotoError]=useState("");
  const [photoSuccess,setPhotoSuccess]=useState("");
  const [editingEmployeeId,setEditingEmployeeId]=useState<string|null>(null);
  const [rootEditId,setRootEditId]=useState<string|null>(null);
  const [employeeFilter,setEmployeeFilter]=useState("All");
  const [profilePw,setProfilePw]=useState("");
  const [profileCurrentPw,setProfileCurrentPw]=useState("");
  const [provisionOpen,setProvisionOpen]=useState(false);
  const [resetResult,setResetResult]=useState<{email:string;temporaryPassword:string}|null>(null);
  const [profilePwConfirm,setProfilePwConfirm]=useState("");
  const [profileError,setProfileError]=useState("");
  const [profileSuccess,setProfileSuccess]=useState("");
  useEffect(()=>{
    void Promise.resolve().then(async()=>{
      if(process.env.NEXT_PUBLIC_PORTAL_DATABASE_ENABLED!=="true"){
        let restored=createDemoData();let savedSession:string|null=null;
        try{
          const saved=localStorage.getItem(STORE);savedSession=localStorage.getItem(SESSION);
          if(saved){const parsed=JSON.parse(saved) as PortalData;
            if(parsed.v3?.demoVersion===DEMO_DATA_VERSION){restored=parsed;}
            else if(Array.isArray(parsed.users)&&Array.isArray(parsed.companies)){
              try{localStorage.setItem(STORE+"-before-expanded-demo",saved);localStorage.setItem(STORE+"-before-expanded-demo-session",savedSession||"");}
              catch{setData(parsed);setSession(savedSession);setNotice("Browser storage is full. Previous sample data was retained. Export or clear storage before loading the larger demo.");setNow(Date.now());setReady(true);return;}
              // Older demo accounts remain in the backup; use the new three-company demo.
              if(savedSession!=="platform")savedSession=null;
            }
          }
          localStorage.setItem(STORE,JSON.stringify(restored));
          if(!savedSession)localStorage.removeItem(SESSION);
        }catch{}
        setData(restored);setSession(savedSession);setNow(Date.now());setReady(true);return;
      }
      try{
        const {ok,payload}=await fetchPortalSnapshot();
        setRemote(true);
        if(!ok || payload.enabled!==true){
          setRemoteError(payload.error||"The PostgreSQL portal is not configured. Contact the platform administrator.");
          setReady(true);return;
        }
        if(payload.data)setData(payload.data);
        setRemoteRole(payload.accessLevel||null);
        setRemoteStateId(payload.accessStateId||null);
        setRemoteCountryCode(payload.accessCountryCode||null);
        setSession(payload.currentId||null);
        setNow(Date.now());setReady(true);return;
      }catch{
        setRemote(true);setRemoteError("Unable to connect to the PostgreSQL portal. Refresh to retry.");
        setReady(true);return;
      }
    });
  },[]);
  useEffect(()=>{if(remote||!session)return;const timer=window.setInterval(()=>setNow(Date.now()),30000);return ()=>window.clearInterval(timer);},[remote,session]);
  const requestRevision=useRef(0),activeWrites=useRef(0);
  const [savingAction,setSavingAction]=useState(false);
  // Refresh the database feed while employees are signed in so newly
  // published events also reach the reminder bell without reloading.
  useEffect(()=>{
    if(!remote||!session)return;
    let disposed=false,running=false,lastAttempt=Date.now();
    const refresh=async()=>{
      if(disposed||running||activeWrites.current||document.visibilityState!=="visible"||Date.now()-lastAttempt<55_000)return;
      lastAttempt=Date.now();running=true;const revision=requestRevision.current;
      try{
        const {ok,payload}=await fetchPortalSnapshot();
        if(disposed||revision!==requestRevision.current||activeWrites.current||!ok)return;
        if(payload.enabled&&payload.currentId===session&&payload.data){
          setData(payload.data);setNow(Date.now());
          setRemoteRole(payload.accessLevel||null);setRemoteStateId(payload.accessStateId||null);setRemoteCountryCode(payload.accessCountryCode||null);
        }
      }catch{}finally{running=false;}
    };
    const timer=window.setInterval(()=>void refresh(),60_000);
    document.addEventListener("visibilitychange",refresh);
    return ()=>{disposed=true;window.clearInterval(timer);document.removeEventListener("visibilitychange",refresh);};
  },[remote,session]);
  const remoteRequest=async(action:string,args:Record<string,unknown>={}):Promise<{error?:string;data?:PortalData;currentId?:string;message?:string;accessLevel?:"root"|"country_admin"|"state_admin"|"employee";accessStateId?:string|null;accessCountryCode?:string|null}>=>{
    if(activeWrites.current)return {error:"Another change is being saved. Try again shortly."};
    activeWrites.current++;setSavingAction(true);requestRevision.current++;invalidatePortalSnapshot();
    try{
      const r=await fetch("/api/portal",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action,args}),cache:"no-store"});
      const result=await r.json();
      if(!r.ok)return {error:result.error||"Request failed"};
      return result;
    }catch{return {error:"Unable to reach the database server"};}finally{activeWrites.current--;setSavingAction(false);requestRevision.current++;invalidatePortalSnapshot();}
  };
  const remoteRefresh=async()=>{
    try{
      const {ok,payload:json}=await fetchPortalSnapshot();
      if(ok&&json.data){setData(json.data);setRemoteRole(json.accessLevel||null);setRemoteStateId(json.accessStateId||null);setRemoteCountryCode(json.accessCountryCode||null);setSession(json.currentId||null);return true;}
    }catch{}
    return false;
  };
  const remoteAction=async(action:string,args:Record<string,unknown>={},success="Saved")=>{
    const result=await remoteRequest(action,args);
    if(result.error){setNotice(result.error);return false;}
    invalidateV3Workspace();
    if(result.data)setData(result.data);
    else if(!await remoteRefresh()){setNotice("Saved, but unable to refresh the workspace. Refresh to view the latest data.");return false;}
    if(result.accessLevel)setRemoteRole(result.accessLevel);
    if(result.accessStateId!==undefined)setRemoteStateId(result.accessStateId||null);
    if(result.accessCountryCode!==undefined)setRemoteCountryCode(result.accessCountryCode||null);
    if(success)setNotice(success);return true;
  };
  const save=(newData:PortalData)=>{
    if(remote){setNotice("Database mode requires a server action.");return false;}
    try{localStorage.setItem(STORE,JSON.stringify(newData));setData(newData);return true;}
    catch{setNotice("Browser storage is full. Try smaller photos or remove unused images. Your changes were not saved.");return false;}
  };
  const flash=(message:string)=>{setNotice(message);};
  const current=data.users.find(p=>p.id===session)||null;
  const company=current?.companyId?data.companies.find(c=>c.id===current.companyId)||null:null;
  const portalBrand=company?.name?`Employee Volunteer System | ${company.name}`:"Employee Volunteer System";
  useEffect(()=>{
    document.title=portalBrand;
    return ()=>{document.title="Employee Volunteer System";};
  },[portalBrand]);
  const blocked=Boolean(current&&(current.status==="suspended"||(current.companyId&&(!company||company.status==="suspended"))));
  const events=current?.role==="platform_admin"?data.events:current?.companyId?data.events.filter(e=>e.companyId===current.companyId):[];
  const companyEvents=events;
  useEffect(()=>{
    if(!remote||current?.role!=="platform_admin"||view!=="invitations")return;
    let active=true;
    void fetchV3Workspace<{countries?:{organization_id:string;code:string;name:string}[]}>().then(payload=>{
      if(active)setInviteCountries(Array.isArray(payload.countries)?payload.countries:[]);
    }).catch(()=>{if(active)setInviteCountries([]);});
    return()=>{active=false;};
  },[remote,current?.id,current?.role,view]);
  const inviteCountryOptions=inviteCountries.filter(c=>c.organization_id===inviteCompany);
  const isStateAdmin=Boolean(current&&(remote?remoteRole==="state_admin":previewActor(current,data).level==="state_admin"));
  const isCountryAdmin=Boolean(current&&(remote?remoteRole==="country_admin":previewActor(current,data).level==="country_admin"));
  const assignedEventState=isStateAdmin&&current?(remote?remoteStateId:previewActor(current,data).scope?.state_id||null):null;
  const canManageEvent=(event:PortalEvent)=>Boolean(
   current?.role==="company_admin"&&current.companyId===event.companyId&&
    (!remote||remoteRole==="country_admin"&&remoteCountryCode&&(event.countryCode===remoteCountryCode||!event.countryCode&&(event.createdBy===current.id||!!event.stateId)))||
   isStateAdmin&&assignedEventState&&event.stateId===assignedEventState&&event.companyId===current?.companyId&&(!remote||!event.countryCode||event.countryCode===remoteCountryCode)
  );
  const effectiveLevel=current?(remote?remoteRole||"employee":previewActor(current,data).level):"employee";
  const roleNavigation=navigationForLevel(effectiveLevel);
  const dailyNav=roleNavigation.daily;
  const settingsNav=roleNavigation.settings;
  const nav=[...dailyNav,...settingsNav];
  const mobilePrimary:View[]=effectiveLevel==="employee"?["home","events","impact","certificates"]:effectiveLevel==="root"?["home","events","users","profile"]:["home","events","attendance","people"];
  const mobileMore=[...new Set<View>([...nav,"profile"])].filter(v=>!mobilePrimary.includes(v));
  const routeAccess=effectiveLevel==="employee"?[...nav,"impact" as const,"certificates" as const]:nav;
  const restoredRouteKey=useRef("");
  const navKey=nav.join(",");
  useEffect(()=>{
    if(!ready||!current){restoredRouteKey.current="";return;}
    const restore=()=>{
      const target=resolvePortalLocation(window.location.pathname,window.location.search,routeAccess,id=>{
        const event=data.events.find(e=>e.id===id);
        return !!event&&eventAccess(current,event,data)&&(effectiveLevel!=="employee"||event.status==="published");
      });
      if(window.location.pathname+window.location.search!==target.path)window.history.replaceState(null,"",target.path);
      setSelectedEvent(target.eventId);setView(target.view);setNotice("");setShowAttendees(false);setAccountMenuOpen(false);setMenu(false);
      if(target.view==="profile")setProfileMode("view");
    };
    const key=current.id+":"+navKey;
    if(restoredRouteKey.current!==key){restoredRouteKey.current=key;restore();}
    window.addEventListener("popstate",restore);return ()=>window.removeEventListener("popstate",restore);
  },[ready,current,data,navKey,effectiveLevel]);
  const goto=(v:View, attendanceId?:string)=>{
    if(v==="profile")setProfileMode("view");
    if(v!=="event"&&v!=="eventForm"&&v!=="companyForm"){
      if(!routeAccess.includes(v)&&v!=="profile")v="home";
      const path=portalPath(v)+(v==="attendance"&&attendanceId?"?event="+encodeURIComponent(attendanceId):"");
      if(window.location.pathname+window.location.search!==path)window.history.pushState(null,"",path);
      setSelectedEvent(v==="attendance"&&attendanceId?attendanceId:null);
    }
    setView(v);setNotice("");setAccountMenuOpen(false);setShowAttendees(false);setMenu(false);setDirectorySearch("");
    window.scrollTo({top:0,behavior:"instant"});document.querySelector(".ep-main")?.scrollTo({top:0,behavior:"instant"});
  };
  const openEvent=(id:string)=>{
    setSelectedEvent(id);goto("event");
    const path=eventPath(id);
    if(window.location.pathname+window.location.search!==path)window.history.pushState(null,"",path);
  };

  async function login(email:string,password:string):Promise<string|null>{
    if(remote){
      invalidateV3Workspace();
      setRemoteRole(null);setRemoteStateId(null);setRemoteCountryCode(null);
      const result=await remoteRequest("login",{email,password});
      if(result.error)return result.error;
      // The login response already carries the portal data; only fall back to a second request if it doesn't.
      if(result.data&&result.currentId){setData(result.data);setRemoteRole(result.accessLevel||null);setRemoteStateId(result.accessStateId||null);setRemoteCountryCode(result.accessCountryCode||null);setSession(result.currentId);setNow(Date.now());}
      else if(!await remoteRefresh())return "Signed in, but could not load your account. Refresh the page.";
      setSignedOut(false);setShowAuth(false);return null;
    }
    const loginId=email.toLowerCase().trim();
    const u=data.users.find(x=>x.email.toLowerCase()===loginId||x.id.toLowerCase()===loginId||x.employeeNumber?.toLowerCase()===loginId);
    if(!u)return "This account is not saved in this browser. Demo accounts created in another browser or device cannot sign in here. Use the same browser profile or enable the shared database backend.";
    if(!(await passwordMatches(u.password,password)))return "Invalid password for this local demo account.";
    if(!u.verified)return "Verify the sample email before signing in.";
    if(u.mustChangePassword&&u.temporaryPasswordExpiresAt&&Date.parse(u.temporaryPasswordExpiresAt)<=Date.now())return "Temporary password expired. Ask your demo administrator to reset it.";
    const org=u.companyId?data.companies.find(c=>c.id===u.companyId):null;
    if(u.status==="suspended"||org?.status==="suspended")return "This account or company is suspended. Contact the platform administrator.";
    if(u.mustChangePassword&&u.temporaryPasswordConsumedAt)return "Temporary password already used. Ask your administrator to generate a new one.";
    if(u.mustChangePassword&&u.employeeNumber&&!save({...data,users:data.users.map(p=>p.id===u.id?{...p,temporaryPasswordConsumedAt:new Date().toISOString()}:p)}))return "Unable to save your first sign-in.";
    setSession(u.id);setSignedOut(false);setShowAuth(false);setNow(Date.now());try{localStorage.setItem(SESSION,u.id);}catch{}
    return null;
  }
  async function signup(name:string,email:string,dept:string,password:string):Promise<string|null>{
    if(remote){
      const result=await remoteRequest("signup",{name,email,department:dept,password});
      return result.error||null;
    }
    const result=signupCompany(email,data);
    if(result.error||!result.company)return result.error||"Company not found.";
    if(name.trim().length<2)return "Enter your full name.";
    if(password.length<6)return "Use a demo password with at least six characters.";
    const invitation=data.invitations.find(i=>i.email===email.toLowerCase().trim()&&i.companyId===result.company?.id&&!i.accepted);
    const user:Person={
      id:makeId("user"),fullName:name.trim(),email:email.toLowerCase().trim(),
      department:dept.trim(),role:invitation?"company_admin":"employee",companyId:result.company.id,
      status:"active",verified:false,password:await encodePassword(password)
    };
    save({...data,users:[...data.users,user],invitations:data.invitations.map(i=>i.id===invitation?.id?{...i,accepted:true}:i)});
    return null;
  }
  function verify(id:string){save({...data,users:data.users.map(u=>u.id===id?{...u,verified:true}:u)});}
  function reset(email:string){
    if(remote)return "Password reset by email is not yet available. Contact an administrator.";
    const u=data.users.find(x=>x.email.toLowerCase()===email.toLowerCase().trim());
    if(!u)return "If an account exists, its demonstration password has been reset.";
    if(u.mustChangePassword||u.id.startsWith("EMP-"))return "Ask your administrator for a new temporary password."; 
    save({...data,users:data.users.map(p=>p.id===u.id?{...p,password:DEMO_PASSWORD}:p)});
    return "Local demo password reset to "+DEMO_PASSWORD+". No email was sent.";
  }
  async function logout(){
    // Wait for the server to revoke the session; otherwise a quick refresh signs the user straight back in.
    if(remote){const result=await remoteRequest("logout");if(result.error){setNotice(result.error);return;}}
    invalidateV3Workspace();setRemoteRole(null);setRemoteStateId(null);setRemoteCountryCode(null);setSession(null);setSignedOut(false);setShowAuth(false);setResetResult(null);try{localStorage.removeItem(SESSION);}catch{}setView("home");window.history.replaceState(null,"","/");
  }

  async function saveEvent(e:PortalEvent):Promise<string|null>{
    // openEvent() clears notices, so the confirmation is set after navigating to the saved event.
    if(remote){const result=await remoteRequest("saveEvent",{event:e});if(result.error)return result.error;invalidateV3Workspace();if(result.data)setData(result.data);else if(!await remoteRefresh())return "Saved but could not refresh. Reload the page before editing again.";setEditingEvent(null);openEvent(e.id);setNotice(e.status==="published"?"Event saved.":"Draft saved.");return null;}
    if(!current?.companyId||e.companyId!==current.companyId||!(current.role==="company_admin"||isStateAdmin&&assignedEventState&&(!e.stateId||e.stateId===assignedEventState)&&(!data.events.some(x=>x.id===e.id)||data.events.some(x=>x.id===e.id&&x.stateId===assignedEventState)))){return "Permission denied.";}
    if(isStateAdmin&&assignedEventState)e={...e,stateId:assignedEventState};
    const existing=data.events.some(x=>x.id===e.id);
    const next={...data,events:existing?data.events.map(x=>x.id===e.id?e:x):[...data.events,e]};
    if(save(promoteWaitlistLocally(e,next))){setEditingEvent(null);openEvent(e.id);flash(existing?"Event updated.":"Event created.");return null;}return "Unable to save event.";
  }
  async function modifyRegistration(event:PortalEvent,cancel:boolean){
    if(!current||activeWrites.current)return;
    const {confirmed}=await confirmAction({title:cancel?"Cancel your registration?":"Register for this event?",message:cancel?"Your place may be released to another volunteer.":event.title+" — "+(remainingPlaces(event,data)===0?"Join the waitlist.":"Confirm your attendance commitment."),confirmLabel:cancel?"Cancel registration":remainingPlaces(event,data)===0?"Join waitlist":"Confirm registration",danger:cancel});
    if(!confirmed||activeWrites.current)return;
    if(remote){await remoteAction(cancel?"cancelRegistration":"register",{eventId:event.id},cancel?"Registration cancelled.":"Registration updated.");return;}
    const output=cancel?cancelLocally(current,event,data):registerLocally(current,event,data);
    if(output.error)flash(output.error);else if(save(output.data))flash(cancel?"Registration cancelled.":output.data.registrations.find(r=>r.eventId===event.id&&r.userId===current.id)?.status==="waitlisted"?"You joined the waitlist.":"Registration confirmed.");
  }
  async function cancelEvent(event:PortalEvent){
    if(!canManageEvent(event)||activeWrites.current)return;
    const {confirmed,reason}=await confirmAction({title:"Cancel event?",message:"Employees will see the cancellation status. This action is irreversible.",confirmLabel:"Cancel event",danger:true,reason:true});
    if(!confirmed||activeWrites.current)return;
    if(remote){await remoteAction("cancelEvent",{eventId:event.id,reason},"Event cancelled.");return;}
    if(save({...data,events:data.events.map(e=>e.id===event.id?{...e,status:"cancelled",cancellationReason:reason}:e)}))flash("Event cancelled.");
  }
  function removeParticipant(event:PortalEvent,userId:string){
    if(remote){if(!window.confirm("Remove this participant?"))return;void remoteAction("removeParticipant",{eventId:event.id,userId},"Participant removed.");return;}
    if(!canManageEvent(event))return;
    if(!window.confirm("Remove this participant from the event?"))return;
    const next={...data,registrations:data.registrations.map(r=>r.eventId===event.id&&r.userId===userId&&r.status==="going"?{...r,status:"cancelled" as const}:r)};
    save(promoteWaitlistLocally(event,next));
    flash("Participant removed.");
  }
  function saveCompany(c:Company){
    if(remote){void (async()=>{if(await remoteAction("saveCompany",{company:c},"Organization saved.")){setEditingCompany(null);goto("companies");}})();return;}
    if(current?.role!=="platform_admin")return;
    save({...data,companies:data.companies.some(x=>x.id===c.id)?data.companies.map(x=>x.id===c.id?c:x):[...data.companies,c]});
    setEditingCompany(null);goto("companies");flash("Company saved.");
  }
  function changeCompanyStatus(c:Company){
    if(remote){void (async()=>{const status=c.status==="active"?"suspended":"active";if((await confirmAction({title:(status==="suspended"?"Suspend ":"Reactivate ")+c.name+"?",message:status==="suspended"?"All organization members will be signed out.":"Organization members can sign in again.",confirmLabel:status==="suspended"?"Suspend":"Reactivate",danger:status==="suspended"})).confirmed)void remoteAction("companyStatus",{companyId:c.id,status},"Organization status updated.");})();return;}
    if(current?.role!=="platform_admin")return;
    const status=c.status==="active"?"suspended":"active";
    if(!window.confirm((status==="suspended"?"Suspend":"Reactivate")+" "+c.name+"?"))return;
    save({...data,companies:data.companies.map(x=>x.id===c.id?{...x,status}:x)});flash("Company "+status+".");
  }
  function changeRole(person:Person){
    if(remote){if(!window.confirm("Change admin access for "+person.fullName+"?"))return;void remoteAction("role",{userId:person.id},"Role updated.");return;}
    if(current?.role!=="company_admin"||person.companyId!==current.companyId||person.id===current.id||person.status==="suspended")return;
    if(data.v3){flash("Use the V3 hierarchy workspace to assign administrators.");return;}
    const role=person.role==="employee"?"company_admin":"employee";
    if(!window.confirm("Change "+person.fullName+" to "+roleName(role)+"?"))return;
    save({...data,users:data.users.map(x=>x.id===person.id?{...x,role}:x)});flash("Account role updated.");
  }
  function grantInvitedAdmin(person:Person){
    if(!remote){setNotice("Only database-mode invitations support this action.");return;}
    if(!window.confirm("Grant company administrator access to "+person.email+"? An existing invitation is required."))return;
    void remoteAction("grantCompanyAdmin",{userId:person.id},"Company administrator access granted.");
  }
  function approveUser(person:Person){
    if(!remote){setNotice("Local sample accounts use simulated verification.");return;}
    setApprovalPerson(person);
  }
  function rejectUser(person:Person){
    if(!remote)return;
    void (async()=>{if((await confirmAction({title:"Reject account request?",message:person.fullName+" · "+person.email+". They can submit a new request.",confirmLabel:"Reject request",danger:true})).confirmed)await remoteAction("rejectUser",{userId:person.id},"Account request rejected.");})();
  }
  function changeUserStatus(person:Person){
    if(remote){void (async()=>{const status=person.status==="active"?"suspended":"active";if((await confirmAction({title:(status==="suspended"?"Suspend ":"Reactivate ")+person.fullName+"?",message:status==="suspended"?"Existing sessions will be revoked.":"The account can sign in again.",confirmLabel:status==="suspended"?"Suspend":"Reactivate",danger:status==="suspended"})).confirmed)void remoteAction("userStatus",{userId:person.id,status},"Account status updated.");})();return;}
    if(current?.role!=="platform_admin"||person.role==="platform_admin")return;
    const status=person.status==="active"?"suspended":"active";
    if(!window.confirm((status==="suspended"?"Suspend":"Reactivate")+" "+person.email+"?"))return;
    save({...data,users:data.users.map(u=>u.id===person.id?{...u,status}:u)});flash("User "+status+".");
  }
  function invite(e:React.FormEvent){
    e.preventDefault();setInviteError("");
    if(remote){void (async()=>{
      const result=await remoteRequest("invite",{email:inviteEmail,name:inviteName,companyId:inviteCompany,countryCode:inviteCountry});
      if(result.error){setInviteError(result.error);return;}
      if(result.data)setData(result.data);
      setInviteEmail("");setInviteName("");setNotice("Manager invitation created. Copy the signup instructions from Invitation history and share them privately. No email was sent.");
    })();return;}
    if(current?.role!=="platform_admin")return;
    const email=inviteEmail.trim().toLowerCase(),c=data.companies.find(x=>x.id===inviteCompany);
    if(!emailOk(email)||!c||c.status==="suspended"){setInviteError("Enter a valid email and select an active company.");return;}
    if(data.users.some(u=>u.email===email)){setInviteError("That email already has an account. Promote the employee from the company's People page instead.");return;}
    if(data.invitations.some(i=>i.email===email&&!i.accepted)){setInviteError("A pending invitation already exists for that email.");return;}
    const invitation:Invitation={id:makeId("invite"),email,companyId:c.id,role:"company_admin",code:makeId("code"),accepted:false};
    save({...data,invitations:[...data.invitations,invitation]});setInviteEmail("");flash("Company-admin invitation created in this browser. Share the email instructions manually; no email has been sent.");
  }
  async function revokeInvitation(invitation:Invitation){
    if(invitation.accepted)return;
    if(!window.confirm("Revoke the pending invitation for "+invitation.email+"? This cannot be undone."))return;
    if(remote){
      const result=await remoteRequest("revokeInvitation",{invitationId:invitation.id});
      if(result.error){setNotice(result.error);return;}
      if(result.data)setData(result.data);else await remoteRefresh();
    }else save({...data,invitations:data.invitations.filter(i=>i.id!==invitation.id)});
    setNotice("Pending invitation revoked.");
  }
  async function copyInvitation(invitation:Invitation){
    const companyName=data.companies.find(c=>c.id===invitation.companyId)?.name||"your organization";
    const instructions="You have an invitation to join "+companyName+" as a company administrator. Sign up with "+invitation.email+" at "+window.location.origin+"/signup, submit your account request, and share the request reference privately with the platform administrator. Sign in once your request has been approved.";
    try{await navigator.clipboard.writeText(instructions);setNotice("Invitation instructions copied. No email has been sent.");}
    catch{setNotice("Unable to copy invitation instructions in this browser.");}
  }
  async function profileSave(e:React.FormEvent){
    e.preventDefault();if(!current)return;
    if(remote){
      setProfileSuccess("");
      if(profilePw&&profilePw!==profilePwConfirm){setProfileError("The new passwords do not match.");return;}
      if(profilePw&&profilePw.length<12){setProfileError("Use at least 12 characters for your new password.");return;}
      if(profilePw&&!profileCurrentPw){setProfileError("Enter your current password to set a new one.");return;}
      const result=await remoteRequest("profile",{fullName:profileName??current.fullName,department:profileDepartment??current.department,jobTitle:profileJobTitle??current.jobTitle??"",phone:profilePhone??current.phone??"",password:profilePw,currentPassword:profileCurrentPw});
      if(result.error){setProfileError(result.error);return;}
      const changed=Boolean(profilePw);
      if(result.data)setData(result.data);setProfilePw("");setProfilePwConfirm("");setProfileCurrentPw("");setProfileError("");
      setProfileSuccess(changed?"Profile and password saved. You've been signed out on your other devices.":"Profile saved.");setProfileName(null);setProfileDepartment(null);setProfileJobTitle(null);setProfilePhone(null);setProfileMode("view");return;
    }
    setProfileError("");setProfileSuccess("");
    const fullName=profileName??current.fullName,department=profileDepartment??current.department;
    if(fullName.trim().length<2){setProfileError("Enter your full name.");return;}
    if(profilePw&&profilePw!==profilePwConfirm){setProfileError("The new passwords do not match.");return;}
    if(profilePw&&profilePw.length<6){setProfileError("Use at least six characters for the demonstration password.");return;}
    const password=profilePw?await encodePassword(profilePw):current.password;
    save({...data,users:data.users.map(u=>u.id===current.id?{...u,fullName:fullName.trim(),department:department.trim(),jobTitle:profileJobTitle??current.jobTitle??"",phone:profilePhone??current.phone??"",password}:u)});
    setProfilePw("");setProfilePwConfirm("");setProfileSuccess("Profile saved in this browser.");setProfileName(null);setProfileDepartment(null);setProfileJobTitle(null);setProfilePhone(null);setProfileMode("view");
  }
  function saveLocalPhoto(userId:string,avatarUrl:string|undefined){
    if(localStorage.getItem(SESSION)!==userId)throw Error("Your session changed. Sign in again before changing your photo.");
    const stored=localStorage.getItem(STORE);
    const latest:PortalData=stored?JSON.parse(stored):data;
    if(!latest.users.some(u=>u.id===userId))throw Error("Your account is no longer available.");
    if(!save({...latest,users:latest.users.map(u=>u.id===userId?{...u,avatarUrl}:u)}))throw Error("Browser storage is full. Your previous photo was kept.");
  }
  async function uploadProfilePhoto(file?:File){
    if(!file||!current||profilePhotoBusy)return;
    setPhotoError("");setPhotoSuccess("");
    if(!["image/png","image/jpeg","image/webp"].includes(file.type)||file.size>MAX_AVATAR_SOURCE_BYTES||file.size===0){setPhotoError("Choose a JPG, PNG or WebP image up to 20 MB.");return;}
    setProfilePhotoBusy(true);
    try{
      if(!remote){const url=await optimizeLocalAvatar(file);saveLocalPhoto(current.id,url);setPhotoSuccess("Profile picture saved in this browser.");return;}
      const optimized=await optimizePngAvatar(file);
      const form=new FormData();form.set("avatar",optimized);
      const r=await fetch("/api/portal/avatar",{method:"POST",body:form});
      const response=await r.json();
      if(!r.ok)throw Error(response.error||"Unable to upload the picture.");
      if(response.data)setData(response.data);
      setPhotoSuccess("Profile picture updated.");
    }catch(e){setPhotoError(e instanceof Error&&e.message?e.message:"Unable to upload profile picture.");}
    finally{setProfilePhotoBusy(false);}
  }
  async function removeProfilePhoto(){
    if(!current||profilePhotoBusy)return;
    setProfilePhotoBusy(true);setPhotoError("");setPhotoSuccess("");
    try{
      if(!remote){saveLocalPhoto(current.id,undefined);setPhotoSuccess("Profile picture removed.");return;}
      const r=await fetch("/api/portal/avatar",{method:"DELETE"});
      const response=await r.json();
      if(!r.ok)throw Error(response.error||"Unable to remove profile picture.");
      if(response.data)setData(response.data);
      setPhotoSuccess("Profile picture removed.");
    }catch(e){setPhotoError(e instanceof Error?e.message:"Unable to remove picture.");}
    finally{setProfilePhotoBusy(false);}
  }
  async function employeeAction(action:"editEmployee"|"changeEmployeeStatus",args:Record<string,unknown>){
    const result=await remoteRequest(action,args);
    if(result.error)return result.error;
    if(result.data)setData(result.data);
    setNotice(action==="editEmployee"?"Employee details updated.":"Employee account status updated.");
    return null;
  }
  async function resetPassword(person:Person){
    if(!remote)return;
    if(!window.confirm("Reset the password for "+person.fullName+" ("+person.email+")?\n\nThey will be signed out everywhere and must sign in with a temporary password, then choose a new one."))return;
    const result=await remoteRequest("resetPassword",{userId:person.id}) as {error?:string;data?:PortalData;email?:string;temporaryPassword?:string};
    if(result.error){setNotice(result.error);return;}
    if(result.data)setData(result.data);
    if(result.email&&result.temporaryPassword){setResetResult({email:result.email,temporaryPassword:result.temporaryPassword});window.scrollTo({top:0,behavior:"smooth"});}
  }
  if(!ready)return <InitialSkeleton/>;
  if(remoteError&&remote)return <main className="evs-initial-error"><LoadingError message={remoteError} onRetry={()=>window.location.reload()}/></main>;
  if(!current)return showAuth?
    <AuthPage data={data} onLogin={login} onSignup={signup} onVerified={verify} onReset={reset} remoteMode={remote} onBack={()=>{setShowAuth(false);window.history.replaceState(null,"","/");}}/>:
    <PublicLanding onEnter={()=>{setShowAuth(true);window.history.pushState(null,"","/?auth=login");}}/>;
  if(current.mustChangePassword)return <FirstLoginPasswordChange person={current} onLogout={logout} onSave={async password=>{
    if(!remote){if(password.length<12)return "Use at least 12 characters.";if(await passwordMatches(current.password,password))return "Choose a different password.";const hashed=await encodePassword(password);if(!save({...data,users:data.users.map(u=>u.id===current.id?{...u,password:hashed,mustChangePassword:false,temporaryPasswordExpiresAt:undefined,temporaryPasswordConsumedAt:undefined}:u)}))return "Unable to save password.";setView("home");return null;}
    const result=await remoteRequest("profile",{fullName:current.fullName,department:current.department,password});
    if(result.error)return result.error;
    if(!await remoteRefresh())return "Password updated. Refresh to continue.";
    setView("home");return null;
  }}/>;
  if(blocked)return <main className="ep-auth-layout"><div className="ep-auth-card"><h1>Account unavailable</h1><p>Your account or company is suspended.</p><Action onClick={logout}>Sign out</Action></div></main>;

  const selected=selectedEvent?data.events.find(e=>e.id===selectedEvent):null;
  const permittedAttendees=selected?activeRegistrations(selected.id,data).map(r=>data.users.find(u=>u.id===r.userId))
     .filter((p):p is Person=>Boolean(p)&&p!.showInAttendeeLists!==false&&p!.companyId===selected.companyId):[];
  const chosenCompany=selectedCompany?data.companies.find(c=>c.id===selectedCompany):null;

  const companyPeople=data.users.filter(u=>u.companyId===current.companyId&&(!isCountryAdmin||remote||data.v3?.members.some(m=>m.user_id===u.id&&m.country_code===previewActor(current,data).scope?.country_code&&m.level==="employee")));
  const availableCompanies=data.companies;
  return <div className={"ep-shell"+(effectiveLevel==="employee"?" ig-employee":" ig-admin")} data-portal-view={view} data-portal-role={effectiveLevel}>
    <a className="ep-skip" href="#main-content">Skip to main content</a>
    <header className="ep-topbar">
      <div className="ep-top-left"><button className="ep-menu" aria-label="Toggle navigation" onClick={()=>setMenu(!menu)}><Menu size={20}/></button><span className="ep-brand"><span className="cc-brand-mark" aria-hidden="true">E</span><span className="ig-desktop-brand">Employee Volunteer System</span><span className="ig-mobile-brand">EVS</span><span className="mh-brand-description">Employee Volunteer System</span></span><span className="ep-divider-line"/><span className="ep-context">{current.role==="platform_admin"?"Platform management":company?.name||"Company events"}</span></div>
      <nav className="ep-top-navigation" aria-label="Main navigation">
        <div className="ep-nav-title">{isStateAdmin?"State admin":roleName(current.role)}</div>
        {nav.map((v,i)=><div className="cc-nav-entry" key={v}>{i===dailyNav.length&&<div className="cc-nav-group-title">Administration & settings</div>}<button key={v} data-view={v} aria-current={view===v?"page":undefined} className={"ep-nav-link"+(view===v?" active":"")} onClick={()=>goto(v)}>{v==="home"?<LayoutDashboard size={18}/>:v==="events"?<CalendarDays size={18}/>:v==="achievements"?<Award size={18}/>:v==="companies"?<Building2 size={18}/>:v==="invitations"?<Mail size={18}/>:v==="profile"?<UserRound size={18}/>:v==="hierarchy"?<Network size={18}/>:v==="attendance"?<UserRoundCheck size={18}/>:<Users size={18}/>} {v==="home"?(current.role==="platform_admin"?"Overview":current.role==="company_admin"||isStateAdmin?"Dashboard":"My impact"):v==="hierarchy"&&current.role==="platform_admin"?"Global hierarchy":pageName(v)}</button></div>)}
      </nav>
 
      <div className="ep-top-right">
        {current.role==="employee"&&!isStateAdmin&&<EmployeeEventNotifications user={current} data={data} events={companyEvents} onOpen={openEvent}/>}
        <div className="ep-account-menu ig-employee-account" ref={accountMenuRef}>
          <button className="ep-account cc-account-label" type="button" aria-label="Open profile and settings" aria-expanded={accountMenuOpen} aria-haspopup="menu" onClick={()=>setAccountMenuOpen(open=>!open)}>
            <PersonAvatar person={current} size={27}/><span>{current.fullName}</span><ChevronRight size={15} className={accountMenuOpen?"ep-account-caret open":"ep-account-caret"}/>
          </button>
          {accountMenuOpen&&<div className="ep-account-dropdown" role="menu">
            <div className="ep-account-dropdown-head"><strong>{current.fullName}</strong><small>{current.email}</small></div>
            <button className="ig-desktop-only" type="button" role="menuitem" onClick={()=>goto("profile")}><UserRound size={17}/> Profile & settings</button>
            <button type="button" role="menuitem" onClick={()=>{setAccountMenuOpen(false);logout();}}><LogOut size={17}/> Sign out</button>
          </div>}
        </div>
      </div>
    </header>
    <nav className="ig-bottom" aria-label="Mobile navigation">{mobilePrimary.map(v=>{const I=v==="home"?House:v==="events"?CalendarDays:v==="impact"?Award:v==="certificates"?FileText:v==="profile"?UserRound:v==="attendance"?UserRoundCheck:SquarePlus;const label=v==="home"?"Home":v==="users"?"Accounts":v==="people"?"People":pageName(v);return <button key={v} data-view={v} aria-label={label} aria-current={view===v||v==="events"&&view==="event"?"page":undefined} onClick={()=>goto(v)}><I size={22}/><span>{label}</span></button>;})}{mobileMore.length>0&&<button aria-label="More navigation" aria-expanded={menu} aria-current={mobileMore.some(v=>v===view)?"page":undefined} onClick={()=>setMenu(!menu)}><Menu size={22}/><span>More</span></button>}</nav>
    {menu&&<nav className="ig-more" aria-label="More pages"><h2>More</h2>{mobileMore.map(v=><button key={v} data-view={v} onClick={()=>goto(v)}>{v==="profile"?<UserRound size={20}/>:v==="achievements"?<Award size={20}/>:<Menu size={20}/>}<span>{pageName(v)}</span><ChevronRight size={16}/></button>)}<button onClick={()=>{setMenu(false);logout();}}><LogOut size={20}/><span>Sign out</span><ChevronRight size={16}/></button></nav>}
    <div className="ep-layout">
     <main className="ep-main" id="main-content" tabIndex={-1}>
                {!remote&&<div className="ep-demobar"><strong>Preview mode.</strong> <span className="ig-desktop-only">Fictional sample data stays in this browser. It is not shared between devices.</span><span className="evs-demo-short">Sample data · browser only</span></div>}
        {savingAction&&<div className="evs-saving-status" role="status">Saving changes…</div>}{notice&&<div className="ep-info ep-notice" role="status"><span>{notice}</span><button aria-label="Dismiss message" onClick={()=>setNotice("")}><X size={17}/></button></div>}
        {resetResult&&<div className="ep-reset-result" role="status">
          <div><strong>Temporary password for {resetResult.email}</strong><p>Give it to them privately. It is shown only once; they&apos;ll choose a new password when they sign in.</p></div>
          <code>{resetResult.temporaryPassword}</code>
          <div className="ep-reset-actions"><button type="button" onClick={()=>{void navigator.clipboard.writeText("Login: "+window.location.origin+"/login\nUsername: "+resetResult.email+"\nTemporary password: "+resetResult.temporaryPassword+"\nValid for 24 hours. Change your password at first sign-in.").then(()=>setNotice("Login credentials copied."),()=>setNotice("Copy the password by selecting it."));}}>Copy login credentials</button><button type="button" onClick={()=>setResetResult(null)}>Done</button></div>
        </div>}
        {view==="eventForm"&&editingEvent&&<EventEditor key={editingEvent.id} event={editingEvent} data={data} now={now} onSave={saveEvent} onBack={()=>{setEditingEvent(null);if(data.events.some(e=>e.id===editingEvent.id))openEvent(editingEvent.id);else goto("events");}}/>}
        {view==="companyForm"&&<CompanyEditor key={editingCompany?.id||"new"} company={editingCompany||undefined} data={data} onSave={saveCompany} onBack={()=>goto("companies")}/>}
        {((view==="home"||view==="achievements"||view==="impact"||view==="certificates")&&current.role==="employee"&&!isStateAdmin||view==="attendance"&&(isCountryAdmin||isStateAdmin)||view==="people"&&(isStateAdmin||isCountryAdmin)||view==="hierarchy"&&(current.role==="platform_admin"||isCountryAdmin))&&<SkeletonContext.Provider value={view==="attendance"||view==="people"||view==="hierarchy"||view==="achievements"?view:"employee"}><V3Workspace key={current.id+":"+view+":"+(view==="attendance"?selectedEvent||"":"")} initialEventId={view==="attendance"?selectedEvent||undefined:undefined} user={current} data={data} remote={remote} now={now} onEvent={openEvent} onBrowse={()=>goto("events")} onAchievements={()=>goto("achievements")} onSave={save} hash={encodePassword} showPeopleDirectory={current.role!=="company_admin"} section={view==="attendance"||view==="people"||view==="hierarchy"||view==="achievements"||view==="impact"||view==="certificates"?view:"home"}/></SkeletonContext.Provider> }
        {view==="events"&&current.role==="employee"&&!isStateAdmin&&<EmployeeEvents user={current} data={data} events={companyEvents} now={now} onOpen={e=>openEvent(e.id)}/>}
        {view==="home"&&(current.role==="platform_admin"||isCountryAdmin||isStateAdmin)&&<RoleDashboard key={current.id} user={current} data={data} remote={remote} role={current.role==="platform_admin"?"root":isStateAdmin?"state_admin":"country_admin"} now={now} onEvent={openEvent} onNavigate={goto}/>}
        {view==="home"&&current.role==="company_admin"&&!isCountryAdmin&&company&&<CompanyOverview data={data} current={current} company={company} now={now} onEvent={e=>openEvent(e.id)}/>}
        {view==="events"&&(current.role==="company_admin"||current.role==="platform_admin"||isStateAdmin)&&<>
          <WorkspaceHeading eyebrow={(company?.name||"COMPANY").toUpperCase()+" · EVENT MANAGEMENT"} title={current.role==="platform_admin"?"All partner events":isStateAdmin?"State events":"Manage events"} description={current.role==="platform_admin"?"Track events across partner organizations.":isStateAdmin?"Create and manage events for your assigned state. Other states are view-only.":"Plan, publish and manage events for your organization."}
            action={current.role==="company_admin"||isStateAdmin?<Action onClick={()=>{setEditingEvent({...initialEvent(current.companyId!,current.id),stateId:assignedEventState||undefined,countryCode:remote?remoteCountryCode||undefined:previewActor(current,data).scope?.country_code||undefined,contactEmail:current.email});goto("eventForm");}}><Plus size={17}/> Create event</Action>:undefined}/>
          <EventsWorkspace events={companyEvents.filter(e=>eventAccess(current,e,data))} data={data} now={now} root={current.role==="platform_admin"} canManage={canManageEvent} onOpen={e=>openEvent(e.id)} onEdit={e=>{if(canManageEvent(e)&&e.status!=="cancelled"){setEditingEvent(e);goto("eventForm");}}} onDuplicate={e=>{if(!canManageEvent(e))return;const fresh=initialEvent(e.companyId,current.id);setEditingEvent({...fresh,title:e.title+" (copy)",summary:e.summary,description:e.description,category:e.category,format:e.format,location:e.location,onlineLink:"",capacity:e.capacity,primarySdg:e.primarySdg,waitlistEnabled:e.waitlistEnabled,stateId:assignedEventState||e.stateId,countryCode:e.countryCode||remoteCountryCode||undefined,contactEmail:current.email});goto("eventForm");}} onRecurring={async(e,count,intervalDays,firstStart)=>{if(!canManageEvent(e))return false;if(!(await confirmAction({title:"Create recurring drafts?",message:"Create "+count+" scheduled draft copies. Each must be reviewed and published separately.",confirmLabel:"Create drafts"})).confirmed)return false;if(remote)return remoteAction("recurringDrafts",{eventId:e.id,count,intervalDays,firstStart},"Recurring drafts created.");try{const drafts=makeRecurringDrafts(e,{count,intervalDays,firstStart,createdBy:current.id,contactEmail:current.email,id:()=>makeId("event")});if(save({...data,events:[...data.events,...drafts]})){flash("Recurring drafts created.");return true;}}catch(e){flash(e instanceof Error?e.message:"Invalid schedule");}return false;}} onAttendance={isCountryAdmin||isStateAdmin?()=>goto("attendance"):undefined}/>

        </>}
        {view==="event"&&selected&&(eventAccess(current,selected,data))&&<>
          <button className="ep-back" onClick={()=>goto("events")}><ArrowLeft size={16}/> Back to events</button>
          <div className="ep-page-head"><div><div className="ep-event-label">{selected.category} · {selected.format.replace("_"," ")}</div><h1>{selected.title}</h1><p>{selected.summary}</p></div><div className="evs-detail-edit"><Chip tone={selected.status==="published"?"green":selected.status==="cancelled"?"red":"neutral"}>{selected.status}</Chip>{canManageEvent(selected)&&selected.status!=="cancelled"&&<button type="button" className="ep-button primary" onClick={()=>{setEditingEvent(selected);goto("eventForm");}}>Edit event</button>}</div></div>
          <EventQuickActions event={selected}/>
          {selected.status==="published"&&canManageEvent(selected)&&(isCountryAdmin||isStateAdmin)&&<div className="cc-page-actions"><button type="button" className="ep-button primary" onClick={()=>goto("attendance",selected.id)}><UserRoundCheck size={17}/> {Date.parse(selected.startsAt)>now?"View attendance roster":"Mark attendance"}</button><small className="ep-hint">Certificate template setup is in this attendance workspace.</small></div>}
          {selected.status==="published"&&canManageEvent(selected)&&<EventQrPanel key={selected.id} event={selected} now={now} remote={remote}/>}
          {remote&&selected.status==="published"&&Date.parse(selected.endsAt)<=now&&(effectiveLevel==="employee"||canManageEvent(selected))&&<EventFeedback key={"feedback-"+selected.id} eventId={selected.id} employee={effectiveLevel==="employee"}/> }
          {canManageEvent(selected)&&(effectiveLevel==="country_admin"||effectiveLevel==="state_admin")&&selected.status==="draft"&&<CertificateTemplateEditor key={selected.id} eventId={selected.id} remote={remote} previewEligible={Date.parse(selected.endsAt)<=now?data.registrations.filter(r=>r.eventId===selected.id&&r.status==="going"&&data.v3?.attendanceMarks?.some(a=>a.eventId===selected.id&&a.userId===r.userId&&a.status==="present")&&data.v3?.contributions.some(a=>a.event_id===selected.id&&a.user_id===r.userId)).length:0}/>}
          {selected.status==="cancelled"&&<div className="ep-error" role="status">Event cancelled. {selected.cancellationReason||"Contact the organiser for details."}</div>}
          <div className="ep-detail-layout ep-event-sketch-layout">
            <div className="ep-event-sketch-main">
              <div className="ep-banner ed-event-detail-preview"><EventCover event={selected} wide/></div>
              <aside className="ep-detail-right"><section className="ep-panel ep-detail-side ed-linktree-registration cc-priority-registration ep-compact-registration" aria-label="Event registration">
              <div className="ep-compact-registration-stats">
                <strong>{remainingPlaces(selected,data)}</strong>
                <span>spots left</span>
                <small>of {selected.capacity} total</small>
                <small>{activeRegistrations(selected.id,data).length} going</small>
              </div>
              <div className="ep-compact-registration-action">
                {current.role==="platform_admin"?<div className="ep-hint">Monitoring only</div>:data.registrations.some(r=>r.eventId===selected.id&&r.userId===current.id&&(r.status==="going"||r.status==="waitlisted"))?
                  <><div className="ep-success">{waitlistPosition(selected.id,current.id,data)>0?"Waitlist #"+waitlistPosition(selected.id,current.id,data):"You're going"}</div><Action kind="secondary" onClick={()=>modifyRegistration(selected,true)} disabled={savingAction||!!canCancel(current,selected,data)}>Cancel RSVP</Action></>:
                  ["closed","started","cancelled","draft","full"].includes(registrationState(selected,data,now))?
                  <div className="ep-registration-closed" role="status"><strong>{registrationLabel(selected,data,now)}</strong><span>{canRegister(current,selected,data)||"Registration is not open."}</span></div>:
                  <><Action disabled={savingAction||!!canRegister(current,selected,data)} onClick={()=>modifyRegistration(selected,false)}>{remainingPlaces(selected,data)===0?"Join waitlist":"Attend"}</Action>{canRegister(current,selected,data)&&<p className="ep-hint">{canRegister(current,selected,data)}</p>}</>}
              </div>
              {canManageEvent(selected)&&<div className="ep-compact-registration-manage">
                {selected.status!=="cancelled"&&<button type="button" className="ep-compact-cancel" disabled={savingAction} onClick={()=>cancelEvent(selected)}>Cancel event</button>}
              </div>}
              {waitlistedRegistrations(selected.id,data).length>0&&<small className="ep-compact-waitlist">{waitlistedRegistrations(selected.id,data).length} waitlisted</small>}
            </section></aside>
            </div>
            <article className="ep-panel ep-detail-copy">
              <div className="ed-detail-keyfacts"><span><CalendarDays size={19}/>{dateText(selected.startsAt)}</span><span><MapPin size={19}/>{selected.format==="online"?"Online event":selected.location}</span></div>
              <h2>About this event</h2><p>{selected.description}</p>
              <dl><div><dt>Starts</dt><dd>{dateText(selected.startsAt)}</dd></div><div><dt>Ends</dt><dd>{dateText(selected.endsAt)}</dd></div>
                {selected.format!=="online"&&<div><dt>Location</dt><dd>{selected.location} <a href={"https://www.google.com/maps/search/?api=1&query="+encodeURIComponent(selected.location)} target="_blank" rel="noopener noreferrer">Open in Maps</a></dd></div>}
                {selected.format!=="in_person"&&<div><dt>Online link</dt><dd>{activeRegistrations(selected.id,data).some(r=>r.userId===current.id)||canManageEvent(selected)?<a href={selected.onlineLink} target="_blank" rel="noopener noreferrer">Join online event</a>:"Available after RSVP"}</dd></div>}
                <div><dt>Organiser</dt><dd>{(()=>{const host=data.users.find(u=>u.email===selected.contactEmail)||data.users.find(u=>u.id===selected.createdBy);return host?.fullName?<>{host.fullName} · </>:null;})()}<a href={"mailto:"+selected.contactEmail}>{selected.contactEmail}</a></dd></div>
                <div><dt>Available places</dt><dd>{remainingPlaces(selected,data)} of {selected.capacity}</dd></div>
                {selected.deadline&&<div><dt>Registration closes</dt><dd>{dateText(selected.deadline)}</dd></div>}
              </dl>
              <section className="ep-event-about-community" aria-label="Event host and attendees">
                <div className="ep-event-host"><span>Hosted by</span><strong>{data.companies.find(company=>company.id===selected.companyId)?.name||"Event organization"}</strong></div>
                <div className="ep-event-attendees">
                  <div className="ep-event-attendee-heading"><strong>Who&apos;s going</strong><span>{activeRegistrations(selected.id,data).length} going</span></div>
                  <div className="ep-event-attendee-actions">
                    <GoingFaces event={selected} data={data} limit={5}/>
                    <button type="button" className="ep-button secondary" onClick={()=>setShowAttendees(open=>!open)} aria-expanded={showAttendees}>{showAttendees?"Hide attendees":"See attendees"}</button>
                  </div>
                  {showAttendees&&<div className="ed-bottom-attendee-list">{permittedAttendees.length?permittedAttendees.map(person=><span key={person.id}>{person.fullName}</span>):<span>No attendee names available.</span>}</div>}
                </div>
              </section>
            </article>
          </div>

        </>}
        {view==="event"&&selected&&eventAccess(current,selected,data)&&(selected.speakers||[]).length>0&&<div className="ed-detail-speakers cc-speakers-secondary"><SpeakerGallery speakers={selected.speakers||[]}/></div>}
        {view==="event"&&(!selected||!eventAccess(current,selected,data))&&<EmptyState title="Event not available" description="The event was not found or you do not have access."/>}
        {view==="people"&&remote&&current.role==="company_admin"&&!isCountryAdmin&&<div className="ep-info" role="alert"><strong>Country access not assigned.</strong> The platform administrator must assign this company admin to a country under Global hierarchy before employees can be managed.</div>}
        {view==="people"&&current.role==="company_admin"&&!remote&&<>
          {(!isCountryAdmin||remote)&&<WorkspaceHeading eyebrow={company?.name.toUpperCase()||"COMPANY"} title="Your people" description="Manage employee accounts."/>}
          {remote&&remoteRole==="employee"&&<div className="ep-info" role="alert"><strong>Country access not assigned.</strong> A platform administrator must assign this company admin to a country under Global hierarchy before employee provisioning can be used.</div>}
          <div className="employee-list-actions ep-people-toolbar">
            <label>Status <select value={employeeFilter} onChange={e=>setEmployeeFilter(e.target.value)}><option>All</option><option value="active">Active</option><option value="suspended">Suspended</option></select></label>
            <button type="button" className="ep-export-button" onClick={()=>exportCsv("company-employees.csv",["Employee ID","Name","Email","Department","Job title","Phone","Role","Status"],companyPeople.map(p=>[p.employeeNumber||"EMP-"+p.id.slice(0,8).toUpperCase(),p.fullName,p.email,p.department,p.jobTitle||"",p.phone||"",p.role,p.status]))}><Download size={15}/> Export employees CSV</button>
          </div>
          {editingEmployeeId&&companyPeople.some(p=>p.id===editingEmployeeId&&p.role==="employee")&&<EmployeeEditor key={editingEmployeeId} person={companyPeople.find(p=>p.id===editingEmployeeId)!}
            onSave={values=>employeeAction("editEmployee",values)}
            onStatus={person=>employeeAction("changeEmployeeStatus",{userId:person.id,status:person.status==="active"?"suspended":"active"})}
            onClose={()=>setEditingEmployeeId(null)}/>}
          <PeopleDirectory people={employeeFilter==="All"?companyPeople:companyPeople.filter(p=>p.status===employeeFilter)}
            search={directorySearch} onSearch={setDirectorySearch} selfId={current.id} onRole={remote?changeRole:undefined}
            onEdit={remote?p=>setEditingEmployeeId(p.id):undefined}
            onResetPassword={remote?p=>void resetPassword(p):undefined}
            onStatus={remote?p=>{if(window.confirm((p.status==="active"?"Suspend ":"Reactivate ")+p.fullName+"? "+(p.status==="active"?"They will lose portal access until reactivated.":"Their portal access will be restored.")))void employeeAction("changeEmployeeStatus",{userId:p.id,status:p.status==="active"?"suspended":"active"});}:undefined}/>
        </>}
        {view==="companies"&&current.role==="platform_admin"&&<>
          <WorkspaceHeading eyebrow="PARTNER MANAGEMENT" title="Organizations" description="Every partner, approved email domain and their activity."
            action={<Action onClick={()=>{setEditingCompany(null);setSelectedCompany(null);goto("companyForm");}}><Plus size={17}/> Add organization</Action>}/>
          <CompanyDirectory companies={availableCompanies} data={data} selected={chosenCompany||null}
            query={directorySearch} onQuery={setDirectorySearch} onSelect={c=>setSelectedCompany(c.id)}
            onEdit={c=>{setEditingCompany(c);goto("companyForm");}}
            onToggle={changeCompanyStatus} onClose={()=>setSelectedCompany(null)}/>
          {remote&&<CompanyApplicationsAdmin onApproved={()=>void remoteRequest("refresh",{}).then(result=>{if(result.data)setData(result.data);})}/>}
        </>}
        {view==="invitations"&&current.role==="platform_admin"&&<>
          <WorkspaceHeading eyebrow="PARTNER ACCESS" title="Admin invitations" description="Grant a manager access to a partner company. Roles are assigned from the invitation, never chosen at login."/>
          <div className="aw-two-col aw-invitation-layout">
            <WorkspaceSection title="Invite a manager" description="Choose an active company and enter the recipient's email.">
              <form className="ep-panel ep-invite-form aw-form-panel" onSubmit={invite}>
                <FormRow label="Partner company"><select required value={inviteCompany} onChange={e=>{setInviteCompany(e.target.value);const choices=inviteCountries.filter(c=>c.organization_id===e.target.value);setInviteCountry(choices.length===1?choices[0].code:"");}}><option value="">Select company</option>{data.companies.filter(c=>c.status==="active").map(c=><option value={c.id} key={c.id}>{c.name}</option>)}</select></FormRow>
                {remote&&<><FormRow label="Assigned country"><select required value={inviteCountry} onChange={e=>setInviteCountry(e.target.value)}><option value="">Select country</option>{inviteCountryOptions.map(c=><option key={c.code} value={c.code}>{c.name} ({c.code})</option>)}</select></FormRow>{inviteCompany&&inviteCountryOptions.length===0&&<p className="ep-hint">Add a country for this company in Global hierarchy first.</p>}</>}
                <FormRow label="Manager name"><input required minLength={2} value={inviteName} onChange={e=>setInviteName(e.target.value)} placeholder="Manager full name"/></FormRow>
                <FormRow label="Manager email"><input required type="email" value={inviteEmail} onChange={e=>setInviteEmail(e.target.value)} placeholder="manager@company.example"/></FormRow>
                {inviteError&&<div className="ep-error" role="alert">{inviteError}</div>}
                <Action type="submit" disabled={remote&&(!inviteCountry||!inviteCountryOptions.length)}>Create manager invitation <ArrowRight size={16}/></Action>
                <p className="ep-hint">Copy the invitation from the history and share it privately by WhatsApp or email. The manager sets a password, submits a request and waits for platform administrator approval in Accounts. No email service is required.</p>
              </form>
            </WorkspaceSection>
            <WorkspaceSection title="Invitation history" description="Invitations and their current status.">
              <InvitationDirectory invitations={data.invitations} companies={data.companies} onRevoke={invitation=>void revokeInvitation(invitation)} onCopy={invitation=>void copyInvitation(invitation)}/>
            </WorkspaceSection>
          </div>
        </>}
        {view==="users"&&current.role==="platform_admin"&&<>
          <WorkspaceHeading eyebrow="ELIXIR FOUNDATION · ACCOUNTS" title="Account management" description="Review signup requests, approve or reject access, and manage accounts across organizations."/>
          {remote&&<><Action onClick={()=>setProvisionOpen(true)}>Create account</Action>{provisionOpen&&<AccountProvision companies={data.companies.filter(c=>c.status==="active")} onClose={()=>setProvisionOpen(false)} onCreate={async details=>{const result=await remoteRequest("provisionAccount",details) as {error?:string;data?:PortalData;email?:string;temporaryPassword?:string};if(result.data)setData(result.data);if(result.email&&result.temporaryPassword){invalidateV3Workspace();setResetResult({email:result.email,temporaryPassword:result.temporaryPassword});setProvisionOpen(false);window.scrollTo({top:0,behavior:"smooth"});}return result.error||(!result.temporaryPassword?"Account response incomplete. Check Accounts before retrying.":null);}}/>}</>}
          {remote&&rootEditId&&data.users.some(p=>p.id===rootEditId&&p.role!=="platform_admin")&&<EmployeeEditor key={rootEditId} person={data.users.find(p=>p.id===rootEditId)!} onSave={async details=>{const result=await remoteRequest("rootAccountUpdate",details);if(result.error)return result.error;if(result.data)setData(result.data);setNotice("Account details updated.");return null;}} onClose={()=>setRootEditId(null)}/>}
          {approvalPerson&&<AccountApproval key={approvalPerson.id} person={approvalPerson} companyName={data.companies.find(c=>c.id===approvalPerson.companyId)?.name||"Company"} onClose={()=>setApprovalPerson(null)} onApprove={async details=>{const result=await remoteRequest("approveUser",{userId:approvalPerson.id,...details});if(result.error)return result.error;if(result.data)setData(result.data);else await remoteRefresh();invalidateV3Workspace();setApprovalPerson(null);setNotice("Account approved. They can now sign in.");return null;}}/>}
           <AccountDirectory now={now} onEdit={remote?p=>setRootEditId(p.id):undefined} people={data.users} companies={data.companies} search={directorySearch} onSearch={setDirectorySearch} onStatus={changeUserStatus} onApprove={remote?approveUser:undefined} onReject={remote?rejectUser:undefined} onGrantAdmin={remote?grantInvitedAdmin:undefined} onResetPassword={remote?p=>void resetPassword(p):undefined}/>
        </>}
        {view==="profile"&&<>
          <div className="cc-page-heading"><div><div className="ed-eyebrow">YOUR ACCOUNT</div><h1>Profile & settings</h1><p>Account details, privacy and security in one place.</p></div>
            <div className="cc-page-actions"><button type="button" className="ep-button secondary" onClick={()=>{setProfileMode(profileMode==="edit"?"view":"edit");setProfileError("");}}> {profileMode==="edit"?"Close editor":"Edit profile"}</button><button type="button" className="ep-button secondary" onClick={()=>{setProfileMode(profileMode==="security"?"view":"security");setProfileError("");}}>Security</button></div>
          </div>
          <div className="aw-two-col aw-profile-layout cc-profile-layout">
            <div className="aw-profile-summary cc-profile-summary">
              <PersonAvatar person={current} size={88}/>
              {profileMode==="edit"&&<div className="cc-profile-photo-control" key={current.id}>
                <label className="cc-photo-upload"><input type="file" aria-label="Choose profile picture" accept="image/png,image/jpeg,image/webp" disabled={profilePhotoBusy} onChange={e=>{void uploadProfilePhoto(e.currentTarget.files?.[0]);e.currentTarget.value="";}}/><span>{profilePhotoBusy?"Processing…":current.avatarUrl?"Change photo":"Upload photo"}</span></label>
                {current.avatarUrl&&<button className="cc-photo-remove" type="button" disabled={profilePhotoBusy} onClick={()=>void removeProfilePhoto()}>Remove picture</button>}
                <small>JPG, PNG or WebP · Up to 20 MB</small>
                {photoError&&<p className="ep-error" role="alert">{photoError}</p>}{photoSuccess&&<p className="ep-success" role="status">{photoSuccess}</p>}
              </div>}
              <h2 title={current.fullName}>{current.fullName}</h2><p title={current.email}>{current.email}</p><span className="md-role">{isStateAdmin?"State admin":roleName(current.role)}</span>
              <div className="aw-profile-company"><span>Organization</span><strong>{company?.name||"Elixir Foundation"}</strong></div>
              <div className="aw-profile-company"><span>Department</span><strong>{current.department||"Not provided"}</strong></div>
              {current.jobTitle&&<div className="aw-profile-company"><span>Job title</span><strong>{current.jobTitle}</strong></div>}
            </div>
            <div className="cc-profile-content">
              {profileMode==="view"&&<section className="ep-panel cc-profile-readonly">
                <div className="cc-card-heading"><h2>Personal details</h2></div>
                <dl className="cc-profile-details">
                  <div><dt>Full name</dt><dd>{current.fullName}</dd></div><div><dt>Department</dt><dd>{current.department||"Not provided"}</dd></div>
                  <div><dt>Job title</dt><dd>{current.jobTitle||"Not provided"}</dd></div><div><dt>Phone</dt><dd>{current.phone||"Not provided"}</dd></div>
                  <div className="cc-detail-wide"><dt>Work email</dt><dd>{current.email}</dd></div>
                </dl>
                <InstallApp/><div className="cc-profile-preferences"><h3>Privacy</h3><label className="ep-check aw-privacy-setting"><input type="checkbox" checked={current.showInAttendeeLists!==false} onChange={e=>remote?void remoteAction("privacy",{visible:e.target.checked},"Privacy preference saved."):save({...data,users:data.users.map(u=>u.id===current.id?{...u,showInAttendeeLists:e.target.checked}:u)})}/> Show my name in attendee lists</label></div>
                <div className="cc-profile-preferences"><div className="cc-card-heading"><h3>Account security</h3><button type="button" className="ep-button secondary" onClick={()=>setProfileMode("security")}>Change password</button></div><p className="ep-hint">Manage your password separately from your profile details.</p></div>
                {!remote&&<details className="cc-demo-tools"><summary>Demo data tools</summary><p className="ep-hint">Only changes the fictional sample records in this browser.</p><div className="cc-page-actions"><button type="button" className="ep-button secondary" onClick={()=>{if(window.confirm("Reset every sample company, account and event in this browser?")){save(createDemoData());setSession(null);localStorage.removeItem(SESSION);}}}>Reset local demo</button><button type="button" className="ep-button secondary" onClick={()=>{const old=localStorage.getItem(STORE+"-before-expanded-demo");if(!old){flash("No previous demo backup is stored.");return;}const url=URL.createObjectURL(new Blob([old],{type:"application/json"}));const link=document.createElement("a");link.href=url;link.download="previous-demo-backup.json";link.click();URL.revokeObjectURL(url);}}>Download previous demo backup</button></div></details>}
                {profileSuccess&&<div className="ep-success" role="status">{profileSuccess}</div>}
              </section>}
              {profileMode==="view"&&effectiveLevel==="employee"&&<ProfileRecognition key={current.id} user={current} data={data} remote={remote} now={now} onAchievements={()=>goto("achievements")} onEvent={openEvent}/>}
              {profileMode==="edit"&&<form className="ep-panel ep-form aw-profile-form" onSubmit={profileSave}>
                <div className="cc-card-heading"><h2>Edit profile</h2><button type="button" className="ep-button secondary" onClick={()=>{setProfileMode("view");setProfileName(null);setProfileDepartment(null);setProfileJobTitle(null);setProfilePhone(null);setProfileError("");}}>Cancel</button></div>
                <div className="ep-form-grid"><FormRow label="Full name"><input required minLength={2} maxLength={100} value={profileName??current.fullName} onChange={e=>setProfileName(e.target.value)}/></FormRow>
                <FormRow label="Department"><input value={profileDepartment??current.department} onChange={e=>setProfileDepartment(e.target.value)}/></FormRow></div>
                <div className="ep-form-grid"><FormRow label="Job title"><input maxLength={100} value={profileJobTitle??current.jobTitle??""} onChange={e=>setProfileJobTitle(e.target.value)}/></FormRow>
                <FormRow label="Phone (optional)"><input type="tel" maxLength={25} value={profilePhone??current.phone??""} onChange={e=>setProfilePhone(e.target.value)}/></FormRow></div>
                <FormRow label="Work email (managed by organization)"><input value={current.email} disabled/></FormRow>
                {profileError&&<div className="ep-error" role="alert">{profileError}</div>}
                <div className="cc-page-actions"><Action type="submit">Save profile <ArrowRight size={16}/></Action></div>
              </form>}
              {profileMode==="security"&&<form className="ep-panel ep-form aw-profile-form" onSubmit={profileSave}>
                <div className="cc-card-heading"><h2>Change password</h2><button type="button" className="ep-button secondary" onClick={()=>{setProfileMode("view");setProfileError("");setProfilePw("");setProfilePwConfirm("");setProfileCurrentPw("");}}>Cancel</button></div>
                <p className="ep-hint">{remote?"Choose a unique password with at least 12 characters.":"This is a browser-only demo. Do not use your real work password."}</p>
                {remote&&<FormRow label="Current password"><input type="password" required autoComplete="current-password" value={profileCurrentPw} onChange={e=>setProfileCurrentPw(e.target.value)}/></FormRow>}
                <FormRow label="New password"><input type="password" required minLength={remote?12:6} autoComplete="new-password" value={profilePw} onChange={e=>setProfilePw(e.target.value)}/></FormRow>
                <FormRow label="Confirm new password"><input type="password" required minLength={remote?12:6} autoComplete="new-password" value={profilePwConfirm} onChange={e=>setProfilePwConfirm(e.target.value)}/></FormRow>
                {profileError&&<div className="ep-error" role="alert">{profileError}</div>}
                <div className="cc-page-actions"><Action type="submit">Update password</Action></div>
              </form>}
            </div>
          </div>
        </>}
        <footer className="ep-footer">{portalBrand} · Team events and experiences</footer>
      </main>
    </div>
  </div>;
}
function CompanyTable({companies,data,onView}:{companies:Company[];data:PortalData;onView:(id:string)=>void}){
  return <div className="ep-table-scroll"><table><thead><tr><th>Company</th><th>Domains</th><th>Events</th><th>Registrations</th><th>Status</th><th>Action</th></tr></thead><tbody>
    {companies.map(c=><tr key={c.id}><td><b>{c.name}</b></td><td>{c.domains.join(", ")}</td><td>{data.events.filter(e=>e.companyId===c.id).length}</td><td>{data.events.filter(e=>e.companyId===c.id).reduce((n,e)=>n+activeRegistrations(e.id,data).length,0)}</td><td><Chip tone={c.status==="active"?"green":"red"}>{c.status}</Chip></td><td><button onClick={()=>onView(c.id)}>Manage</button></td></tr>)}
  </tbody></table></div>;
}
