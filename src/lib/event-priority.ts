import type {PortalEvent} from "./portal-model";

export type EventPhase="live"|"upcoming"|"completed"|"draft"|"cancelled";
export function eventPhase(event:PortalEvent,now:number):EventPhase{
 if(event.status==="draft")return "draft";
 if(event.status==="cancelled")return "cancelled";
 if(Date.parse(event.endsAt)<=now)return "completed";
 return Date.parse(event.startsAt)<=now?"live":"upcoming";
}
const byStart=(a:PortalEvent,b:PortalEvent)=>Date.parse(a.startsAt)-Date.parse(b.startsAt);
const stable=(a:PortalEvent,b:PortalEvent)=>a.id.localeCompare(b.id);
export function prioritizeEvents(events:PortalEvent[],now:number){
 const ranks:Record<EventPhase,number>={live:0,upcoming:1,completed:2,draft:3,cancelled:4};
 return [...events].sort((a,b)=>{
  const pa=eventPhase(a,now),pb=eventPhase(b,now);
  return ranks[pa]-ranks[pb]||(pa==="completed"||pa==="cancelled"?-byStart(a,b):byStart(a,b))||stable(a,b);
 });
}
export function prioritizeAttendance(events:PortalEvent[],now:number,isSubmitted:(event:PortalEvent)=>boolean){
 const rank=(e:PortalEvent)=>{
  const phase=eventPhase(e,now);
  if(phase==="live")return 0;
  if(phase==="upcoming")return Date.parse(e.startsAt)-now<=7*86400000?1:3;
  if(phase==="completed")return isSubmitted(e)?4:2;
  return 5;
 };
 return [...events].sort((a,b)=>rank(a)-rank(b)||(eventPhase(a,now)==="completed"?Date.parse(b.endsAt)-Date.parse(a.endsAt):byStart(a,b))||stable(a,b));
}
