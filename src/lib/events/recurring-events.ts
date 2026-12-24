import type {PortalEvent} from "@/lib/portal-model";
export function makeRecurringDrafts(source:PortalEvent,input:{count:number;intervalDays:number;firstStart:string;createdBy:string;contactEmail:string;id:()=>string},now=Date.now()){
 const count=input.count,interval=input.intervalDays,start=Date.parse(input.firstStart),duration=Date.parse(source.endsAt)-Date.parse(source.startsAt),deadlineOffset=source.deadline?Date.parse(source.startsAt)-Date.parse(source.deadline):0;
 if(!Number.isInteger(count)||count<2||count>12||![1,7,14,28].includes(interval)||!Number.isFinite(start)||start<=now||!Number.isFinite(duration)||duration<=0||!Number.isFinite(deadlineOffset)||deadlineOffset<0)throw Error("Choose 2–12 future occurrences and a valid interval.");
 return Array.from({length:count},(_,i)=>{
  const ms=start+i*interval*86400000;
  const deadline=source.deadline&&ms-deadlineOffset>now?new Date(ms-deadlineOffset).toISOString():"";
  const event:PortalEvent={id:input.id(),companyId:source.companyId,stateId:source.stateId,countryCode:source.countryCode,title:source.title,summary:source.summary,description:source.description,category:source.category,format:source.format,location:source.location,onlineLink:source.onlineLink,startsAt:new Date(ms).toISOString(),endsAt:new Date(ms+duration).toISOString(),capacity:source.capacity,deadline,contactEmail:input.contactEmail,status:"draft",cancellationReason:"",createdBy:input.createdBy,primarySdg:source.primarySdg,waitlistEnabled:source.waitlistEnabled};
  return event;
 });
}
