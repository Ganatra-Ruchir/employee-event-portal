"use client";
import {useCallback,useEffect,useState} from "react";
import {AlertCircle,CheckCircle2} from "lucide-react";
import {isPersonalDomain} from "@/lib/portal-model";
import {useConfirm} from "@/components/ui/confirm-dialog";

type Status={company:boolean;portalSends:boolean;testMode:boolean;configured:boolean;connected:boolean;email:string|null;needsReconnect:boolean;lastError:string;lastErrorAt:string|null;lastSuccessAt:string|null;connectedAt:string|null;usedToday:number;limit:number;waiting:number;enabled:boolean;testRecipient:string|null;openToEveryone:boolean};
export const istTime=(v:string|null)=>v?new Date(v).toLocaleString("en-IN",{timeZone:"Asia/Kolkata",day:"numeric",month:"short",year:"numeric",hour:"numeric",minute:"2-digit"}):"—";
const RESULTS:Record<string,[boolean,string]>={
 connected:[true,"Google account connected. Send a test email to check it."],
 authorization_failed:[false,"Google access was not given. Try connecting again and choose Allow."],
 invalid_state:[false,"That sign-in attempt expired or was started elsewhere. Please connect again."],
 configuration_error:[false,"The Google keys are missing on the server. Add them, then connect again."],
 token_exchange_failed:[false,"Google rejected the connection. Check the client secret and the redirect address in Google Cloud."],
 permission_missing:[false,"Permission to send email was not ticked. Connect again and tick “Send email on your behalf”."],
 identity_missing:[false,"Google did not confirm the account's email address. Please connect again."],
 connection_failed:[false,"The connection could not be saved. Please try again."]
};
export default function GmailConnection({onChange,version}:{onChange:()=>void;version:number}){
 const confirm=useConfirm();
 const [status,setStatus]=useState<Status|null>(null),[error,setError]=useState(""),[busy,setBusy]=useState(""),[note,setNote]=useState<[boolean,string]|null>(null);
 const load=useCallback(async()=>{
  setError("");
  try{const r=await fetch("/api/auth/google/status",{cache:"no-store"}),d=await r.json();if(!r.ok)throw Error(d.error);setStatus(d);}
  catch(e){setError(e instanceof Error&&e.message?e.message:"The Google connection could not be checked");}
 },[]);
 useEffect(()=>{
  const result=/(?:^|; )google_mail_result=([a-z_]+)/.exec(document.cookie)?.[1];
  // eslint-disable-next-line react-hooks/set-state-in-effect -- reads the one-time result the Google redirect left behind
  if(result){setNote(RESULTS[result]||RESULTS.connection_failed);document.cookie="google_mail_result=; path=/; max-age=0";}
  void load();
 },[load]);
 // Sending or refreshing on the page around this panel changes these numbers too.
 useEffect(()=>{if(version)void Promise.resolve().then(load);},[version,load]);
 async function act(name:"test"|"disconnect"){
  if(busy)return;
  if(name==="disconnect"&&!(await confirm({title:"Disconnect this Google account?",message:status?.company?"Your company's invitations will go out from the portal's shared email instead, if one is connected.":"Companies without their own email can't send until an account is connected again. Waiting emails are kept.",confirmLabel:"Disconnect",danger:true})).confirmed)return;
  setBusy(name);setNote(null);
  try{const r=await fetch("/api/auth/google/"+name,{method:"POST"}),d=await r.json();setNote([r.ok,r.ok?d.message:d.error||"That didn't work. Try again."]);}
  catch{setNote([false,"The portal could not be reached. Try again."]);}
  finally{setBusy("");await load();onChange();}
 }
 if(!status)return <section className="ep-panel tr-mail">{error?<><p className="ep-error" role="alert">{error}</p><button className="ep-button secondary" onClick={()=>void load()}>Try again</button></>:<p role="status">Checking the Google connection…</p>}</section>;
 const good=status.connected&&!status.needsReconnect;
 return <section className="ep-panel tr-mail" aria-labelledby="tr-mail-title">
  <div className="tr-mail-head"><div><h2 id="tr-mail-title">{status.company?"Company email":"Portal email"}</h2><p>{status.connected?status.email||"Reconnect to confirm the address":status.company?"Connect one official address. Every invitation from your company, including those from state admins, is sent from it.":"Used by every company that hasn't connected its own email."}</p></div>
   <span className={"tr-badge "+(good?"good":status.connected?"bad":"")}>{good?"Connected":status.connected?"Needs reconnecting":"Not connected"}</span></div>
  {note&&<p className={"tr-note "+(note[0]?"good":"bad")} role={note[0]?"status":"alert"}>{note[0]?<CheckCircle2 size={18}/>:<AlertCircle size={18}/>}{note[1]}</p>}
  {status.company&&!status.connected&&<p className="tr-note"><AlertCircle size={18}/>{status.portalSends?"Until you connect one, invitations are sent from the portal's shared email.":"Invitations can't be sent until you connect one."}</p>}
  {status.email&&isPersonalDomain(status.email.split("@")[1])&&<p className="tr-note"><AlertCircle size={18}/>This is a personal address. An official mailbox on your organisation&apos;s own domain looks more trustworthy and is less likely to be marked as spam.</p>}
  {!status.configured&&<p className="tr-note bad"><AlertCircle size={18}/>Google sign-in is not fully set up on the server. The client ID, client secret, redirect address and encryption key are all needed.</p>}
  {status.needsReconnect&&<p className="tr-note bad" role="alert"><AlertCircle size={18}/>{status.lastError}. Choose Reconnect and allow access again. Waiting emails are kept.</p>}
  {!status.needsReconnect&&status.lastError&&<p className="tr-note bad"><AlertCircle size={18}/>{status.lastError} ({istTime(status.lastErrorAt)}). The portal will try again by itself.</p>}
  {!status.enabled&&<p className="tr-note"><AlertCircle size={18}/>Automatic and manual invitations are switched off. An administrator can still send a test email.</p>}
  {status.enabled&&!status.openToEveryone&&<p className="tr-note"><AlertCircle size={18}/>{status.testMode?"Test mode: only "+(status.testRecipient||"the platform's test address")+" can receive email.":"No recipients are allowed yet. Set a test address or allow all recipients on the server."}</p>}
  <dl className="tr-facts">
   <div><dt>Used today</dt><dd>{status.usedToday} of {status.limit}</dd></div><div><dt>Waiting</dt><dd>{status.waiting}</dd></div>
   <div><dt>Last email accepted</dt><dd>{istTime(status.lastSuccessAt)}</dd></div><div><dt>Connected</dt><dd>{istTime(status.connectedAt)}</dd></div>
  </dl>
  <div className="tr-actions">
   {/* A full page visit, because the next step is Google's own sign-in page. */}
   <button className={"ep-button "+(good?"secondary":"primary")} disabled={Boolean(busy)||!status.configured} onClick={()=>window.location.assign("/api/auth/google/connect")}>{status.connected?"Reconnect or change account":"Connect Google account"}</button>
   {status.connected&&<><button className={"ep-button "+(good?"primary":"secondary")} disabled={Boolean(busy)||!good||status.limit===0} onClick={()=>void act("test")}>{busy==="test"?"Sending…":"Send test email"}</button>
   <button className="ep-button secondary" disabled={Boolean(busy)} onClick={()=>void act("disconnect")}>{busy==="disconnect"?"Disconnecting…":"Disconnect"}</button></>}
  </div>
 </section>;
}
