import test from "node:test";
import assert from "node:assert/strict";
import {createDemoData} from "../src/lib/demo-data";
import {previewActor,previewWorkspace} from "../src/lib/v3-preview";
import {employeeImpact} from "../src/lib/employee-impact";
import {peopleMetrics} from "../src/lib/v3-dashboard";
import {attendanceRoster} from "../src/lib/event-attendance";
const d=createDemoData(Date.parse("2026-11-17T10:00:00Z"));
test("three complete demo companies and valid relationships",()=>{
 assert.equal(d.companies.length,3);assert.equal(d.users.length,220);assert.equal(d.events.length,171);assert.equal(d.v3!.branches.length,18);assert.equal(d.v3!.states.length,9);
 assert.equal(d.v3!.members.filter(m=>m.level==="employee").length,198);
 assert.equal(d.users.filter(u=>!u.verified).length,9);assert.equal(d.users.filter(u=>u.status==="suspended").length,18);
 assert.equal(d.registrations.length,2787);assert.equal(d.v3!.attendanceMarks!.length,1647);assert.equal(d.v3!.walkIns!.length,72);assert.ok(d.v3!.contributions.length>1300);
 assert.equal(new Set(d.users.map(u=>u.id)).size,d.users.length);
 assert.equal(new Set(d.registrations.map(r=>r.eventId+":"+r.userId)).size,d.registrations.length);
 for(const r of d.registrations){const e=d.events.find(e=>e.id===r.eventId)!;const u=d.users.find(u=>u.id===r.userId)!;assert.equal(e.companyId,u.companyId);}
 for(const e of d.events){assert.ok(d.registrations.filter(r=>r.eventId===e.id&&r.status==="going").length<=e.capacity);assert.ok(d.v3!.states.some(s=>s.id===e.stateId&&s.organization_id===e.companyId&&s.country_code===e.countryCode));}
});
test("all company demo roles have usable impact and attendance fixtures",()=>{
 for(const org of d.companies){
  const employee=d.users.find(u=>u.email==="employee@"+org.id+".example")!,admin=d.users.find(u=>u.email==="country@"+org.id+".example")!,state=d.users.find(u=>u.email==="state@"+org.id+".example")!;
  assert.equal(previewActor(admin,d).level,"country_admin");assert.equal(previewActor(state,d).level,"state_admin");assert.equal(previewActor(employee,d).level,"employee");
  assert.ok((previewWorkspace(employee,d).contributions?.length||0)>=12);
  const roster=attendanceRoster(admin,d,org.id+"-event-1");assert.equal(roster.rows.length,24);assert.equal(roster.extras.length,2);assert.ok(roster.rows.some(r=>r.status==="present"));assert.ok(roster.rows.some(r=>r.status==="absent"));
  assert.ok(attendanceRoster(state,d,org.id+"-event-1").rows.length<roster.rows.length);
  for(const n of [13,14]){const pending=attendanceRoster(admin,d,org.id+"-event-"+n);assert.ok(pending.rows.length>0);assert.ok(pending.rows.every(row=>row.status==="unmarked"));assert.equal(pending.extras.length,0);}
  assert.ok(attendanceRoster(state,d,org.id+"-event-13").rows.some(row=>row.status==="unmarked"));
 }
});

test("every state and branch has demo staff, monthly hours and meaningful event scenarios",()=>{
 const now=Date.parse("2026-11-17T10:00:00Z");
 for(const state of d.v3!.states){
  const members=d.v3!.members.filter(m=>m.state_id===state.id&&m.level==="employee");
  const metrics=peopleMetrics(members,d,now);
  assert.equal(metrics.total,22);assert.equal(metrics.active,20);assert.equal(metrics.suspended,2);
  assert.ok(metrics.registeredThisMonth>0&&metrics.notRegisteredThisMonth>0);
  for(const b of d.v3!.branches.filter(b=>b.state_id===state.id))assert.equal(members.filter(m=>m.branch_id===b.id).length,11);
  const events=d.events.filter(e=>e.stateId===state.id);
  assert.ok(events.some(e=>e.status==="draft"));assert.ok(events.some(e=>e.status==="cancelled"));
  const full=events.find(e=>e.id.endsWith("-full"))!;
  assert.equal(d.registrations.filter(r=>r.eventId===full.id&&r.status==="going").length,full.capacity);
  assert.ok(d.registrations.some(r=>r.eventId===full.id&&r.status==="waitlisted"));
  const admin=d.users.find(u=>d.v3!.members.some(m=>m.user_id===u.id&&m.state_id===state.id&&m.level==="state_admin"))!;
  const pending=events.find(e=>e.id.endsWith("-attendance"))!;
  assert.ok(attendanceRoster(admin,d,pending.id).rows.some(r=>r.status==="unmarked"));
  const sampleUser=d.users.find(u=>u.id===members[0].user_id)!;
  const impact=employeeImpact(d,sampleUser.id,sampleUser.companyId,d.v3!.contributions.filter(r=>r.user_id===sampleUser.id),now);
  assert.ok(impact.monthly.every(m=>m.hours>0));
  assert.ok(impact.outcomes.present>0&&impact.outcomes.absent>0&&impact.outcomes.unmarked>0);
 }
 for(const c of d.v3!.contributions)assert.ok(Date.parse(d.events.find(e=>e.id===c.event_id)!.endsAt)<=now);
});
