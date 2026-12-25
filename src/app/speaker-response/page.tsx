"use client";
import {useState} from "react";
export default function SpeakerResponse(){
 const [busy,setBusy]=useState(false),[message,setMessage]=useState(""),[done,setDone]=useState(false);
 async function respond(response:string){
  if(busy||done)return;setBusy(true);setMessage("");
  try{const token=new URLSearchParams(window.location.hash.slice(1)).get("token");const r=await fetch("/api/speaker-response",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({token,response})});const data=await r.json();if(!r.ok)throw Error(data.error||"Unable to respond");setDone(true);setMessage("Your response has been recorded.");window.history.replaceState(null,"",window.location.pathname);}catch(e){setMessage(e instanceof Error?e.message:"Unable to respond");}finally{setBusy(false);}
 }
 return <main style={{maxWidth:560,margin:"60px auto",padding:24}} className="ep-panel"><h1>Speaker invitation</h1><p>Choose your response to the invitation you received.</p>{!done&&<div style={{display:"grid",gap:12}}>{[["accepted","Accept invitation"],["declined","Decline invitation"],["discussion","Request discussion"]].map(([value,label])=><button key={value} className="ep-button secondary" disabled={busy} onClick={()=>void respond(value)}>{label}</button>)}</div>}<p role="status">{message}</p></main>;
}
