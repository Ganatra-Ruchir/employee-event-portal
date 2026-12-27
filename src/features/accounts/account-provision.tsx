"use client";
import {useEffect,useRef,useState} from "react";
import {RefreshCw,UserPlus} from "lucide-react";
import {fetchV3Workspace} from "@/lib/client/v3-client-cache";
import {TemporaryPasswordField,newTemporaryPassword} from "@/features/accounts/temporary-password-field";
type Geo={countries:{organization_id:string;code:string;name:string}[];states:{id:string;organization_id:string;country_code:string;name:string}[]};
export type AccountKind="employee"|"country_admin";
/** One short form: name, work email and a first password. Company and location are worked out; questions appear only when there's a real choice. */
export default function AccountProvision({kind,companies,onClose,onCreate}:{kind:AccountKind;companies:{id:string;name:string;domains:string[]}[];onClose:()=>void;onCreate:(details:Record<string,unknown>)=>Promise<string|null>}){
 const dialog=useRef<HTMLDialogElement>(null),[geo,setGeo]=useState<Geo|null>(null),[countryChoice,setCountry]=useState(""),[stateChoice,setState]=useState("");
 const [name,setName]=useState(""),[email,setEmail]=useState(""),[department,setDepartment]=useState(""),[password,setPassword]=useState(newTemporaryPassword),[busy,setBusy]=useState(false),[error,setError]=useState(""),[loadError,setLoadError]=useState(false),[retry,setRetry]=useState(0);
 useEffect(()=>{dialog.current?.showModal();},[]);
 useEffect(()=>{let active=true;void fetchV3Workspace<Geo>({force:true}).then(g=>{if(active)setGeo(g);}).catch(()=>{if(active)setLoadError(true);});return()=>{active=false;};},[retry]);
 const manager=kind==="country_admin",label=manager?"manager":"employee",domain=email.trim().toLowerCase().split("@")[1]||"";
 const company=companies.find(c=>c.domains.some(d=>d.toLowerCase()===domain));
 const countries=(geo?.countries||[]).filter(c=>c.organization_id===company?.id),countryCode=countries.length===1?countries[0].code:countries.some(c=>c.code===countryChoice)?countryChoice:"";
 const states=(geo?.states||[]).filter(s=>s.organization_id===company?.id&&s.country_code===countryCode),stateId=states.some(s=>s.id===stateChoice)?stateChoice:"";
 const unknownDomain=domain.includes(".")&&!company;
 const companyName=companies.length===1?companies[0].name:null;
 async function submit(e:React.FormEvent){
  e.preventDefault();if(busy)return;
  if(!company){setError(companyName?"Use an approved work email for "+companyName+".":"Use a work email of a registered company.");return;}
  setBusy(true);setError("");
  try{const issue=await onCreate({level:kind,companyId:company.id,countryCode,stateId:manager?"":stateId,name,email,department,password});if(issue)setError(issue);}
  catch{setError("Unable to create the account. Check the list before trying again.");}finally{setBusy(false);}
 }
 return <dialog ref={dialog} className="evs-confirm" aria-labelledby="provision-title" onCancel={e=>{e.preventDefault();if(!busy)onClose();}}><form onSubmit={submit}>
  <h2 id="provision-title">Add {label}</h2>
  <p>{manager?"Managers run events, mark attendance and add employees for their company.":"Employees can join events and see their own volunteering."}</p>
  <label>Full name<input required minLength={2} maxLength={100} autoComplete="off" value={name} onChange={e=>setName(e.target.value)}/></label>
  <label>Work email<input required type="email" maxLength={254} autoComplete="off" value={email} onChange={e=>{setEmail(e.target.value);setError("");}} placeholder="name@company.com" aria-describedby="provision-company"/><small id="provision-company">{company?"Company: "+company.name:unknownDomain?companyName?domain+" is not an approved domain for "+companyName+".":"No active company uses "+domain+".":companyName?"Company: "+companyName:"The company is found from the email."}</small></label>
  <TemporaryPasswordField value={password} onChange={setPassword} disabled={busy}/>
  {countries.length>1&&<label>Country<select required value={countryCode} onChange={e=>{setCountry(e.target.value);setState("");}}><option value="">Select country</option>{countries.map(c=><option key={c.code} value={c.code}>{c.name}</option>)}</select></label>}
  {!manager&&states.length>1&&<label>State<select required value={stateId} onChange={e=>setState(e.target.value)}><option value="">Select state</option>{states.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>}
  {!manager&&<label>Department (optional)<input maxLength={100} value={department} onChange={e=>setDepartment(e.target.value)}/></label>}
  {loadError&&<p role="alert" className="ep-error">Unable to load company locations.<button type="button" className="ep-button plain" onClick={()=>{setLoadError(false);setRetry(v=>v+1);}}><RefreshCw size={14}/> Retry</button></p>}
  {error&&<p role="alert" className="ep-error">{error}</p>}
  <div className="evs-confirm-actions"><button type="button" className="ep-button secondary" disabled={busy} onClick={onClose}>Cancel</button><button type="submit" className="ep-button primary" disabled={busy||!geo}><UserPlus size={16}/> {busy?"Adding…":"Add "+label}</button></div>
 </form></dialog>;
}
