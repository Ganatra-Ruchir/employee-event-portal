"use client";
import {useEffect,useState} from "react";
import {Building2,Users,CalendarDays,Clock3,TicketCheck,CheckCircle2,MapPin,ArrowRight,AlertCircle,Network,ShieldCheck,TrendingUp} from "lucide-react";
import type {Person,PortalData,PortalEvent} from "@/lib/portal-model";
import {eventAccess,registrationState} from "@/lib/portal-model";
import {previewWorkspace} from "@/lib/demo/v3-preview";
import {fetchV3Workspace,invalidateV3Workspace} from "@/lib/client/v3-client-cache";
import {WorkspaceSkeleton,LoadingError} from "@/components/ui/workspace-skeleton";
import {eventGoal,SDG_NAMES,SDG_COLORS} from "@/lib/insights/employee-impact";
import {monthBounds} from "@/lib/insights/v3-dashboard";
import {countryParticipationMetrics,type CountryParticipationRow} from "@/lib/insights/country-participation";
import {CountUp} from "@/components/ui/count-up";
import {EventCover} from "@/features/events/event-discovery";
import {MiniCalendar} from "@/features/events/mini-calendar";
type Row=Record<string,string|number|null>;
type Workspace={scope?:Row|null;members?:Row[];countries?:Row[];states?:Row[];branches?:Row[];impact?:Row[];attendance?:Row[]};
type Route="events"|"attendance"|"people"|"companies"|"hierarchy"|"invitations";
const n=(v:unknown)=>Number(v)||0;
const fmt=(v:number)=>v.toLocaleString("en-IN",{maximumFractionDigits:2});
const date=(s:string)=>new Date(s).toLocaleDateString("en-IN",{day:"numeric",month:"short",year:"numeric",timeZone:"Asia/Kolkata"});
const SHADES=["#7a1230","#2f6fe4","#a3967c"];
function Bars({rows,suffix=""}:{rows:{label:string;value:number;color?:string}[];suffix?:string}){
 const max=Math.max(1,...rows.map(r=>r.value));
 return <div className="ard-bars">{rows.length?rows.map((r,i)=><div key={i}><span>{r.label}</span><div className="ard-track"><i style={{width:100*r.value/max+"%",background:r.color||SHADES[i%SHADES.length]}}/></div><strong>{fmt(r.value)}{suffix}</strong></div>):<p>No records in this scope.</p>}</div>;
}
function CountryStateChart({rows}:{rows:CountryParticipationRow[]}){
 if(!rows.length)return <p>No states in this scope.</p>;
 const peak=Math.max(1,...rows.flatMap(r=>[r.events,r.attendees]));
 const step=Math.max(1,Math.ceil(peak/5)),max=step*Math.ceil(peak/step);
 return <div className="ard-country-chart"><div className="ard-country-chart-scroll"><div className="ard-country-chart-inner" style={{minWidth:Math.max(220,rows.length*72)}} role="img" aria-label={rows.map(r=>r.label+": "+r.events+" events, "+r.attendees+" employees attending").join("; ")}><div className="ard-country-axis">{Array.from({length:max/step+1},(_,i)=><span key={i}>{max-i*step}</span>)}</div><div className="ard-country-plot"><div className="ard-country-gridlines" aria-hidden="true">{Array.from({length:max/step+1},(_,i)=><i key={i}/>)}</div><div className="ard-country-groups">{rows.map(r=><div key={r.id} className="ard-country-group"><div className="ard-country-pair">{([{value:r.events,kind:"events"},{value:r.attendees,kind:"attendance"}] as const).map(b=><div className={"ard-country-bar "+b.kind} key={b.kind}><div className="ard-country-bar-fill" style={{height:100*b.value/max+"%"}}><strong>{fmt(b.value)}</strong></div></div>)}</div><small title={r.label}>{r.label}</small></div>)}</div></div></div></div><div className="ard-country-legend"><span><i/> Events</span><span><i/> Employees attending</span></div><small>Published events by assigned state · distinct employees with present attendance by employee state</small></div>;
}
function Panel({title,children,action}:{title:string;children:React.ReactNode;action?:React.ReactNode}){
 return <section className="evd-card ard-panel"><div className="evd-section-head"><h3>{title}</h3>{action}</div>{children}</section>;
}
function previewImpact(data:PortalData,events:PortalEvent[],ids:Set<string>,now:number):Row[]{
 return events.filter(e=>e.status==="published"&&Date.parse(e.endsAt)<=now).map(e=>{
  const regs=data.registrations.filter(r=>r.eventId===e.id&&r.status==="going"&&ids.has(r.userId));
  let present=0,absent=0,minutes=0;
  for(const r of regs){const mark=data.v3?.attendanceMarks?.find(m=>m.eventId===e.id&&m.userId===r.userId),c=data.v3?.contributions.find(c=>c.event_id===e.id&&c.user_id===r.userId);if(mark?.status==="present"||(!mark&&c)){present++;minutes+=n(c?.volunteer_minutes);}else if(mark?.status==="absent")absent++;}
  return {event_id:e.id,registered:regs.length,present,absent,unmarked:regs.length-present-absent,minutes};
 });
}
export default function RoleDashboard({user,data,remote,role,now,onEvent,onNavigate}:{user:Person;data:PortalData;remote:boolean;role:"root"|"country_admin"|"state_admin";now:number;onEvent:(id:string)=>void;onNavigate:(route:Route)=>void}){
 const [retry,setRetry]=useState(0);
 const [server,setServer]=useState<Workspace|null>(null),[error,setError]=useState("");
 useEffect(()=>{if(!remote)return;let live=true;fetchV3Workspace<Workspace>().then(w=>{if(live)setServer(w);}).catch(()=>{if(live)setError("Scoped analytics unavailable. Try refreshing.");});return()=>{live=false};},[remote,user.id,retry]);
 const ws:Workspace|null=remote?server:previewWorkspace(user,data);
 if(!ws)return error?<LoadingError message={error} onRetry={()=>{invalidateV3Workspace();setError("");setRetry(v=>v+1);}}/>:<WorkspaceSkeleton kind="dashboard"/>;
 const root=role==="root",state=role==="state_admin",scope=ws?.scope,org=data.companies.find(c=>c.id===user.companyId);
 const employees=(ws?.members||[]).filter(m=>m.level==="employee");
 const ids=new Set(employees.map(m=>String(m.user_id)));
 const events=data.events.filter(e=>root||e.companyId===user.companyId&&eventAccess(user,e,data)&&(!scope?.country_code||!e.countryCode||e.countryCode===scope.country_code)&&(!state||e.stateId===scope?.state_id));
 const published=events.filter(e=>e.status==="published"),upcoming=published.filter(e=>Date.parse(e.startsAt)>now&&eventAccess(user,e,data)).sort((a,b)=>Date.parse(a.startsAt)-Date.parse(b.startsAt));
 const impact=remote?(ws?.impact||[]):previewImpact(data,published,ids,now);
 const available=!!ws&&(!remote||!!ws.impact);
 const present=impact.reduce((s,r)=>s+n(r.present),0),absent=impact.reduce((s,r)=>s+n(r.absent),0),pending=impact.reduce((s,r)=>s+n(r.unmarked),0),hours=impact.reduce((s,r)=>s+n(r.minutes),0)/60;
 const country=role==="country_admin",countryAvailable=Array.isArray(ws.attendance),countryStats=country?countryParticipationMetrics(ws.states||[],employees,events.filter(e=>!remote||e.countryCode===scope?.country_code||!!e.stateId&&ws.states?.some(s=>s.id===e.stateId)),ws.attendance||[],now):null;
 const active=employees.filter(m=>(m.status||data.users.find(u=>u.id===m.user_id)?.status)==="active").length;
 // Cancelling an event leaves its registrations in place, so only published events count.
 const eventIds=new Set(published.map(e=>e.id));
 const regs=data.registrations.filter(r=>eventIds.has(r.eventId)&&r.status==="going"&&ids.has(r.userId));
 const byEvent=new Map(events.map(e=>[e.id,e]));
 const groupRows=(root?data.companies.map(c=>({id:c.id,name:c.name})):state?(ws?.branches||[]):(ws?.states||[])).map(g=>({label:String(g.name),value:employees.filter(m=>(root?m.organization_id:state?m.branch_id:m.state_id)===g.id).length})).concat(state&&employees.some(m=>!m.branch_id)?[{label:"State-wide",value:employees.filter(m=>!m.branch_id).length}]:[]).sort((a,b)=>b.value-a.value);
 const monthRows=Array.from({length:6},(_,i)=>{const [start,end]=monthBounds(now,i-5);return {label:new Date(start).toLocaleDateString("en-IN",{month:"short",timeZone:"Asia/Kolkata"}),value:impact.filter(r=>{const e=byEvent.get(String(r.event_id));return e&&Date.parse(e.startsAt)>=start&&Date.parse(e.startsAt)<end;}).reduce((s,r)=>s+n(r.minutes),0)/60};});
 const max=Math.max(1,...monthRows.map(m=>m.value));
 const sdgs=SDG_NAMES.map((name,i)=>({label:(i+1)+" · "+name,value:impact.filter(r=>n(r.present)>0&&byEvent.has(String(r.event_id))&&eventGoal(byEvent.get(String(r.event_id))!)===i+1).length,color:SDG_COLORS[i]})).filter(g=>g.value>0).sort((a,b)=>b.value-a.value).slice(0,5);
 const queue=impact.filter(r=>n(r.unmarked)>0).sort((a,b)=>n(b.unmarked)-n(a.unmarked)).slice(0,5);
 const recent=regs.slice().sort((a,b)=>Date.parse(b.createdAt)-Date.parse(a.createdAt)).slice(0,4);
 const attention=events.filter(e=>e.status==="draft"||e.status==="published"&&Date.parse(e.startsAt)>now&&["waitlist","full","closed"].includes(registrationState(e,data,now))).slice(0,4);
 const scopeName=state?String(ws?.states?.find(s=>s.id===scope?.state_id)?.name||"Assigned state"):root?"Platform overview":org?.name||"Company overview";
 const metrics:{label:string;value:number|null;icon:typeof Users;narrative?:string}[]=country&&countryStats?[{label:"States",value:countryStats.states,icon:MapPin},{label:"Employees",value:countryStats.employees,icon:Users,narrative:countryAvailable?fmt(countryStats.activeEmployees)+" active employees · attended ≥20% of eligible events":"Active employee attendance unavailable"},{label:"Total events",value:countryStats.totalEvents,icon:CalendarDays},{label:"Upcoming events",value:upcoming.length,icon:CalendarDays},{label:"Attendance to verify",value:available?pending:null,icon:AlertCircle}]:[...(root?[{label:"Organizations",value:data.companies.filter(c=>c.status==="active").length,icon:Building2}]:[]),{label:"Employees",value:ws?employees.length:null,icon:Users},{label:"Active accounts",value:ws?active:null,icon:ShieldCheck},{label:"Verified hours",value:available?hours:null,icon:Clock3},{label:"Upcoming events",value:ws||root?upcoming.length:null,icon:CalendarDays},{label:root?"Confirmed RSVPs":"Attendance to verify",value:root?(ws?regs.length:null):(available?pending:null),icon:root?TicketCheck:AlertCircle}];
 const go=(r:Route,label:string)=><button className="evd-small-button ard-link" onClick={()=>onNavigate(r)}>{label}<ArrowRight size={14}/></button>;
 return <div className="aw-root ard-root" data-role={role}>
 <header className="ard-heading"><div><small>{root?"PLATFORM ADMINISTRATION":state?"STATE MANAGER · DAILY OPERATIONS":"COMPANY ADMINISTRATION"}</small><h1>{scopeName}</h1><p>{root?"Manage partner organizations, access and verified participation.":state?"Track your assigned state, attendance and team activity.":"Manage employee participation, locations and volunteering activity."}</p></div><span className="ard-scope"><MapPin size={16}/>{root?"All organizations":String(scope?.country_code||"Assigned scope")}</span></header>
 {error&&<div className="ep-info" role="alert">{error}</div>}
 <section className="cc-kpi-grid ard-kpis">{metrics.map(m=><div className="cc-kpi" key={m.label}><m.icon size={19}/><strong>{m.value===null?"—":<CountUp value={m.value}/>}</strong><span>{m.label}</span>{m.narrative&&<small className="ard-active-note" title="Present attendance at a minimum of 20% of completed, eligible published events">{m.narrative}</small>}</div>)}</section>
 <div className="ard-grid">
 {country&&countryStats?<><Panel title="Events and employee attendance by state">{countryAvailable?<CountryStateChart rows={countryStats.rows}/>:<p>Scoped attendance data unavailable.</p>}</Panel><Panel title="Verified volunteer hours by state">{countryAvailable?<Bars rows={countryStats.rows.filter(r=>r.id!=="__countrywide__").map(r=>({label:r.label,value:r.hours,color:"#2f6fe4"}))} suffix=" h"/>:<p>Verified hours unavailable.</p>}<small>Verified registered attendance · grouped by employee state</small></Panel></>:<>
 <Panel title={root?"Organization comparison":state?"Employees by branch":"Employees by state"}>{ws?<Bars rows={groupRows}/>:<p>Loading scoped employee data…</p>}</Panel>
 <Panel title="Verified volunteer hours"><div className="ard-trend" role="img" aria-label={available?monthRows.map(m=>m.label+" "+fmt(m.value)+" hours").join(", "):"Verified hours unavailable"}>{monthRows.map(m=><div key={m.label}><strong>{available?fmt(m.value):"—"}</strong><div className="ard-trend-track"><i style={{height:available?100*m.value/max+"%":"0%"}}/></div><small>{m.label}</small></div>)}</div><small>Last six months · verified registered attendance</small></Panel>
 </>}
 {root?<Panel title="Geographic coverage" action={go("hierarchy","Manage locations")}><div className="ard-coverage">{[{label:"Countries",value:ws?.countries?.length},{label:"States",value:ws?.states?.length},{label:"Branches",value:ws?.branches?.length}].map(x=><div key={x.label}><Network size={20}/><strong>{x.value??"—"}</strong><small>{x.label}</small></div>)}</div></Panel>:<MiniCalendar events={upcoming} now={now} onEvent={onEvent} eventLabel="Scheduled event"/>}
 <Panel title="Attendance outcomes"><div className="ard-attendance"><div className="ard-donut" style={{background:available&&present+absent+pending?("conic-gradient(#2f6fe4 0 "+100*present/(present+absent+pending)+"%,#7a1230 "+100*present/(present+absent+pending)+"% "+100*(present+absent)/(present+absent+pending)+"%,#d3c6a8 0)"):"#d3c6a8"}}><div><strong>{available&&present+absent+pending?Math.round(100*present/(present+absent+pending))+"%":"—"}</strong><small>Present</small></div></div><div className="ard-legend">{[{label:"Present",v:present,color:"#2f6fe4"},{label:"Absent",v:absent,color:"#7a1230"},{label:"Not marked",v:pending,color:"#d3c6a8"}].map(r=><div key={r.label}><i style={{background:r.color}}/><span>{r.label}</span><strong>{available?fmt(r.v):"—"}</strong></div>)}</div></div><small>Completed registrations only · walk-ins excluded</small></Panel>
 <Panel title="SDG engagement">{available?<Bars rows={sdgs}/>:<p>Verified analytics unavailable.</p>}<small>Distinct events with recorded present attendance; top five primary goals.</small></Panel>
 <Panel title={root?"Administration":"Daily operations"}><div className="ard-actions">{root?<>{go("companies","Companies & accounts")}{go("hierarchy","Global hierarchy")}</>:<>{go("attendance","Review attendance")}{go("people","Manage employees")}{go("events","Manage events")}{!state&&go("hierarchy","Manage locations")}</>}</div></Panel>
 <Panel title={root?"Upcoming partner events":"Upcoming events"} action={go("events","View all")}><div className="evd-events">{upcoming.slice(0,4).map(e=><button className="evd-event-row" key={e.id} onClick={()=>onEvent(e.id)}><div className="evd-thumb"><EventCover event={e}/></div><span className="evd-event-copy"><strong>{e.title}</strong><small>{date(e.startsAt)} · {e.format==="online"?"Online":e.location||e.format}</small><small>{root?data.companies.find(c=>c.id===e.companyId)?.name:e.category}</small></span><ArrowRight size={15}/></button>)}{!upcoming.length&&<p>No upcoming events in this scope.</p>}</div></Panel>
 <Panel title={root?"Organizations":state?"Attendance queue":"Needs attention"}>{root?<div className="ard-actions">{data.companies.slice(0,5).map(c=><button className="evd-event-row" key={c.id} onClick={()=>onNavigate("companies")}><Building2 size={18}/><span className="evd-event-copy"><strong>{c.name}</strong><small>{c.status}</small></span><ArrowRight size={15}/></button>)}</div>:state?<div className="ard-actions">{queue.map(r=><button className="evd-event-row" key={String(r.event_id)} onClick={()=>onNavigate("attendance")}><AlertCircle size={18}/><span className="evd-event-copy"><strong>{byEvent.get(String(r.event_id))?.title||"Completed event"}</strong><small>{r.unmarked} unmarked registrations</small></span><ArrowRight size={15}/></button>)}{!queue.length&&<p>{available?"No unmarked registrations.":"Attendance data unavailable."}</p>}</div>:<div className="ard-actions">{attention.map(e=><button className="evd-event-row" key={e.id} onClick={()=>onEvent(e.id)}><AlertCircle size={18}/><span className="evd-event-copy"><strong>{e.title}</strong><small>{e.status==="draft"?"Draft waiting to publish":registrationState(e,data,now)}</small></span></button>)}{!attention.length&&<p>No event alerts.</p>}</div>}</Panel>
 <Panel title="Recent registrations">{recent.map(r=><button className="evd-event-row" key={r.id} onClick={()=>onEvent(r.eventId)}><CheckCircle2 size={17}/><span className="evd-event-copy"><strong>{byEvent.get(r.eventId)?.title}</strong><small>{date(r.createdAt)}</small></span></button>)}{!recent.length&&<p>No recent registrations.</p>}</Panel>
 </div>
 <p className="ard-footer"><TrendingUp size={14}/> Metrics reflect scoped records; registrations are not verified attendance.</p>
 </div>;
}
