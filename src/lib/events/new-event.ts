import {makeId} from "@/lib/portal-model";
import type {PortalEvent} from "@/lib/portal-model";

/** New events default to 09:00–12:00 local time one week from today, never a fixed date that goes stale. */
function defaultEventWindow(){
  const start=new Date();start.setDate(start.getDate()+7);start.setHours(9,0,0,0);
  const end=new Date(start);end.setHours(12);
  return {startsAt:start.toISOString(),endsAt:end.toISOString()};
}
export const initialEvent=(companyId:string,userId:string):PortalEvent=>({
  id:makeId("event"),companyId,title:"",summary:"",description:"",category:"Volunteering",
  format:"in_person",location:"",onlineLink:"",...defaultEventWindow(),capacity:25,deadline:"",
  contactEmail:"",status:"draft",cancellationReason:"",createdBy:userId
});
