import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createDemoData} from "../src/lib/demo-data";
import {employeeImpact,eventGoal} from "../src/lib/employee-impact";
import {previewWorkspace} from "../src/lib/v3-preview";
const now=Date.parse("2026-11-17T10:00:00Z");
test("employee charts use verified records, not RSVP counts",()=>{
 const d=createDemoData(now),u=d.users.find(p=>p.email==="employee@elixir.example")!,verified=previewWorkspace(u,d).contributions||[];
 const result=employeeImpact(d,u.id,u.companyId,verified,now);
 assert.equal(result.attended,verified.length);
 assert.equal(result.goals.reduce((s,g)=>s+g.count,0)+result.unassigned,result.attended);
 assert.equal(result.goals.length,17);
 assert.equal(result.monthly.length,6);
 assert.ok(result.monthly.some(m=>m.hours>0));
 assert.ok(result.goals.filter(g=>g.count>0).length>2);
 assert.equal(employeeImpact(d,u.id,u.companyId,[...verified,...verified],now).attended,result.attended);
 assert.equal(employeeImpact(d,u.id,u.companyId,[],now).goals.reduce((s,g)=>s+g.count,0),0);
});
test("explicit SDG overrides demo fallback and ordinary events stay unassigned",()=>{
 const e=createDemoData(now).events[0];
 assert.equal(eventGoal({...e,primarySdg:4}),4);
 assert.equal(eventGoal({...e,primarySdg:0}),null);
 assert.equal(eventGoal({...e,id:"user-created",primarySdg:undefined}),null);
});
test("employee dashboard follows KPI then analytics then details order",()=>{
 const c=readFileSync(new URL("../src/components/employee-dashboard.tsx",import.meta.url),"utf8");
 const desktop=c.slice(c.indexOf('<div className="evd-dashboard ig-desktop-only">'));
 const k=desktop.indexOf("Your impact at a glance"),charts=desktop.indexOf("<ImpactCharts"),events=desktop.indexOf("Upcoming registrations ("),history=desktop.indexOf("Verified contributions");
 assert.ok(k>=0&&k<charts&&charts<history&&events>=0);
 assert.match(c,/<MiniCalendar/);
 assert.doesNotMatch(c,/className="evd-sidebar"/);
});

test("compact mobile home and dedicated impact analytics retain verified metrics",()=>{
 const c=readFileSync(new URL("../src/components/employee-dashboard.tsx",import.meta.url),"utf8");
 const home=c.slice(c.indexOf('<div className="evs-mobile-home"'),c.indexOf('<div className="evd-dashboard ig-desktop-only">'));
 const impact=c.slice(c.indexOf('if(impactOnly)return'),c.indexOf('<div className="evd-dashboard ig-desktop-only">'));
 assert.ok(home.indexOf("ig-home-metrics")<home.indexOf("My volunteering goal"));
 assert.match(home,/available\?impact.attended/);
 assert.match(impact,/<ImpactCharts/);
 assert.match(impact,/Verified contributions/);
});
