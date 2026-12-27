import type {PortalData} from "@/lib/portal-model";

export type DashboardMember={user_id:string;level:string;state_id:string|null;branch_id:string|null;organization_id:string;status?:string|null};
export type DashboardState={id:string;name:string};
export type DashboardBranch={id:string;state_id:string};
/** The calendar month in India time, `offset` months from now (-1 is last month). */
export function monthBounds(now:number,offset=0):[number,number]{
 const d=new Date(now+19800000);
 return [Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+offset,1)-19800000,Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+offset+1,1)-19800000];
}
export function peopleMetrics(members:DashboardMember[],data:PortalData,now:number){
 const employees=members.filter(m=>m.level==="employee");
 const statuses=new Map(data.users.map(p=>[p.id,p.status]));
 const activeIds=new Set(employees.filter(m=>(m.status||statuses.get(m.user_id)||"active")==="active").map(m=>m.user_id));
 const [start,end]=monthBounds(now);
 const monthEvents=data.events.filter(e=>e.status==="published"&&Date.parse(e.startsAt)>=start&&Date.parse(e.startsAt)<end);
 const eventIds=new Set(monthEvents.map(e=>e.id));
 const registeredIds=new Set(data.registrations.filter(r=>r.status==="going"&&activeIds.has(r.userId)&&eventIds.has(r.eventId)).map(r=>r.userId));
 const active=activeIds.size;
 return {total:employees.length,active,suspended:employees.length-active,registeredThisMonth:registeredIds.size,notRegisteredThisMonth:active-registeredIds.size,
  eventCount:monthEvents.filter(e=>data.registrations.some(r=>r.status==="going"&&activeIds.has(r.userId)&&r.eventId===e.id)).length};
}
export function stateMetrics(states:DashboardState[],branches:DashboardBranch[],members:DashboardMember[],data:PortalData,now:number){
 return states.map(state=>({
  id:state.id,name:state.name,branches:branches.filter(b=>b.state_id===state.id).length,
  administrators:members.filter(m=>m.level==="state_admin"&&m.state_id===state.id).length,
  ...peopleMetrics(members.filter(m=>m.state_id===state.id),data,now)
 }));
}

/** Published events owned by the selected company and country in the current month.
 * Country-scoped totals must not accidentally include a company's other countries.
 * Legacy events without a country assignment are excluded rather than guessed.
 */
export function countryMonthEventCount(data:PortalData,companyId:string,countryCode:string,now:number):number{
 if(!companyId||!countryCode)return 0;
 const [start,end]=monthBounds(now);
 return data.events.filter(e=>
  e.companyId===companyId&&e.countryCode===countryCode&&e.status==="published"&&
  Number.isFinite(Date.parse(e.startsAt))&&Date.parse(e.startsAt)>=start&&Date.parse(e.startsAt)<end
 ).length;
}
