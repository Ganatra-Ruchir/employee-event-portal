import test from "node:test";
import assert from "node:assert/strict";
import {toInput} from "../src/lib/portal-model";
import type {PortalData} from "../src/lib/portal-model";
import {employeeImpact} from "../src/lib/insights/employee-impact";
import {monthBounds} from "../src/lib/insights/v3-dashboard";
process.env.TZ="Asia/Kolkata";
test("typing a year digit by digit never shifts the time",()=>{
 let value="0002-01-05T09:00";
 for(const year of ["0002","0020","0202","2027"]){value=year+value.slice(4);value=toInput(new Date(value).toISOString());assert.equal(value,year+"-01-05T09:00");}
 assert.equal(toInput(""),"");assert.equal(toInput("not a date"),"");
});
test("month buckets start at midnight in India and meet without gaps",()=>{
 const now=Date.parse("2026-03-31T14:00:00+05:30"),months=Array.from({length:6},(_,i)=>monthBounds(now,i-5));
 assert.equal(months[5][0],Date.parse("2026-03-01T00:00:00+05:30"));
 for(let i=1;i<6;i++)assert.equal(months[i][0],months[i-1][1]);
 assert.equal(months[0][0],Date.parse("2025-10-01T00:00:00+05:30"));
});
test("verified events from a previous state still count, but not another company's or future ones",()=>{
 const now=Date.parse("2026-11-17T10:00:00Z"),other={id:"other",companyId:"else",status:"published",startsAt:"2026-11-01T04:00:00Z",endsAt:"2026-11-01T06:00:00Z"};
 const data={companies:[],users:[],events:[other],registrations:[],invitations:[]} as unknown as PortalData;
 const r=employeeImpact(data,"u","org",[{id:"old",starts_at:"2026-11-02T04:00:00Z",primary_sdg:"13",volunteer_minutes:120},{id:"other",starts_at:other.startsAt,volunteer_minutes:60},{id:"later",starts_at:"2026-12-02T04:00:00Z",volunteer_minutes:60}],now);
 assert.equal(r.attended,1);assert.equal(r.goals[12].count,1);assert.equal(r.monthly[5].hours,2);
});
