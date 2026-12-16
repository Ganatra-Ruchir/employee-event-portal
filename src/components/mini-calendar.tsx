"use client";
import {useState} from "react";
import {CalendarDays,ChevronLeft,ChevronRight} from "lucide-react";
import type {PortalEvent} from "@/lib/portal-model";
const date=(s:string)=>new Date(s).toLocaleDateString("en-IN",{day:"numeric",month:"short",year:"numeric",timeZone:"Asia/Kolkata"});
const dayKey=(d:number|string)=>new Date(d).toLocaleDateString("en-CA",{timeZone:"Asia/Kolkata"});
export function MiniCalendar({events,now,onEvent,eventLabel="Registered event"}:{events:PortalEvent[];now:number;onEvent:(id:string)=>void;eventLabel?:string}){
 const today=new Date(now+19800000),[offset,setOffset]=useState(0),[selected,setSelected]=useState("");
 const month=new Date(Date.UTC(today.getUTCFullYear(),today.getUTCMonth()+offset,1,6)),days=new Date(Date.UTC(month.getUTCFullYear(),month.getUTCMonth()+1,0)).getUTCDate(),leading=(month.getUTCDay()+6)%7;
 const active=events.filter(e=>dayKey(e.startsAt)===selected);
 return <section className="evd-card evd-calendar"><h3><CalendarDays size={17}/> Mini calendar</h3><div className="evd-calendar-head"><button aria-label="Previous month" onClick={()=>{setOffset(v=>v-1);setSelected("");}}><ChevronLeft size={17}/></button><strong>{month.toLocaleDateString("en-IN",{month:"long",year:"numeric",timeZone:"Asia/Kolkata"})}</strong><button aria-label="Next month" onClick={()=>{setOffset(v=>v+1);setSelected("");}}><ChevronRight size={17}/></button></div><div className="evd-days">{["M","T","W","T","F","S","S"].map((d,i)=><small key={i}>{d}</small>)}{Array.from({length:leading},(_,i)=><span key={"blank"+i}/>)}{Array.from({length:days},(_,i)=>{const d=i+1,k=dayKey(new Date(Date.UTC(month.getUTCFullYear(),month.getUTCMonth(),d,6)).getTime()),registered=events.some(e=>dayKey(e.startsAt)===k);return <button key={k} type="button" className={(k===dayKey(now)?"today ":"")+(registered?"has-event ":"")+(selected===k?"selected":"")} aria-pressed={selected===k} aria-label={date(new Date(Date.UTC(month.getUTCFullYear(),month.getUTCMonth(),d,6)).toISOString())+(registered?", "+eventLabel.toLowerCase():"")} onClick={()=>setSelected(k)}>{d}</button>})}</div><small>● {eventLabel} · outlined today</small>{selected&&<div className="evd-calendar-selection">{active.length?active.map(e=><button key={e.id} onClick={()=>onEvent(e.id)}>{e.title}</button>):<small>No events on this date.</small>}</div>}</section>;
}
