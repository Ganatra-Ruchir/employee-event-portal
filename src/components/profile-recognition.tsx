"use client";
import {useEffect,useState} from "react";
import {Award,FileText,RefreshCw,ChevronRight} from "lucide-react";
import {fetchV3Workspace} from "@/lib/v3-client-cache";
import {previewWorkspace} from "@/lib/v3-preview";
import type {Person,PortalData} from "@/lib/portal-model";
import {buildBadges,type BadgeRow} from "@/lib/volunteer-badges";
import {BadgeSummary,EventBadgeTile} from "@/components/volunteer-achievements";
import {WorkspaceSkeleton} from "@/components/workspace-skeleton";
type Response={level:string;contributions?:BadgeRow[]};
const date=(s:string)=>new Date(s).toLocaleDateString("en-IN",{day:"numeric",month:"short",year:"numeric",timeZone:"Asia/Kolkata"});
export default function ProfileRecognition({user,data,remote,now,onAchievements,onEvent,certificatesOnly=false}:{user:Person;data:PortalData;remote:boolean;now:number;onAchievements:()=>void;onEvent:(id:string)=>void;certificatesOnly?:boolean}){
 const [certificateQuery,setCertificateQuery]=useState("");

 const [result,setResult]=useState<Response|null>(null),[error,setError]=useState(""),[retry,setRetry]=useState(0),[certificateLimit,setCertificateLimit]=useState(certificatesOnly?6:3),[badgeLimit,setBadgeLimit]=useState(3);
 useEffect(()=>{if(!remote)return;let active=true;void fetchV3Workspace<Response>({force:true}).then(r=>{if(active){if(r.level!=="employee")throw Error("Recognition is available for employee accounts only.");setResult(r);}}).catch(e=>{if(active)setError(e instanceof Error?e.message:"Unable to load recognition");});return()=>{active=false;};},[remote,user.id,retry]);
 const workspace=remote?result:previewWorkspace(user,data);
 if(!workspace)return <section className="evb-profile-recognition">{error?<div className="ep-panel" role="alert"><p>{error}</p><button type="button" className="ep-button secondary" onClick={()=>{setError("");setRetry(v=>v+1);}}>Retry</button></div>:<WorkspaceSkeleton kind="achievements"/>}</section>;
 if(workspace.level!=="employee")return null;
 const rows=workspace.contributions||[],b=buildBadges(rows,now);
 const filteredCertificates=b.events.filter(event=>[event.title,event.category,date(event.date)].join(" ").toLowerCase().includes(certificateQuery.trim().toLowerCase()));
 return <div className={"evb-profile-recognition"+(certificatesOnly?" ig-certificates-only":"")} aria-label="Employee recognition">
 {!certificatesOnly&&<><BadgeSummary rows={rows} now={now} onOpen={onAchievements}/>
 <section className="evd-card evb-profile-events"><div className="evd-section-head"><h3><Award size={18}/> Earned event badges ({b.events.length})</h3></div>{b.events.length?<div className="evb-profile-event-grid">{b.events.slice(0,badgeLimit).map(event=><EventBadgeTile key={event.id} event={event} onEvent={onEvent}/>)}</div>:<p>Your event badges will appear after you complete an event and your attendance is verified.</p>}{badgeLimit<b.events.length&&<button type="button" className="evd-small-button" onClick={()=>setBadgeLimit(v=>v+3)}>Show more event badges</button>}</section></>}
 {certificatesOnly&&<><div className="evs-certificate-stat-strip"><div><strong>{b.events.length}</strong><small>Certificates</small></div><div><strong>{Number(b.hours.toFixed(2))}</strong><small>Verified hours</small></div></div><label className="evs-certificate-search"><input aria-label="Search certificates" placeholder="Search certificates…" type="search" value={certificateQuery} onChange={e=>{setCertificateQuery(e.target.value);setCertificateLimit(6);}}/></label></>}<section className="evd-card evb-profile-certificates" id="certificates"><div className="evd-section-head"><h3><FileText size={18}/> My certificates ({b.events.length})</h3>{remote&&<button type="button" aria-label="Refresh recognition" onClick={()=>{setError("");setRetry(v=>v+1);}}><RefreshCw size={15}/></button>}</div><p>Certificates are available after your attendance and contribution have been verified. Open a certificate to print it or save it as PDF.</p>{error&&<p className="ep-error" role="alert">{error}</p>}{filteredCertificates.length?<div className="evb-certificate-list">{filteredCertificates.slice(0,certificateLimit).map(event=><article className="evb-certificate-row" key={event.id}><div className="evb-cert-icon"><FileText size={25}/></div><div><strong>{event.title}</strong><small>{date(event.date)} · {Number((event.minutes/60).toFixed(2))} verified hours</small><small>Verified participation</small></div>{remote?<a className="evd-small-button" href={"/certificates/"+encodeURIComponent(event.id)}>View / Save PDF <ChevronRight size={14}/></a>:<PreviewCertificateAction id={event.id} name={user.fullName}/>}</article>)}</div>:<p className="ep-hint">{certificateQuery?"No matching certificates.":"No certificates yet. Your eligible completed events will appear here automatically."}</p>}{certificateLimit<filteredCertificates.length&&<button type="button" className="evd-small-button" onClick={()=>setCertificateLimit(v=>v+3)}>Show more certificates</button>}</section>
 </div>;
}

function PreviewCertificateAction({id,name}:{id:string;name:string}){
 const [active,setActive]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState("");
 useEffect(()=>{let live=true;void import("@/lib/certificates/preview-template").then(m=>m.getPreviewTemplate(id)).then(t=>{if(live)setActive(!!t);}).catch(()=>{});return()=>{live=false;};},[id]);
 if(!active)return <small>Template not activated</small>;
 return <div><button type="button" className="evd-small-button" disabled={busy} onClick={async()=>{setBusy(true);setError("");try{const m=await import("@/lib/certificates/preview-template");await m.downloadPreviewCertificate(id,name);}catch(e){setError(e instanceof Error?e.message:"Unable to generate certificate");}finally{setBusy(false);}}}>{busy?"Generating…":"Download PDF"}</button>{error&&<small role="alert">{error}</small>}</div>;
}
