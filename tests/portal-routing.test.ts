import test from "node:test";
import assert from "node:assert/strict";
import {resolvePortalLocation,needsPortalLogin,eventPath,portalPath} from "../src/lib/access/portal-routing";
import {navigationForLevel} from "../src/lib/access/v3-navigation";
const employee=navigationForLevel("employee"),allowed=[...employee.daily,...employee.settings];
test("authorized links survive login, unknown or forbidden routes resolve to a canonical page",()=>{
 assert.equal(needsPortalLogin("/events","?event=abc"),true);
 assert.equal(needsPortalLogin("/",""),false);
 assert.deepEqual(resolvePortalLocation("/events","?event=abc",allowed,id=>id==="abc"),{view:"event",path:"/events?event=abc",eventId:"abc"});
 assert.deepEqual(resolvePortalLocation("/events","?event=forbidden",allowed,()=>false),{view:"events",path:"/events",eventId:null});
 for(const pathname of ["/attendance","/accounts","/companies","/registrations","/hierarchy","/unknown"]){
  assert.equal(resolvePortalLocation(pathname,"",allowed,()=>false).path,"/overview");
 }
 assert.equal(resolvePortalLocation("/profile","?utm_source=chatgpt",allowed,()=>false).view,"profile");
 assert.equal(portalPath("users"),"/accounts");
 assert.equal(eventPath("a/b?c"),"/events?event=a%2Fb%3Fc");
});

test("calendar deep link is available to employees",()=>{assert.equal(portalPath("calendar"),"/calendar");assert.equal(resolvePortalLocation("/calendar","",allowed,()=>false).view,"calendar");assert.equal(resolvePortalLocation("/calendar","",["home"],()=>false).view,"home");});
