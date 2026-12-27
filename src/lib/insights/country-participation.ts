import type {PortalEvent} from "@/lib/portal-model";

export type CountryRow=Record<string,string|number|null>;
export type CountryParticipationRow={id:string;label:string;events:number;attendees:number;hours:number};
export function countryParticipationMetrics(states:CountryRow[],employees:CountryRow[],events:PortalEvent[],attendance:CountryRow[],now:number){
 const stateIds=new Set(states.map(s=>String(s.id)));
 const staff=new Map(employees.filter(m=>m.level==="employee"&&m.user_id!=null).map(m=>[String(m.user_id),m]));
 const scopedEvents=new Map(events.filter(e=>e.status==="published"&&(!e.stateId||stateIds.has(e.stateId))).map(e=>[e.id,e]));
 const completed=new Map([...scopedEvents].filter(([,e])=>Date.parse(e.endsAt)<=now));
 const rows=new Map<string,CountryParticipationRow>(states.map(s=>[String(s.id),{id:String(s.id),label:String(s.name),events:0,attendees:0,hours:0}]));
 const extra="__countrywide__",unassigned="__unassigned__";
 const row=(id:string,label:string)=>{if(!rows.has(id))rows.set(id,{id,label,events:0,attendees:0,hours:0});return rows.get(id)!;};
 const employeeState=(m:CountryRow)=>m.state_id&&stateIds.has(String(m.state_id))?String(m.state_id):unassigned;
 for(const e of scopedEvents.values())row(e.stateId||extra,e.stateId?String(e.stateId):"Country-wide / unassigned").events++;
 const presentByEmployee=new Map<string,Set<string>>(),attendeesByState=new Map<string,Set<string>>(),minutesByPair=new Map<string,Map<string,number>>();
 for(const a of attendance){
  const userId=String(a.user_id),eventId=String(a.event_id),member=staff.get(userId),event=completed.get(eventId);
  if(!member||!event||a.attendance_status!=="present")continue;
  const sid=employeeState(member);
  row(sid,"State not assigned");
  if(!presentByEmployee.has(userId))presentByEmployee.set(userId,new Set());
  presentByEmployee.get(userId)!.add(eventId);
  if(!attendeesByState.has(sid))attendeesByState.set(sid,new Set());
  attendeesByState.get(sid)!.add(userId);
  if(!minutesByPair.has(userId))minutesByPair.set(userId,new Map());
  const value=Number(a.volunteer_minutes);
  if(Number.isFinite(value)&&value>=0){const pairs=minutesByPair.get(userId)!;pairs.set(eventId,Math.max(pairs.get(eventId)||0,value));}
 }
 for(const [sid,people] of attendeesByState)rows.get(sid)!.attendees=people.size;
 for(const [userId,pairs] of minutesByPair){const member=staff.get(userId)!;rows.get(employeeState(member))!.hours+=[...pairs.values()].reduce((s,v)=>s+v,0)/60;}
 let activeEmployees=0;
 // Only completed published events assigned to the employee's current state or country-wide are eligible.
 // Future events, drafts, cancellations and zero eligible events never make anyone active.
 const statewide=new Map<string,number>();let countrywide=0;
 for(const e of completed.values()){if(e.stateId)statewide.set(e.stateId,(statewide.get(e.stateId)||0)+1);else countrywide++;}
 for(const [userId,member] of staff){const sid=employeeState(member),eligible=countrywide+(statewide.get(sid)||0);
  if(!eligible)continue;
  const attended=[...(presentByEmployee.get(userId)||[])].filter(id=>{const e=completed.get(id)!;return !e.stateId||e.stateId===sid;}).length;
  if(attended*5>=eligible)activeEmployees++;
 }
 return {states:stateIds.size,employees:staff.size,activeEmployees,totalEvents:scopedEvents.size,rows:[...rows.values()]};
}
