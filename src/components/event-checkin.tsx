"use client";
import {useEffect,useState} from "react";
import Image from "next/image";
import {QrCode,RefreshCw} from "lucide-react";
type Checkin={user_id:string;checked_at:string};
export default function EventCheckin({eventId,canIssue,onCheckins}:{eventId:string;canIssue:boolean;onCheckins:(ids:string[])=>void}){
 const [open,setOpen]=useState(false),[image,setImage]=useState(""),[expiry,setExpiry]=useState(""),[count,setCount]=useState<number|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState("");
 async function refresh(){
  setBusy(true);setError("");try{const r=await fetch("/api/event-engagement?event="+encodeURIComponent(eventId),{cache:"no-store",signal:AbortSignal.timeout(15000)}),j=await r.json();if(!r.ok)throw Error(j.error||"Could not load check-ins");const rows:Checkin[]=j.checkins||[];setCount(rows.length);onCheckins(rows.map(r=>r.user_id));}catch(e){setError(e instanceof Error?e.message:"Check-ins unavailable");}finally{setBusy(false);}
 }
 async function issue(){
  setBusy(true);setError("");setImage("");setExpiry("");
  try{const r=await fetch("/api/event-engagement",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"issue",eventId})}),j=await r.json();if(!r.ok)throw Error(j.error||"Could not issue code");
   const qr=await import("qrcode");setImage(await qr.toDataURL(window.location.origin+"/check-in#token="+encodeURIComponent(j.token),{width:320,margin:4,errorCorrectionLevel:"M"}));setExpiry(j.expiresAt);
  }catch(e){setError(e instanceof Error?e.message:"Unable to generate QR code");}finally{setBusy(false);}
 }
 useEffect(()=>{if(!expiry)return;const timer=setTimeout(()=>{setImage("");setExpiry("");},Math.max(0,Date.parse(expiry)-Date.now()));return()=>clearTimeout(timer);},[expiry]);
 return <section className="evd-card"><div className="evd-section-head"><h3><QrCode size={18}/> QR check-in</h3><button onClick={()=>{setOpen(v=>!v);if(!open)void refresh();}}>{open?"Close":"Open"}</button></div>{open&&<><p>Registered volunteers scan the code with their phone camera and sign in. Check-ins are suggestions for the roster, not verified attendance.</p>{canIssue&&<button className="evd-small-button" onClick={()=>void issue()} disabled={busy}>{image?"Rotate code":"Generate 10-minute QR code"}</button>}{image&&<div><Image src={image} alt="Temporary event check-in QR code" width={320} height={320} unoptimized style={{width:"min(100%,320px)",height:"auto"}}/><p>Expires at {new Date(expiry).toLocaleTimeString("en-IN",{hour:"numeric",minute:"2-digit",timeZone:"Asia/Kolkata"})} IST. Rotating invalidates the previous code.</p></div>}<button className="evd-small-button" disabled={busy} onClick={()=>void refresh()}><RefreshCw size={15}/> Refresh check-ins</button>{count!==null&&<p>{count} employees checked in. Review the marked roster individually.</p>}{error&&<p role="alert" className="ep-error">{error}</p>}</>}</section>;
}
