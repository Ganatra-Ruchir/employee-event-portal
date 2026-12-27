"use client";
import {useState} from "react";
import {CalendarDays,ChevronLeft,ChevronRight,Plus,Clock,Pencil} from "lucide-react";
import type {PortalData,PortalEvent,Person} from "@/lib/portal-model";
const zone="Asia/Kolkata", weekdays=["Mon","Tue","Wed","Thu","Fri","Sat","Sun"];
const modes=["Month","Week","Day","Agenda"] as const;
type Mode=typeof modes[number];
const dayKey=(v:string|number)=>new Intl.DateTimeFormat("en-CA",{timeZone:zone,year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(v));
const date=(k:string)=>new Date(k+"T12:00:00Z");
const iso=(d:Date)=>d.toISOString().slice(0,10);
const shift=(k:string,n:number)=>{const d=date(k);d.setUTCDate(d.getUTCDate()+n);return iso(d);};
const monthStart=(k:string)=>k.slice(0,7)+"-01";
const monthShift=(k:string,n:number)=>{const d=date(monthStart(k));d.setUTCMonth(d.getUTCMonth()+n);return iso(d);};
const weekStart=(k:string)=>shift(k,-((date(k).getUTCDay()+6)%7));
const dayLabel=(k:string)=>date(k).toLocaleDateString("en-IN",{weekday:"long",day:"numeric",month:"long",timeZone:"UTC"});
const monthLabel=(k:string)=>date(k).toLocaleDateString("en-IN",{month:"long",year:"numeric",timeZone:"UTC"});
const time=(v:string)=>new Date(v).toLocaleTimeString("en-IN",{timeZone:zone,hour:"numeric",minute:"2-digit"});
const tones:Record<string,string>={Volunteering:"blue",Environment:"green",Education:"purple",Health:"rose",Community:"amber",Workshop:"blue",Social:"purple","Town Hall":"rose"};
const tone=(e:PortalEvent)=>tones[e.category]||"blue";
function monthDays(k:string){const start=monthStart(k),first=weekStart(start),next=monthShift(start,1);const out:string[]=[];for(let d=first;d<next||out.length%7!==0;d=shift(d,1))out.push(d);return out;}
type Props={events:PortalEvent[];data:PortalData;user:Person;now:number;onOpen:(id:string)=>void;onCreate?:(day?:string)=>void;onEdit?:(e:PortalEvent)=>void;canManage?:(e:PortalEvent)=>boolean};
export default function EventCalendar({events,data,user,now,onOpen,onCreate,onEdit,canManage}:Props){
 const today=dayKey(now),[active,setActive]=useState(today),[mode,setMode]=useState<Mode>("Month"),[mine,setMine]=useState(false),[company,setCompany]=useState(""),[category,setCategory]=useState("");
 const month=monthStart(active);
 const registered=new Set(data.registrations.filter(r=>r.userId===user.id&&r.status!=="cancelled").map(r=>r.eventId));
 const visible=events.filter(e=>(!mine||registered.has(e.id))&&(!company||e.companyId===company)&&(!category||e.category===category)).sort((a,b)=>Date.parse(a.startsAt)-Date.parse(b.startsAt));
 const onDay=(k:string)=>visible.filter(e=>dayKey(e.startsAt)<=k&&dayKey(Math.max(Date.parse(e.startsAt),Date.parse(e.endsAt)-1))>=k);
 const days=monthDays(month), week=weekStart(active), selected=onDay(active);
 const upcoming=visible.filter(e=>Date.parse(e.endsAt)>now).slice(0,5);
 const categories=Array.from(new Set(events.map(e=>e.category))).sort();
 const move=(n:number)=>setActive(k=>mode==="Week"?shift(k,n*7):mode==="Day"?shift(k,n):monthShift(k,n));
 const miniMove=(n:number)=>setActive(k=>monthShift(k,n));
 const monthEvents=visible.filter(e=>dayKey(e.startsAt)<monthShift(month,1)&&dayKey(Math.max(Date.parse(e.startsAt),Date.parse(e.endsAt)-1))>=month);
 const canAdd=Boolean(onCreate);
 const card=(e:PortalEvent,detail=false)=><div className={"ec-detail-event ec-tone-"+tone(e)} key={e.id}><button className="ec-detail-open" type="button" onClick={()=>onOpen(e.id)}><strong>{e.title}</strong><span><Clock size={13}/>{dayKey(e.startsAt)===active?time(e.startsAt):dayLabel(dayKey(e.startsAt))+" · "+time(e.startsAt)}</span>{detail&&<span>{e.category}{e.location?" · "+e.location:""}{registered.has(e.id)?" · Registered":""}</span>}</button>{onEdit&&canManage?.(e)&&e.status!=="cancelled"&&<button type="button" className="ec-icon" aria-label={"Edit "+e.title} title="Edit event" onClick={()=>onEdit(e)}><Pencil size={15}/></button>}</div>;
 const eventPill=(e:PortalEvent,k:string)=><button type="button" key={e.id} className={"ec-event ec-tone-"+tone(e)+(registered.has(e.id)?" registered":"")} onClick={()=>onOpen(e.id)} title={e.title}>{dayKey(e.startsAt)===k?time(e.startsAt)+" · ":""}{e.title}</button>;
 const heading=mode==="Day"?dayLabel(active):mode==="Week"?dayLabel(week)+" – "+dayLabel(shift(week,6)):monthLabel(month);
 return <div className="ec-page ec-redesign">
  <header className="ec-header"><div><h1><CalendarDays size={26}/> Event calendar</h1><p>Browse events and plan your participation · India time</p></div>{canAdd&&<button type="button" className="ep-button primary ec-add" onClick={()=>onCreate?.(active)}><Plus size={17}/> Add event</button>}</header>
  <div className="ec-top"><div className="ec-controls"><button type="button" className="ec-icon" aria-label="Previous period" onClick={()=>move(-1)}><ChevronLeft size={19}/></button><button type="button" className="ec-today" onClick={()=>setActive(today)}>Today</button><button type="button" className="ec-icon" aria-label="Next period" onClick={()=>move(1)}><ChevronRight size={19}/></button><h2>{heading}</h2></div><div className="ec-modes" aria-label="Calendar view">{modes.map(m=><button type="button" key={m} aria-pressed={mode===m} onClick={()=>setMode(m)}>{m}</button>)}</div><div className="ec-controls ec-filters"><label>Company <select value={company} onChange={e=>setCompany(e.target.value)}><option value="">All companies</option>{data.companies.filter(c=>events.some(e=>e.companyId===c.id)).map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label><label>Category <select value={category} onChange={e=>setCategory(e.target.value)}><option value="">All categories</option>{categories.map(c=><option key={c}>{c}</option>)}</select></label><label className="ec-check"><input type="checkbox" checked={mine} onChange={e=>setMine(e.target.checked)}/> My registrations</label></div></div>
  <div className="ec-workspace">
   <aside className="ec-side"><section className="ec-card ec-mini"><div className="ec-mini-head"><h3>{monthLabel(month)}</h3><div><button type="button" className="ec-icon" aria-label="Previous month" onClick={()=>miniMove(-1)}><ChevronLeft size={16}/></button><button type="button" className="ec-icon" aria-label="Next month" onClick={()=>miniMove(1)}><ChevronRight size={16}/></button></div></div><div className="ec-mini-grid">{weekdays.map(d=><span key={d}>{d.slice(0,2)}</span>)}{days.map(k=><button key={k} type="button" aria-label={dayLabel(k)} aria-pressed={k===active} data-outside={!k.startsWith(month.slice(0,7))} data-today={k===today} onClick={()=>setActive(k)}>{Number(k.slice(-2))}{onDay(k).length>0&&<i/>}</button>)}</div></section>
    <section className="ec-card ec-categories"><h3>Event categories</h3>{categories.length?categories.map(c=><button type="button" key={c} aria-pressed={category===c} onClick={()=>setCategory(v=>v===c?"":c)} className={"ec-category ec-tone-"+(tones[c]||"blue")}><i/>{c}</button>):<p>No scheduled categories.</p>}{category&&<button type="button" className="ec-clear" onClick={()=>setCategory("")}>Clear filter</button>}</section>
   </aside>
   <section className="ec-content ec-card" aria-label={mode+" calendar"}>
    {(mode==="Month"||mode==="Week")?<div className="ec-scroll"><div className={"ec-grid "+(mode==="Week"?"ec-week-grid":"")}>{weekdays.map(d=><div className="ec-weekday" key={d}>{d}</div>)}{(mode==="Month"?days:Array.from({length:7},(_,i)=>shift(week,i))).map(k=>{const items=onDay(k),outside=!k.startsWith(month.slice(0,7));return <div key={k} className={"ec-day"+(mode==="Month"&&outside?" outside":"")+(k===active?" selected":"")+(k===today?" today":"")}><button type="button" className="ec-date" aria-label={dayLabel(k)} aria-pressed={k===active} onClick={()=>setActive(k)}>{Number(k.slice(-2))}</button>{items.slice(0,mode==="Month"?3:12).map(e=>eventPill(e,k))}{items.length>(mode==="Month"?3:12)&&<button type="button" className="ec-more" onClick={()=>{setActive(k);setMode("Day");}}>+{items.length-(mode==="Month"?3:12)} more</button>}</div>;})}</div></div>:mode==="Day"?<div className="ec-list-view"><h3>{dayLabel(active)}</h3>{selected.length?selected.map(e=>card(e,true)):<p>No events scheduled for this day.</p>}</div>:<div className="ec-list-view"><h3>{monthLabel(month)} · {monthEvents.length} events</h3>{monthEvents.length?monthEvents.map(e=>card(e,true)):<p>No events scheduled for this month.</p>}</div>}
   </section>
   <aside className="ec-side"><section className="ec-card ec-day-detail"><div className="ec-section-head"><div><h3>{dayLabel(active)}</h3><p>{selected.length} {selected.length===1?"event":"events"}</p></div>{canAdd&&active>=today&&<button type="button" className="ec-icon" aria-label="Add event on selected date" title="Add event" onClick={()=>onCreate?.(active)}><Plus size={18}/></button>}</div>{selected.length?selected.map(e=>card(e,true)):<div className="ec-empty"><CalendarDays size={36}/><strong>No events scheduled</strong><span>Select another date to explore events.</span></div>}</section>
    <section className="ec-card ec-upcoming"><h3>Upcoming events</h3>{upcoming.length?upcoming.map(e=>card(e)):<p>No upcoming events.</p>}</section>
   </aside>
  </div>
 </div>;
}
