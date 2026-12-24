import test from "node:test";
import assert from "node:assert/strict";
import {validDisplayName,validPhone,validLocationName} from "../src/lib/people/location-validation";
import {hasNullByte,sameOrigin} from "../src/server/http";
import {scheduleIssue,csvCell,validateEvent,initialData,MAX_DESCRIPTION} from "../src/lib/portal-model";

test("names accept every script but not markup, line breaks or hidden direction marks",()=>{
 for(const name of ["Priya Shah","O'Neil-Smith","પ્રિયા શાહ","क्\u200dष","李雷"])assert.ok(validDisplayName(name),name);
 for(const name of ["<b>x</b>","A\nB","Bad\u202EName","x","--","a".repeat(101),null])assert.ok(!validDisplayName(name),String(name));
 assert.ok(validLocationName("क्\u200dष"));
});
test("phone numbers need a plausible number of digits",()=>{
 for(const phone of ["+91 98765 43210","(079) 2658-1234"])assert.ok(validPhone(phone),phone);
 for(const phone of ["-------","12345","1234567890123456"])assert.ok(!validPhone(phone),phone);
});
test("null bytes are found at any depth",()=>{
 assert.ok(hasNullByte({a:[{b:"x\u0000"}]}));
 assert.ok(!hasNullByte({a:["typed \\u0000 literally",1,null]}));
});
test("cross-site posts are refused even without an Origin header",()=>{
 const req=(headers:Record<string,string>)=>({headers:new Headers(headers)}) as unknown as Parameters<typeof sameOrigin>[0];
 assert.equal(sameOrigin(req({host:"a.example","sec-fetch-site":"cross-site"})),false);
 assert.equal(sameOrigin(req({host:"a.example"})),true);
 assert.equal(sameOrigin(req({host:"a.example",origin:"https://b.example"})),false);
});
test("mistyped years are caught",()=>{
 const now=Date.UTC(2026,0,1);
 assert.equal(scheduleIssue("2026-02-01T09:00:00Z","2026-02-01T12:00:00Z",now),null);
 assert.ok(scheduleIssue("2062-02-01T09:00:00Z","2062-02-01T12:00:00Z",now));
 assert.ok(scheduleIssue("2026-02-01T09:00:00Z","2028-02-01T12:00:00Z",now));
});
test("spreadsheet formulas are neutralized, including after leading spaces",()=>{
 for(const v of ["=1+1"," =1+1","\t@x","-2"])assert.ok(csvCell(v).startsWith("\"'"),v);
 assert.equal(csvCell('a"b'),'"a""b"');
});
test("overlong descriptions are refused",()=>{
 assert.match(validateEvent({...initialData.events[0],description:"x".repeat(MAX_DESCRIPTION+1)},initialData)||"",/description/);
});
