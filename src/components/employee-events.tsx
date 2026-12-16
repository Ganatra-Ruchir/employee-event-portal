"use client";
import {useState} from "react";
import {CalendarDays,Clock3,CheckCircle2,Search,LayoutGrid,List,Filter,ArrowRight,Bell,MapPin,TicketCheck} from "lucide-react";
import type {PortalData,PortalEvent,Person} from "@/lib/portal-model";
import {eventAccess,registrationState,waitlistPosition} from "@/lib/portal-model";
import {EventCover,EventTile} from "@/components/event-discovery";
import {MiniCalendar} from "@/components/mini-calendar";
type Tab="Upcoming"|"My registrations"|"Waitlisted"|"In progress"|"Past"|"All";
type Display="grid"|"list"|"calendar";
const day=(s:string)=>new Date(s).toLocaleDateString("en-IN",{day:"numeric",month:"short",year:"numeric",timeZone:"Asia/Kolkata"});
export default function EmployeeEvents({user,data,events,now,onOpen}:{user:Person;data:PortalData;events:PortalEvent[];now:number;onOpen:(event:PortalEvent)=>void}){
 const [visibleLimit,setVisibleLimit]=useState(12);
 const [tab,setTab]=useState<Tab>("Upcoming"),[display,setDisplay]=useState<Display>("grid"),[query,setQuery]=useState(""),[category,setCategory]=useState("All"),[availableOnly,setAvailableOnly]=useState(false),[showFilters,setShowFilters]=useState(false);
 const published=events.filter(e=>e.status==="published"&&eventAccess(user,e,data));
 const own=new Map(data.registrations.filter(r=>r.userId===user.id&&(r.status==="going"||r.status==="waitlisted")).map(r=>[r.eventId,r.status]));
 const upcoming=published.filter(e=>Date.parse(e.startsAt)>now).sort((a,b)=>Date.parse(a.startsAt)-Date.parse(b.startsAt));
 const registered=upcoming.filter(e=>own.get(e.id)==="going"),waiting=upcoming.filter(e=>own.get(e.id)==="waitlisted"),inProgress=published.filter(e=>Date.parse(e.startsAt)<=now&&Date.parse(e.endsAt)>now),past=published.filter(e=>Date.parse(e.endsAt)<=now).sort((a,b)=>Date.parse(b.startsAt)-Date.parse(a.startsAt));
 const groups:Record<Tab,PortalEvent[]>={"Upcoming":upcoming,"My registrations":registered,"Waitlisted":waiting,"In progress":inProgress,"Past":past,"All":[...upcoming,...inProgress,...past]};
 const visible=groups[tab].filter(e=>(!query.trim()||[e.title,e.summary,e.location,e.category].join(" ").toLowerCase().includes(query.trim().toLowerCase()))&&(category==="All"||e.category===category)&&(!availableOnly||registrationState(e,data,now)==="open"));
 const reminders=upcoming.filter(e=>own.get(e.id)==="going"&&Date.parse(e.startsAt)-now<=7*86400000);
 const label=(e:PortalEvent)=>own.get(e.id)==="going"?"Registered":own.get(e.id)==="waitlisted"?"Waitlist #"+waitlistPosition(e.id,user.id,data):undefined;
 const openId=(id:string)=>{const e=published.find(e=>e.id===id);if(e)onOpen(e);};
 return <div className="employee-events-workspace">
 <header className="ard-heading"><div><small>YOUR COMPANY · VOLUNTEERING</small><h1>Explore events</h1><p>Find opportunities, track your registrations and plan your next volunteering activity.</p></div></header>
 <div className="emw">
 <main className="emw-main" aria-label="Event catalogue">
 <section className="emw-kpis cc-kpi-grid">{[{label:"Upcoming opportunities",value:upcoming.length,icon:CalendarDays},{label:"My registrations",value:registered.length,icon:TicketCheck},{label:"My waitlist",value:waiting.length,icon:Clock3},{label:"Past events",value:past.length,icon:CheckCircle2}].map(k=><div className="cc-kpi" key={k.label}><k.icon size={23}/><strong>{k.value}</strong><span>{k.label}</span></div>)}</section>
 <section className="evd-card emw-toolbar"><div className="emw-tabs" role="group" aria-label="Event status">{(Object.keys(groups) as Tab[]).map(t=><button type="button" key={t} aria-pressed={tab===t} className={tab===t?"selected":""} onClick={()=>{setVisibleLimit(12);setTab(t);}}>{t} ({groups[t].length})</button>)}</div>
 <div className="emw-controls"><div className="emw-view-switch" role="group" aria-label="Event view">{[{v:"grid",icon:LayoutGrid},{v:"list",icon:List},{v:"calendar",icon:CalendarDays}].map(({v,icon:Icon})=><button type="button" key={v} aria-label={v+" view"} aria-pressed={display===v} className={display===v?"selected":""} onClick={()=>setDisplay(v as Display)}><Icon size={17}/></button>)}</div><label className="evd-search"><Search size={16}/><input type="search" aria-label="Search events" placeholder="Search events…" value={query} onChange={e=>{setVisibleLimit(12);setQuery(e.target.value);}}/></label><button className="evd-small-button" type="button" aria-expanded={showFilters} onClick={()=>setShowFilters(v=>!v)}><Filter size={15}/> Filters</button></div>
 {showFilters&&<div className="emw-filters"><label>Category <select value={category} onChange={e=>{setVisibleLimit(12);setCategory(e.target.value);}}><option>All</option>{Array.from(new Set(published.map(e=>e.category))).sort().map(c=><option key={c}>{c}</option>)}</select></label><label><input type="checkbox" checked={availableOnly} onChange={e=>{setVisibleLimit(12);setAvailableOnly(e.target.checked);}}/> Spots available</label><button className="evd-small-button" onClick={()=>{setQuery("");setCategory("All");setAvailableOnly(false);setTab("Upcoming");setVisibleLimit(12);}}>Reset</button></div>}</section>
 <small className="emw-results">{visible.length} matching events</small>
 {display==="grid"?<div className="ed-tile-grid emw-grid">{visible.slice(0,visibleLimit).map(e=><EventTile key={e.id} event={e} data={data} now={now} onOpen={onOpen} personalStatus={label(e)}/>)}</div>:display==="list"?<div className="evd-card emw-list">{visible.slice(0,visibleLimit).map(e=><button className="evd-event-row" type="button" key={e.id} onClick={()=>onOpen(e)}><div className="evd-thumb"><EventCover event={e}/></div><span className="evd-event-copy"><strong>{e.title}</strong><small>{day(e.startsAt)} · {e.location||e.format}</small></span><span className="evd-pill">{label(e)|| (Date.parse(e.endsAt)<=now?"Completed":"View details")}</span><ArrowRight size={15}/></button>)}</div>:<MiniCalendar events={visible} now={now} onEvent={openId} eventLabel="Event"/>}
 {display!=="calendar"&&visible.length>visibleLimit&&<button type="button" className="evd-small-button" onClick={()=>setVisibleLimit(v=>v+12)}>Show more events · {visible.length-visibleLimit} remaining</button>}
 {!visible.length&&<div className="evd-card"><h3>No matching events</h3><p>Try a different status or filter.</p></div>}
 </main>
 <aside className="emw-side">{display!=="calendar"&&<MiniCalendar events={registered} now={now} onEvent={openId} eventLabel="My registered event"/>}
 <section className="evd-card"><div className="evd-section-head"><h3><TicketCheck size={18}/> My next events</h3><button onClick={()=>{setTab("My registrations");setQuery("");setCategory("All");setAvailableOnly(false);setVisibleLimit(12);}}>View all</button></div>{registered.slice(0,3).map(e=><button className="evd-event-row" type="button" key={e.id} onClick={()=>onOpen(e)}><div className="evd-thumb"><EventCover event={e}/></div><span className="evd-event-copy"><strong>{e.title}</strong><small>{day(e.startsAt)}</small><small><MapPin size={12}/>{e.location||e.format}</small></span><span className="evd-pill">Registered</span></button>)}{!registered.length&&<p>No upcoming registrations. Explore available events.</p>}</section>
 <section className="evd-card emw-attention"><h3><Bell size={18}/> My reminders</h3>{reminders.map(e=><button className="evd-event-row" type="button" key={e.id} onClick={()=>onOpen(e)}><CalendarDays size={17}/><span className="evd-event-copy"><strong>{e.title}</strong><small>{day(e.startsAt)} · Coming up this week</small></span><ArrowRight size={15}/></button>)}{waiting.map(e=><button className="evd-event-row" type="button" key={e.id} onClick={()=>onOpen(e)}><Clock3 size={17}/><span className="evd-event-copy"><strong>{e.title}</strong><small>{label(e)}</small></span><ArrowRight size={15}/></button>)}{!reminders.length&&!waiting.length&&<p>No upcoming reminders or waitlisted events.</p>}</section>
 </aside></div></div>;
}
