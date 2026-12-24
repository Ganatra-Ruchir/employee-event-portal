import test from "node:test";
import assert from "node:assert/strict";
import {fetchPortalSnapshot,invalidatePortalSnapshot} from "../src/lib/client/portal-client-cache";
test("portal GETs share one in-flight request but never cache completed authenticated snapshots",async()=>{
 const original=globalThis.fetch;let calls=0;
 globalThis.fetch=async()=>{calls++;return new Response(JSON.stringify({enabled:true,currentId:null}),{status:200});};
 try{invalidatePortalSnapshot();const a=fetchPortalSnapshot(),b=fetchPortalSnapshot();assert.equal(a,b);await Promise.all([a,b]);assert.equal(calls,1);await fetchPortalSnapshot();assert.equal(calls,2);}
 finally{invalidatePortalSnapshot();globalThis.fetch=original;}
});
test("invalidate does not allow an older request to clear a newer pending request",async()=>{
 const original=globalThis.fetch;const resolvers:((r:Response)=>void)[]=[];
 globalThis.fetch=()=>new Promise(resolve=>resolvers.push(resolve));
 try{invalidatePortalSnapshot();const old=fetchPortalSnapshot();invalidatePortalSnapshot();const next=fetchPortalSnapshot();assert.notEqual(old,next);resolvers[0](new Response("{}"));await old;assert.equal(fetchPortalSnapshot(),next);resolvers[1](new Response("{}"));await next;}
 finally{invalidatePortalSnapshot();globalThis.fetch=original;}
});
