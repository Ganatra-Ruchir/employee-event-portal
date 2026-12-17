import test from "node:test";
import assert from "node:assert/strict";
import {createDemoData} from "../src/lib/demo-data";
import {prioritizeAttendance,prioritizeEvents} from "../src/lib/event-priority";
import {initialData} from "../src/lib/portal-model";
import {seedPreview,previewWorkspace} from "../src/lib/v3-preview";
import {attendanceEvents,attendanceRoster,saveEventAttendance,employeeId,type AttendanceRow} from "../src/lib/event-attendance";
const setup=()=>{
 const data=seedPreview(structuredClone(initialData));
 const admin=data.users.find(u=>u.id==="manager")!,employee=data.users.find(u=>u.id==="employee")!;
 const event=data.events.find(e=>e.id==="event-5")!;
 event.startsAt="2020-01-01T09:00:00Z";event.endsAt="2020-01-01T12:00:00Z";
 data.registrations=data.registrations.filter(r=>r.eventId!==event.id);
 data.registrations.push({id:"attendance-test",eventId:event.id,userId:employee.id,status:"going",createdAt:"2019-12-01T00:00:00Z"});
 return {data,admin,employee,event};
};
test("manual attendance is separate from registration, and present records update employee impact",()=>{
 const {data,admin,employee,event}=setup();
 const initial=attendanceRoster(admin,data,event.id);
 assert.equal(initial.rows[0].status,"unmarked");
 const rows:AttendanceRow[]=[{userId:employee.id,status:"present",minutes:"30",contribution:"Event support"}];
 const saved=saveEventAttendance(admin,data,event.id,rows,[{employeeId:"WALK-001",phone:"+919876543210"}]);
 assert.equal(attendanceRoster(admin,saved,event.id).rows[0].status,"present");
 assert.equal(attendanceRoster(admin,saved,event.id).extras.length,1);
 assert.equal(previewWorkspace(employee,saved).contributions?.[0].volunteer_minutes,30);
 assert.equal(saved.registrations.length,data.registrations.length);
 const changed=saveEventAttendance(admin,saved,event.id,[{...rows[0],status:"absent"}],[]);
 assert.equal(attendanceRoster(admin,changed,event.id).rows[0].status,"absent");
 assert.equal(previewWorkspace(employee,changed).contributions?.length,0);
 assert.equal(attendanceRoster(admin,changed,event.id).extras.length,0);
});
test("reject duplicate or registered walk-ins and invalid phone numbers",()=>{
 const {data,admin,employee,event}=setup();
 const rows=attendanceRoster(admin,data,event.id).rows;
 const extra={employeeId:"WALK-001",phone:"9876543210"};
 assert.throws(()=>saveEventAttendance(admin,data,event.id,rows,[extra,extra]),/Duplicate/);
 assert.throws(()=>saveEventAttendance(admin,data,event.id,rows,[{...extra,employeeId:employeeId(employee)}]),/already registered/);
 assert.throws(()=>saveEventAttendance(admin,data,event.id,rows,[{...extra,phone:"12"}]),/phone/);
 assert.throws(()=>attendanceRoster(employee,data,event.id),/administrators/);
});
test("saving future or incomplete roster is blocked",()=>{
 const {data,admin,event}=setup();
 assert.throws(()=>saveEventAttendance(admin,data,event.id,[],[]),/Registration list changed/);
 event.startsAt="2099-01-01T09:00:00Z";
 assert.throws(()=>saveEventAttendance(admin,data,event.id,attendanceRoster(admin,data,event.id).rows,[]),/once the event starts/);
});

test("an existing unregistered employee can be added as a walk-in exactly once",()=>{
 const {data,admin,employee,event}=setup();
 const second={...employee,id:"test-extra-employee",email:"extra@northwind.example",fullName:"Extra Test Employee"};
 data.users.push(second);
 const membership=data.v3!.members.find(m=>m.user_id===employee.id)!;
 data.v3!.members.push({...membership,user_id:second.id});
 const rows=attendanceRoster(admin,data,event.id).rows;
 const extra={employeeId:employeeId(second),phone:"+919876543210"};
 const saved=saveEventAttendance(admin,data,event.id,rows,[extra]);
 const walkin=attendanceRoster(admin,saved,event.id).extras;
 assert.equal(walkin.length,1);
 assert.equal(walkin[0].userId,second.id);
 assert.equal(walkin[0].employeeId,extra.employeeId);
 assert.throws(()=>saveEventAttendance(admin,saved,event.id,rows,[extra,extra]),/Duplicate/);
});

test("operational priority shows live and near-term events before historical or distant items",()=>{
 const {event}=setup(),now=Date.parse("2026-12-17T10:00:00Z");
 const make=(id:string,start:number,end:number,status:"published"|"draft"|"cancelled"="published")=>({...event,id,status,startsAt:new Date(now+start*3600000).toISOString(),endsAt:new Date(now+end*3600000).toISOString()});
 const live=make("live",-1,1),soon=make("soon",5,6),later=make("later",240,241),pending=make("pending",-5,-4),done=make("done",-50,-49),draft=make("draft",1,2,"draft"),cancelled=make("cancelled",2,3,"cancelled");
 const all=[done,later,cancelled,pending,soon,draft,live];
 assert.deepEqual(prioritizeEvents(all,now).map(e=>e.id),["live","soon","later","pending","done","draft","cancelled"]);
 assert.deepEqual(prioritizeAttendance(all.filter(e=>e.status==="published"),now,e=>e.id==="done").map(e=>e.id),["live","soon","pending","later","done"]);
});
test("state attendance list and direct roster access are limited to assigned state",()=>{
 const now=Date.parse("2026-12-17T10:00:00Z"),data=createDemoData(now);
 const state=data.users.find(u=>u.email==="state@elixir.example")!;
 const roster=attendanceEvents(state,data,now);
 assert.ok(roster.length>0);assert.ok(roster.every(e=>e.stateId==="elixir-state-0"&&e.countryCode==="IN"));
 assert.throws(()=>attendanceRoster(state,data,"elixir-event-2"),/not available/);
 assert.throws(()=>attendanceRoster(state,data,"micron-event-1"),/not available/);
});
