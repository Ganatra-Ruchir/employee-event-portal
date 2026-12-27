"use client";
import {useEffect,useRef,useState} from "react";
import {RefreshCw,UserPlus} from "lucide-react";
import {fetchV3Workspace} from "@/lib/client/v3-client-cache";
import {googleSignIn} from "@/features/auth/google-sign-in";
import {TemporaryPasswordField,newTemporaryPassword} from "@/features/accounts/temporary-password-field";
type Geo={countries:{organization_id:string;code:string;name:string}[];states:{id:string;organization_id:string;country_code:string;name:string}[]};
export type AccountKind="employee"|"state_admin"|"country_admin";
const ROLES:Record<AccountKind,[string,string]>={employee:["employee","Employees can join events and see their own volunteering."],state_admin:["state admin","State admins run events and people for one state."],country_admin:["manager","Managers run events, mark attendance and add employees for their company. The first manager is also the handler: the company's emails are sent from their Google address."]};
/**
 * One short form: a name and an email are enough. The person signs in with the Google account of that email; a first
 * password is only for people without one. Company and location are worked out, and asked only when there's a real choice.
 * With `request` it approves someone who already signed in with Google, so their name and email are fixed.
 */
export default function AccountProvision({kind,companies,request,onClose,onCreate}:{kind?:AccountKind;companies:{id:string;name:string;domains:string[]}[];request?:{email:string;full_name:string};onClose:()=>void;onCreate:(details:Record<string,unknown>)=>Promise<string|null>}){
 const dialog=useRef<HTMLDialogElement>(null),[geo,setGeo]=useState<Geo|null>(null),[countryChoice,setCountry]=useState(""),[stateChoice,setState]=useState(""),[companyChoice,setCompany]=useState(""),[role,setRole]=useState<AccountKind>(kind||"employee");
 const [name,setName]=useState(request?.full_name||""),[email,setEmail]=useState(request?.email||""),[department,setDepartment]=useState(""),[password,setPassword]=useState(newTemporaryPassword),[usePassword,setUsePassword]=useState(!googleSignIn&&!request),[busy,setBusy]=useState(false),[error,setError]=useState(""),[loadError,setLoadError]=useState(false),[retry,setRetry]=useState(0);
 useEffect(()=>{dialog.current?.showModal();},[]);
 useEffect(()=>{let active=true;void fetchV3Workspace<Geo>({force:true}).then(g=>{if(active)setGeo(g);}).catch(()=>{if(active)setLoadError(true);});return()=>{active=false;};},[retry]);
 const manager=role==="country_admin",label=ROLES[role][0],domain=email.trim().toLowerCase().split("@")[1]||"";
 const byDomain=companies.find(c=>c.domains.some(d=>d.toLowerCase()===domain)),only=companies.length===1?companies[0]:undefined;
 // Google proves who owns the address, so it doesn't have to be on the company's domain. A password doesn't prove that.
 const company=companies.find(c=>c.id===companyChoice)||byDomain||(usePassword?undefined:only);
 const countries=(geo?.countries||[]).filter(c=>c.organization_id===company?.id),countryCode=countries.length===1?countries[0].code:countries.some(c=>c.code===countryChoice)?countryChoice:"";
 const states=(geo?.states||[]).filter(s=>s.organization_id===company?.id&&s.country_code===countryCode),stateId=states.some(s=>s.id===stateChoice)?stateChoice:"";
 async function submit(e:React.FormEvent){
  e.preventDefault();if(busy)return;
  if(!company){setError(only?"With a password, use an approved work email for "+only.name+".":"Choose a company.");return;}
  setBusy(true);setError("");
  try{const issue=await onCreate({level:role,companyId:company.id,countryCode,stateId:manager?"":stateId,name,email,department,...(usePassword?{password}:{googleOnly:true})});if(issue)setError(issue);}
  catch{setError("Unable to create the account. Check the list before trying again.");}finally{setBusy(false);}
 }
 return <dialog ref={dialog} className="evs-confirm" aria-labelledby="provision-title" onCancel={e=>{e.preventDefault();if(!busy)onClose();}}><form onSubmit={submit}>
  <h2 id="provision-title">{request?"Approve "+request.full_name:"Add "+label}</h2>
  <p>{request?request.email+" signed in with Google and asked for access. Choose their company and role.":ROLES[role][1]}</p>
  <label>Full name<input required minLength={2} maxLength={100} autoComplete="off" value={name} onChange={e=>setName(e.target.value)}/></label>
  {!request&&<label>{usePassword?"Work email":"Google email"}<input required type="email" maxLength={254} autoComplete="off" value={email} onChange={e=>{setEmail(e.target.value);setError("");}} placeholder="name@company.com" aria-describedby="provision-company"/><small id="provision-company">{usePassword?(company?"Company: "+company.name:only?"Use an approved work email for "+only.name+".":"The company is found from the email."):"They sign in with “Continue with Google” using exactly this email. No password is needed."}</small></label>}
  {!only&&<label>Company<select required value={company?.id||""} onChange={e=>{setCompany(e.target.value);setCountry("");setState("");setError("");}}><option value="">Select company</option>{companies.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>}
  {!kind&&<label>Role<select value={role} onChange={e=>setRole(e.target.value as AccountKind)}><option value="employee">Employee</option><option value="state_admin">State admin</option><option value="country_admin">Manager (country admin)</option></select><small>{ROLES[role][1]}</small></label>}
  {usePassword&&<TemporaryPasswordField value={password} onChange={setPassword} disabled={busy}/>}
  {countries.length>1&&<label>Country<select required value={countryCode} onChange={e=>{setCountry(e.target.value);setState("");}}><option value="">Select country</option>{countries.map(c=><option key={c.code} value={c.code}>{c.name}</option>)}</select></label>}
  {!manager&&states.length>1&&<label>State<select required value={stateId} onChange={e=>setState(e.target.value)}><option value="">Select state</option>{states.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>}
  {role==="employee"&&usePassword&&<label>Department (optional)<input maxLength={100} value={department} onChange={e=>setDepartment(e.target.value)}/></label>}
  {googleSignIn&&!request&&<button type="button" className="ep-button plain" disabled={busy} onClick={()=>{setUsePassword(v=>!v);setError("");}}>{usePassword?"Use Google sign-in instead":"No Google account? Set a temporary password"}</button>}
  {loadError&&<p role="alert" className="ep-error">Unable to load company locations.<button type="button" className="ep-button plain" onClick={()=>{setLoadError(false);setRetry(v=>v+1);}}><RefreshCw size={14}/> Retry</button></p>}
  {!companies.length&&<p role="alert" className="ep-error">Add a company first, then approve this person.</p>}
  {error&&<p role="alert" className="ep-error">{error}</p>}
  <div className="evs-confirm-actions"><button type="button" className="ep-button secondary" disabled={busy} onClick={onClose}>Cancel</button><button type="submit" className="ep-button primary" disabled={busy||!geo||!companies.length}><UserPlus size={16}/> {busy?"Saving…":request?"Approve":"Add "+label}</button></div>
 </form></dialog>;
}
