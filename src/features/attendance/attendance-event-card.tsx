"use client";
import {CalendarDays,MapPin,Users,ArrowRight} from "lucide-react";
import type {PortalEvent} from "@/lib/portal-model";
import {EventCover} from "@/features/events/event-discovery";
export default function AttendanceEventCard({event,now,registered,present,submitted,onOpen}:{event:PortalEvent;now:number;registered:number;present:number;submitted:boolean;onOpen:()=>void}){
 const upcoming=Date.parse(event.startsAt)>now;
 const status=upcoming?"Upcoming":submitted?"Attendance submitted":"Attendance pending";
 return <button type="button" className="att-visual-card" data-category={event.category} onClick={onOpen} aria-label={"Open attendance: "+event.title}>
  <div className="att-visual-cover"><EventCover event={event}/><span className={"att-visual-status "+(submitted?"done":upcoming?"upcoming":"pending")}>{status}</span></div>
  <div className="att-visual-body"><span className="att-visual-category">{event.category}</span><h3>{event.title}</h3><div className="att-visual-meta"><CalendarDays size={15}/>{new Date(event.startsAt).toLocaleDateString("en-IN",{day:"numeric",month:"short",year:"numeric",timeZone:"Asia/Kolkata"})}</div><div className="att-visual-meta"><MapPin size={15}/>{event.format==="online"?"Online":event.location||"Venue pending"}</div>
  <div className="att-visual-footer"><span><Users size={15}/>{registered} registered{!upcoming&&submitted?" · "+present+" present":""}</span><span className="att-visual-action">{upcoming?"View roster":submitted?"Review attendance":"Mark attendance"}<ArrowRight size={14}/></span></div></div>
 </button>;
}
