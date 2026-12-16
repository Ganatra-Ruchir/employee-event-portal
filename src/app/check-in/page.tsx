"use client";
import {useState} from "react";
import Link from "next/link";
import {QrCode} from "lucide-react";
export default function CheckIn(){
 const [busy,setBusy]=useState(false),[message,setMessage]=useState(""),[success,setSuccess]=useState(false),[needsLogin,setNeedsLogin]=useState(false);
 async function submit(){const token=new URLSearchParams(window.location.hash.slice(1)).get("token");if(!token){setMessage("Scan a valid code supplied by your event organizer.");return;}setBusy(true);setMessage("");setNeedsLogin(false);
 try{const r=await fetch("/api/event-engagement",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"checkin",token})}),j=await r.json();if(r.status===401){setNeedsLogin(true);setMessage("Sign in in a separate tab, then return and retry.");return;}if(!r.ok)throw Error(j.error||"Check-in failed");setSuccess(true);setMessage("Check-in recorded for "+j.eventTitle+". Your organizer will verify attendance.");window.history.replaceState(null,"","/check-in");}catch(e){setMessage(e instanceof Error?e.message:"Check-in unavailable");}finally{setBusy(false);}}
 return <main className="evs-error-page"><section className="evs-error-card"><QrCode size={40}/><h1>Event check-in</h1><p>Confirm your own participation. This does not automatically award volunteering hours.</p>{!success&&<button className="ep-button primary" disabled={busy} onClick={()=>void submit()}>{busy?"Checking in…":"Confirm check-in"}</button>}{message&&<p role="status">{message}</p>}{needsLogin&&<Link className="ep-button primary" href="/?auth=login" target="_blank" rel="noopener noreferrer">Sign in</Link>}<Link className="ep-button secondary" href="/overview">Open EVS</Link></section></main>;
}
