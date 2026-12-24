"use client";
import {useState} from "react";
import {CalendarPlus,Copy,Check,ExternalLink,Download} from "lucide-react";
import type {PortalEvent} from "@/lib/portal-model";
function utc(input:string){return new Date(input).toISOString().replace(/[-:]/g,"").replace(/\.\d{3}/,"");}
function escapeIcs(value:string){return value.replace(/\\/g,"\\\\").replace(/\r?\n/g,"\\n").replace(/[,;]/g,m=>"\\"+m);}
export function EventQuickActions({event}:{event:PortalEvent}){
 const [copied,setCopied]=useState(false),[copyError,setCopyError]=useState(false);
 function shareUrl(){return new URL("/events?event="+encodeURIComponent(event.id),window.location.origin).toString();}
 async function copy(){
  try{await navigator.clipboard.writeText(shareUrl());setCopied(true);setCopyError(false);}catch{setCopied(false);setCopyError(true);}
 }
 function downloadCalendar(){
  const body=["BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//Elixir Foundation//Events Portal//EN","BEGIN:VEVENT",
   "UID:"+event.id+"@events.elixirfoundation","DTSTAMP:"+utc(new Date().toISOString()),"DTSTART:"+utc(event.startsAt),"DTEND:"+utc(event.endsAt),
   "SUMMARY:"+escapeIcs(event.title),"DESCRIPTION:"+escapeIcs(event.description||event.summary),
   "LOCATION:"+escapeIcs(event.format==="online"?"Online event":event.location),"URL:"+shareUrl(),"END:VEVENT","END:VCALENDAR"].join("\r\n");
  const url=URL.createObjectURL(new Blob([body],{type:"text/calendar;charset=utf-8"}));
  const a=document.createElement("a");a.href=url;a.download="elixir-event-"+event.id.replace(/[^a-z0-9_-]/gi,"")+".ics";document.body.appendChild(a);a.click();a.remove();
  // Revoking synchronously cancels the download in Firefox and some Safari builds.
  window.setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
 const google=new URL("https://calendar.google.com/calendar/render");
 google.searchParams.set("action","TEMPLATE");
 google.searchParams.set("text",event.title);
 google.searchParams.set("dates",utc(event.startsAt)+"/"+utc(event.endsAt));
 // Very long addresses are rejected by Google, so send only the start of the description.
 google.searchParams.set("details",event.description.length>1000?event.description.slice(0,1000)+"…":event.description);
 google.searchParams.set("location",event.format==="online"?"Online":event.location);
 return <div className="event-quick-actions" role="group" aria-label="Event quick actions">
  <button type="button" onClick={()=>void copy()}>{copied?<Check size={15}/>:<Copy size={15}/>} <span aria-live="polite">{copied?"Link copied":copyError?"Copy failed — use address bar":"Copy event link"}</span></button>
  <button type="button" onClick={downloadCalendar}><Download size={15}/> Download calendar (.ics)</button>
  <a href={google.toString()} target="_blank" rel="noopener noreferrer"><CalendarPlus size={15}/> Google Calendar <ExternalLink size={12}/></a>
 </div>;
}
