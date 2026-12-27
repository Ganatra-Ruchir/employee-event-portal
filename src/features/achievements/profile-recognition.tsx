"use client";
import {useEffect,useState} from "react";
import {Award,FileText,RefreshCw,ChevronRight} from "lucide-react";
import {fetchV3Workspace} from "@/lib/client/v3-client-cache";
import {previewWorkspace} from "@/lib/demo/v3-preview";
import type {Person,PortalData} from "@/lib/portal-model";
import {buildBadges,type BadgeRow} from "@/lib/insights/volunteer-badges";
import {BadgeSummary,EventBadgeTile} from "@/features/achievements/volunteer-achievements";
import {WorkspaceSkeleton} from "@/components/ui/workspace-skeleton";
type Response={level:string;contributions?:BadgeRow[]};
const date=(s:string)=>new Date(s).toLocaleDateString("en-IN",{day:"numeric",month:"short",year:"numeric",timeZone:"Asia/Kolkata"});
export default function ProfileRecognition({user,data,remote,now,onAchievements,onEvent}:{user:Person;data:PortalData;remote:boolean;now:number;onAchievements:()=>void;onEvent:(id:string)=>void}){
 const [result,setResult]=useState<Response|null>(null),[error,setError]=useState(""),[retry,setRetry]=useState(0),[certificateLimit,setCertificateLimit]=useState(3),[badgeLimit,setBadgeLimit]=useState(3);
 useEffect(()=>{if(!remote)return;let active=true;void fetchV3Workspace<Response>({force:true}).then(r=>{if(active){if(r.level!=="employee")throw Error("Recognition is available for employee accounts only.");setResult(r);}}).catch(e=>{if(active)setError(e instanceof Error?e.message:"Unable to load recognition");});return()=>{active=false;};},[remote,user.id,retry]);
 const workspace=remote?result:previewWorkspace(user,data);
 if(!workspace)return <section className="evb-profile-recognition">{error?<div className="ep-panel" role="alert"><p>{error}</p><button type="button" className="ep-button secondary" onClick={()=>{setError("");setRetry(v=>v+1);}}>Retry</button></div>:<WorkspaceSkeleton kind="achievements"/>}</section>;
 if(workspace.level!=="employee")return null;
 const rows=workspace.contributions||[],b=buildBadges(rows,now);
 return <div className="evb-profile-recognition" aria-label="Employee recognition">
 <BadgeSummary rows={rows} now={now} onOpen={onAchievements}/>
 <section className="evd-card evb-profile-events"><div className="evd-section-head"><h3><Award size={18}/> Earned event badges ({b.events.length})</h3><button type="button" onClick={onAchievements}>Full collection</button></div>{b.events.length?<div className="evb-profile-event-grid">{b.events.slice(0,badgeLimit).map(event=><EventBadgeTile key={event.id} event={event} onEvent={onEvent} canOpen={data.events.some(e=>e.id===event.id)}/>)}</div>:<p>Your event badges will appear after you complete an event and your attendance is verified.</p>}{badgeLimit<b.events.length&&<button type="button" className="evd-small-button" onClick={()=>setBadgeLimit(v=>v+3)}>Show more event badges</button>}</section>
 <section className="evd-card evb-profile-certificates" id="certificates"><div className="evd-section-head"><h3><FileText size={18}/> My certificates ({b.events.length})</h3>{remote&&<button type="button" aria-label="Refresh recognition" onClick={()=>{setError("");setRetry(v=>v+1);}}><RefreshCw size={15}/></button>}</div><p>Certificates are available after your attendance and contribution have been verified. Open a certificate to print it or save it as PDF.</p>{error&&<p className="ep-error" role="alert">{error}</p>}{b.events.length?<div className="evb-certificate-list">{b.events.slice(0,certificateLimit).map(event=><article className="evb-certificate-row" key={event.id}><div className="evb-cert-icon"><FileText size={25}/></div><div><strong>{event.title}</strong><small>{date(event.date)} · {Number((event.minutes/60).toFixed(2))} verified hours</small><small>Verified participation</small></div>{remote?<a className="evd-small-button" href={"/certificates/"+encodeURIComponent(event.id)}>View / Save PDF <ChevronRight size={14}/></a>:<small>Sample certificate</small>}</article>)}</div>:<p className="ep-hint">No certificates yet. Your eligible completed events will appear here automatically.</p>}{certificateLimit<b.events.length&&<button type="button" className="evd-small-button" onClick={()=>setCertificateLimit(v=>v+3)}>Show more certificates</button>}</section>
 </div>;
}
