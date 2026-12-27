"use client";
import {useEffect,useState,useRef} from "react";
import Image from "next/image";
import QRCode from "qrcode";
import {QrCode,Download,RefreshCw} from "lucide-react";
import type {PortalEvent} from "@/lib/portal-model";
import {eventPath} from "@/lib/access/portal-routing";
type Code={image:string;expiresAt:number};
const options={width:320,margin:4,errorCorrectionLevel:"M" as const};
export default function EventQrPanel({event,now,remote}:{event:PortalEvent;now:number;remote:boolean}){
 const [share,setShare]=useState(""),[shareError,setShareError]=useState(""),[code,setCode]=useState<Code|null>(null),[error,setError]=useState(""),[retry,setRetry]=useState(0),[loading,setLoading]=useState(false);
 const active=remote&&now>=Date.parse(event.startsAt)&&now<Date.parse(event.endsAt)+900000;
 const issueRef=useRef<Promise<Code>|null>(null);
 useEffect(()=>{let alive=true;void QRCode.toDataURL(new URL(eventPath(event.id),window.location.origin).toString(),options).then(url=>{if(alive)setShare(url);}).catch(()=>{if(alive)setShareError("Event QR could not be generated.");});return()=>{alive=false;};},[event.id]);
 useEffect(()=>{if(!active)return;let alive=true,timer:ReturnType<typeof setTimeout>|undefined;
  async function issue(){
   if(!alive)return;setLoading(true);setError("");
   try{
    if(!issueRef.current)issueRef.current=(async()=>{const r=await fetch("/api/event-engagement",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"issue",eventId:event.id})}),j=await r.json();if(!r.ok)throw Error(j.error||"Check-in unavailable");const url=new URL("/check-in",window.location.origin);url.hash=new URLSearchParams({token:j.token}).toString();return {image:await QRCode.toDataURL(url.toString(),options),expiresAt:Date.parse(j.expiresAt)};})().finally(()=>{issueRef.current=null;});
    const next=await issueRef.current;if(!alive)return;setCode(next);// The last code runs until check-in closes. The minimum wait covers a device clock that is wrong.
    if(next.expiresAt<Date.parse(event.endsAt)+899000)timer=setTimeout(()=>void issue(),Math.max(60000,next.expiresAt-Date.now()-20000));
   }catch(e){if(alive)setError(e instanceof Error?e.message:"Check-in unavailable");}finally{if(alive)setLoading(false);}
  }
  void Promise.resolve().then(issue);return()=>{alive=false;if(timer)clearTimeout(timer);};
 },[active,event.id,event.endsAt,retry]);
 const usable=active&&code&&code.expiresAt>now;
 return <section className="ep-panel evs-qr-panel"><div className="evd-section-head"><h3><QrCode size={19}/> Event QR codes</h3><small>Generated automatically</small></div><div className="evs-qr-grid"><div className="evs-qr-item"><div><strong>Event registration QR</strong><p>Scan to open this event and RSVP.</p>{share&&<a className="ep-button secondary" href={share} download={"EVS-event-"+event.id+".png"}><Download size={14}/> Download QR</a>}{shareError&&<small role="alert">{shareError}</small>}</div>{share&&<Image unoptimized src={share} width={128} height={128} alt="QR code for event registration"/>}</div><div className="evs-qr-item"><div><strong>Attendance check-in QR</strong><p>{!remote?"Available in production.":now<Date.parse(event.startsAt)?"Activates automatically at the scheduled start.":!active?"Check-in closed.":usable?"Employees scan to record check-in. Manager verification is still required.":loading?"Generating secure check-in code…":"Check-in code unavailable."}</p>{usable&&<small>Expires at {new Date(code.expiresAt).toLocaleTimeString("en-IN",{hour:"2-digit",minute:"2-digit"})}. Refreshes automatically.</small>}{error&&<><small role="alert">{error}</small><button type="button" className="ep-button secondary" disabled={loading} onClick={()=>setRetry(v=>v+1)}><RefreshCw size={14}/> Retry</button></>}</div>{usable&&<Image unoptimized src={code.image} width={128} height={128} alt="Time-limited attendance check-in QR code"/>}</div></div></section>;
}
