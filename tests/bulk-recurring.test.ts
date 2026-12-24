import test from "node:test";
import assert from "node:assert/strict";
import {parseEmployeeTsv,validateBulkEmployees} from "../src/lib/people/bulk-employees";
import {makeRecurringDrafts} from "../src/lib/events/recurring-events";
import {createDemoData} from "../src/lib/demo/demo-data";
test("bulk validates rows, duplicates, limit and pasted spreadsheet header",()=>{
 assert.equal(parseEmployeeTsv("Name\tEmail\tDepartment\nAlex\tA@company.example\tIT").rows[0].email,"a@company.example");
 assert.ok(parseEmployeeTsv("Alex\ta@company.example\nOther\tA@company.example").error);
 assert.ok(validateBulkEmployees(Array.from({length:26},()=>({name:"Alex",email:"a@company.example"}))).error);
});
test("series creates new drafts with preserved duration and no registrations or media",()=>{
 const now=Date.UTC(2026,0,1),source={...createDemoData(now).events[0],bannerDataUrl:"test"},start=new Date(now+7*86400000).toISOString();let i=0;
 const drafts=makeRecurringDrafts(source,{count:3,intervalDays:7,firstStart:start,createdBy:"manager",contactEmail:"a@company.example",id:()=>String(++i)},now);
 assert.equal(drafts.length,3);assert.equal(new Set(drafts.map(d=>d.id)).size,3);assert(drafts.every(d=>d.status==="draft"&&!d.bannerDataUrl&&d.createdBy==="manager"));assert.equal(Date.parse(drafts[1].startsAt)-Date.parse(drafts[0].startsAt),7*86400000);
 assert.throws(()=>makeRecurringDrafts(source,{count:13,intervalDays:7,firstStart:start,createdBy:"manager",contactEmail:"a@company.example",id:()=>String(++i)},now));
});
