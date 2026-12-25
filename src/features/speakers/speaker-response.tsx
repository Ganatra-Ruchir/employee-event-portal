"use client";
import {useEffect,useState} from "react";
import {CalendarDays,CheckCircle2,Mail,MapPin,MessageCircle,Mic2,Video} from "lucide-react";
type Invitation={speaker:string;topic:string;organization:string;title:string;description:string;when:string;venue:string;online:string;contact:string};
type Choice="accepted"|"declined"|"discussion";
const CHOICES:Record<Choice,{label:string;confirm:string;done:string}>={
 accepted:{label:"Accept invitation",confirm:"Confirm: I'll speak",done:"Thank you. You're confirmed as a speaker."},
 discussion:{label:"Request discussion",confirm:"Confirm: let's talk first",done:"Thank you. The organiser will know you'd like to talk first."},
 declined:{label:"Decline invitation",confirm:"Confirm: I can't join",done:"Thank you for letting the organiser know."}
};
async function ask(body:{token:string|null;response?:Choice}){
 const r=await fetch("/api/speaker-response",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)}),d=await r.json().catch(()=>({}));
 if(!r.ok)throw Error(d.error||"Something went wrong. Please try again.");
 return d;
}
export function SpeakerResponse(){
 const [token,setToken]=useState<string|null>(null),[invitation,setInvitation]=useState<Invitation|null>(null),[choice,setChoice]=useState<Choice|null>(null);
 const [error,setError]=useState(""),[busy,setBusy]=useState(false),[done,setDone]=useState<Choice|null>(null);
 useEffect(()=>{
  // The secret is after the #, which browsers never send to servers or to other sites.
  const hash=new URLSearchParams(window.location.hash.slice(1)),secret=hash.get("token"),wanted=hash.get("choice");
  let current=true;
  ask({token:secret}).then(d=>{if(!current)return;setToken(secret);if(wanted&&wanted in CHOICES)setChoice(wanted as Choice);setInvitation(d.invitation);},e=>{if(current)setError(e.message);});
  return ()=>{current=false;};
 },[]);
 async function send(){
  if(!choice||busy)return;setBusy(true);setError("");
  try{await ask({token,response:choice});setDone(choice);window.history.replaceState(null,"",window.location.pathname);}
  catch(e){setError(e instanceof Error?e.message:"Your answer could not be saved.");}finally{setBusy(false);}
 }
 return <main className="tr-answer"><section className="ep-panel">
  {done?<div role="status"><CheckCircle2 size={34}/><h1>{CHOICES[done].done}</h1><p>Your answer for {invitation?.title} is saved. You can close this page.{invitation?.contact?" Questions? Write to "+invitation.contact+".":""}</p></div>:
  !invitation?<div role={error?"alert":"status"}><h1>Speaker invitation</h1><p>{error||"Loading your invitation…"}</p>{error&&<p>If you still need to answer, reply to the invitation email.</p>}</div>:
  <><p className="tr-answer-from">{invitation.organization} invites you to speak</p><h1>{invitation.title}</h1><p>Hello {invitation.speaker}, please check the details and let the organiser know.</p>
   <ul><li><CalendarDays size={19}/><span>{invitation.when}</span></li>{invitation.venue&&<li><MapPin size={19}/><span>{invitation.venue}</span></li>}{invitation.online&&<li><Video size={19}/><a href={invitation.online} rel="noreferrer">{invitation.online}</a></li>}{invitation.topic&&<li><Mic2 size={19}/><span>Your topic: {invitation.topic}</span></li>}<li><Mail size={19}/><span>{invitation.contact}</span></li></ul>
   {invitation.description&&<details><summary>About the event</summary><p>{invitation.description}</p></details>}
   <fieldset disabled={busy}><legend>Your answer</legend>{(Object.keys(CHOICES) as Choice[]).map(c=><label key={c} className={choice===c?"on":""}><input type="radio" name="answer" checked={choice===c} onChange={()=>setChoice(c)}/>{c==="discussion"&&<MessageCircle size={17}/>}{CHOICES[c].label}</label>)}</fieldset>
   {error&&<p className="ep-error" role="alert">{error}</p>}
   <button className="ep-button primary" disabled={!choice||busy} onClick={()=>void send()}>{busy?"Saving…":choice?CHOICES[choice].confirm:"Choose an answer"}</button>
   <p className="ep-hint">Nothing is sent until you confirm. You can answer once with this link.</p></>}
 </section></main>;
}
