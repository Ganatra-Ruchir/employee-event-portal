// End-to-end check of Google connection, invitations, the email worker and Tracking.
// Uses a stand-in for Google and refuses to run against anything but a disposable local database.
import assert from "node:assert/strict";
import http from "node:http";
import {randomUUID,randomBytes,scryptSync} from "node:crypto";
import pg from "pg";
const address=process.env.CI_TEST_DATABASE_URL,target=new URL(address||"http://missing");
if(process.env.CI!=="true"||!["127.0.0.1","localhost"].includes(target.hostname)||target.pathname!=="/portal_test")throw Error("Only a disposable localhost portal_test database is allowed");
const base=process.env.CI_BASE_URL||"http://127.0.0.1:3000",fake=new URL(process.env.CI_FAKE_GOOGLE_URL),only=process.env.EMAIL_TEST_RECIPIENT;
const db=new pg.Client({connectionString:address,ssl:false}),q=async(s,a)=>(await db.query(s,a)).rows;
let identity={};let sendMode="ok",tokenMode="ok",delay=0,refreshToken="refresh-secret",tokenFor="refresh-secret";const mails=[];
const qp=s=>Buffer.from(s.replace(/=\r\n/g,"").replace(/=([0-9A-F]{2})/g,(_,h)=>String.fromCharCode(parseInt(h,16))),"latin1").toString("utf8");
const decode=raw=>{const mime=Buffer.from(raw,"base64url").toString(),parts=mime.split(/--evs-[\w-]+/).map(p=>{const i=p.indexOf("quoted-printable\r\n\r\n");return i<0?"":qp(p.slice(i+20));});
 return {mime,to:/^To: (.*)$/m.exec(mime)[1].trim(),text:parts[1],html:parts[2],token:/token=([\w-]{43})/.exec(parts[1])?.[1]};};
const google=http.createServer((req,res)=>{const chunks=[];req.on("data",c=>chunks.push(c)).on("end",async()=>{
 const body=Buffer.concat(chunks).toString(),json=(s,b)=>{res.writeHead(s,{"Content-Type":"application/json"});res.end(JSON.stringify(b));};
 if(req.url==="/token"){
  const p=new URLSearchParams(body);
  if(p.get("grant_type")==="authorization_code"){if(!p.get("code_verifier"))return json(400,{error:"invalid_grant"});const claims={iss:"https://accounts.google.com",aud:p.get("client_id"),exp:Date.now()/1000+600,email:"Sender@Example.org",email_verified:true,sub:"g-sender",...identity};return json(200,{access_token:"a",refresh_token:refreshToken,scope:p.get("code")==="noscope"?"openid email":"openid email https://www.googleapis.com/auth/gmail.send",id_token:"h."+Buffer.from(JSON.stringify(claims)).toString("base64url")+".s"});}
  return tokenMode==="ok"||p.get("refresh_token")!==tokenFor?json(200,{access_token:"access:"+p.get("refresh_token")}):json(400,{error:"invalid_grant"});
 }
 if(req.url==="/revoke")return json(200,{});
 if(delay)await new Promise(r=>setTimeout(r,delay));
 if(sendMode==="drop"){mails.push(decode(JSON.parse(body).raw));return req.socket.destroy();}
 if(sendMode!=="ok")return json(Number(sendMode),{error:{errors:[{reason:"x"}]}});
 mails.push({...decode(JSON.parse(body).raw),access:req.headers.authorization});json(200,{id:"gmail-"+mails.length});
});}).listen(Number(fake.port),"127.0.0.1");
const cookies={};
async function call(who,path,body,method){const r=await fetch(base+path,{method:method||(body?"POST":"GET"),redirect:"manual",headers:{Origin:base,...(body?{"Content-Type":"application/json"}:{}),...(cookies[who]?{Cookie:"elixir_session="+cookies[who]}:{})},body:body?JSON.stringify(body):undefined});return {status:r.status,headers:r.headers,body:await r.json().catch(()=>null)};}
const until=async(what,test)=>{for(let i=0;i<80;i++){const v=await test();if(v)return v;await new Promise(r=>setTimeout(r,100));}throw Error("Timed out: "+what);};
const pass=s=>console.log("PASS "+s);
const org=randomUUID(),other=randomUUID(),pw="Test-only-"+randomBytes(6).toString("hex");
const hash=()=>{const salt=randomBytes(16).toString("hex");return "scrypt:"+salt+":"+scryptSync(pw,salt,64).toString("hex");};
const ids={},emails={},states={};
async function person(key,role,o,level,country,state,email){const id=ids[key]=randomUUID();emails[key]=email||key+"-"+id.slice(0,6)+"@ci.example";await q("INSERT INTO users(id,full_name,email,password_hash,role,organization_id,verified) VALUES($1,$2,$3,$4,$5,$6,true)",[id,"CI "+key,emails[key],hash(),role,o]);
 let branch=null;if(level==="employee"){branch=randomUUID();await q("INSERT INTO v3_branches VALUES($1,$2,$3,$4,$5)",[branch,o,country,state,"B "+branch.slice(0,5)]);}
 if(level)await q("INSERT INTO v3_memberships VALUES($1,$2,$3,$4,$5,$6)",[id,o,country,state,branch,level]);}
const speaker=(id,extra={})=>({id,name:"Asha Rao",jobTitle:"Lead",company:"Acme",talkTitle:"Practical AI",bio:"Speaker",...extra});
const make=(o,extra={})=>{const s=Date.now()+5*864e5;return {id:randomUUID(),companyId:o,title:"CI <Launch> & talk",summary:"",description:"About",category:"Workshop",format:"in_person",location:"Hall 1",onlineLink:"",startsAt:new Date(s).toISOString(),endsAt:new Date(s+36e5).toISOString(),capacity:20,deadline:"",contactEmail:"organiser@ci.example",status:"published",cancellationReason:"",createdBy:"",...extra};};
const save=(who,event)=>call(who,"/api/portal",{action:"saveEvent",args:{event}});
const inv=async e=>(await q("SELECT * FROM speaker_invitations WHERE event_id=$1 ORDER BY created_at",[e]))[0];
const jobs=e=>q("SELECT * FROM speaker_email_jobs WHERE event_id=$1 ORDER BY created_at",[e]);
const act=(who,id,action)=>call(who,"/api/speaker-tracking",{id,action});
const settled=(e,n=1)=>until("jobs settle",async()=>{const j=await jobs(e);return j.length>=n&&j.every(x=>!["queued","sending"].includes(x.status))&&j;});
const cron=()=>fetch(base+"/api/cron/email-worker",{headers:{Authorization:"Bearer "+process.env.CRON_SECRET}}).then(r=>r.json());
try{
 await db.connect();
 for(const o of [org,other]){await q("INSERT INTO organizations(id,name) VALUES($1,$2)",[o,"CI Org "+o.slice(0,4)]);for(const c of ["IN","NP"]){await q("INSERT INTO v3_countries VALUES($1,$2,$3)",[o,c,c+" land"]);states[o+c]=randomUUID();await q("INSERT INTO v3_states VALUES($1,$2,$3,$4)",[states[o+c],o,c,"State "+c]);}}
 states.second=randomUUID();await q("INSERT INTO v3_states VALUES($1,$2,'IN','Second')",[states.second,org]);
 await person("root","platform_admin",null);await person("country","company_admin",org,"country_admin","IN",null,"sender@example.org");await person("state","employee",org,"state_admin","IN",states[org+"IN"]);await person("state2","employee",org,"state_admin","IN",states.second);
 await person("employee","employee",org,"employee","IN",states[org+"IN"],only);await person("nepal","company_admin",org,"country_admin","NP",null);await person("rival","company_admin",other,"country_admin","IN",null);
 for(const [o,who] of [[org,"country"],[other,"rival"]])await q("UPDATE organizations SET mail_handler_id=$2 WHERE id=$1",[o,ids[who]]);
 for(const who of Object.keys(ids)){const r=await call("",  "/api/portal",{action:"login",args:{email:emails[who],password:pw}});assert.equal(r.status,200,who+" login "+JSON.stringify(r.body)?.slice(0,200));cookies[who]=/elixir_session=([^;]+)/.exec(r.headers.get("set-cookie"))[1];}
 pass("all roles sign in with email and password");

 // Google connection
 for(const who of ["root","nepal","state","employee",""])for(const p of ["connect","status"])assert.equal((await call(who,"/api/auth/google/"+p)).status,403);
 for(const p of ["disconnect","test"])assert.equal((await call("state","/api/auth/google/"+p,{})).status,403);
 async function connect(code="good",tamper=false,who="country"){const r=await call(who,"/api/auth/google/connect"),to=new URL(r.headers.get("location")),jar=/google_mail_oauth=([^;]+)/.exec(r.headers.get("set-cookie"))[1];assert.equal(to.searchParams.get("scope"),"openid email https://www.googleapis.com/auth/gmail.send");
  const back=await fetch(base+"/api/auth/google/callback?code="+code+"&state="+(tamper?"wrong":to.searchParams.get("state")),{redirect:"manual",headers:{Cookie:"elixir_session="+cookies[who]+"; google_mail_oauth="+jar}});return new URL(back.headers.get("location")).searchParams.get("google");}
 assert.equal((await call("country","/api/auth/google/status")).body.connected,false);
 assert.equal(await connect("good",true),"invalid_state");assert.equal(await connect("noscope"),"permission_missing");assert.equal(await connect(),"connected");
 let status=(await call("country","/api/auth/google/status")).body;assert.equal(status.email,"sender@example.org");assert(!JSON.stringify(status).includes("refresh"));
 assert(!(await q("SELECT encrypted_refresh_token t FROM google_mail_connection"))[0].t.includes("refresh-secret"));
 pass("Google connect, forged state, missing permission, verified address and encrypted token");
 const test=await call("country","/api/auth/google/test",{});assert.equal(test.status,200,JSON.stringify(test.body));assert.equal(mails.at(-1).to,only);pass("test email");

 // Draft keeps the address privately, publish sends once
 const event=make(org,{status:"draft",speakers:[speaker("sp1",{invitationEmail:only.toUpperCase()})]});
 assert.equal((await save("country",event)).status,200);assert.equal((await jobs(event.id)).length,0);
 assert(!JSON.stringify((await q("SELECT payload FROM events WHERE id=$1",[event.id]))[0]).toLowerCase().includes(only));
 assert.deepEqual((await call("country","/api/speaker-invitations?eventId="+event.id)).body.rows,[{speakerId:"sp1",email:only,send:true}]);
 for(const who of ["nepal","rival","state"])assert.deepEqual((await call(who,"/api/speaker-invitations?eventId="+event.id)).body.rows,[]);
 assert.equal((await call("employee","/api/speaker-invitations?eventId="+event.id)).status,403);
 pass("draft keeps the address, only its managers can read it");
 const before=mails.length;delay=1500;event.status="published";event.speakers=[speaker("sp1")];const t=Date.now();assert.equal((await save("country",event)).status,200);const took=Date.now()-t;delay=0;assert(took<1400,"publishing waited for Gmail: "+took+"ms");
 let j=await settled(event.id);assert.deepEqual(j.map(x=>x.status),["sent"]);assert.equal(mails.length,before+1);
 const mail=mails.at(-1);for(const x of ["Asha Rao","Hall 1","Practical AI","organiser@ci.example","India time",mail.token])assert(mail.html.includes(x)&&mail.text.includes(x),x);
 for(const x of ["accepted","declined","discussion"])assert(mail.html.includes("choice="+x),x);
 assert(/^From: "CI Org \w+ via Employee Volunteer System" <sender@example.org>/m.test(mail.mime));assert(/^Subject: Asha Rao, invitation to speak at CI <Launch> & talk\r$/m.test(mail.mime));assert(!/^Message-ID:/mi.test(mail.mime)&&!/base64/i.test(mail.mime));
 assert(mail.html.includes("CI &lt;Launch&gt; &amp; talk"));assert(/^Reply-To: organiser@ci.example/m.test(mail.mime));
 await save("country",event);await Promise.all([save("country",event),save("country",event),cron(),cron()]);assert.equal((await jobs(event.id)).length,1);assert.equal(mails.length,before+1);
 pass("publish queues one email in "+took+"ms, repeated saves send no duplicates");
 const seen=async who=>JSON.stringify((await call(who,"/api/portal")).body.data.events.find(e=>e.id===event.id));
 assert(!(await seen("employee")).includes("Asha Rao"));for(const who of ["employee","country","root"])assert(!(await seen(who)).toLowerCase().includes(only));
 pass("address never appears in event data; employees don't see unconfirmed speakers");

 // Tracking boundaries
 const id=(await inv(event.id)).id,list=async who=>(await call(who,"/api/speaker-tracking")).body.rows.map(r=>r.id);
 assert((await list("root")).includes(id)&&(await list("country")).includes(id));for(const who of ["nepal","rival","state"])assert(!(await list(who)).includes(id));
 assert.equal((await call("employee","/api/speaker-tracking")).status,403);assert.equal((await call("","/api/speaker-tracking")).status,401);
 for(const who of ["nepal","rival","state"]){for(const a of ["resend","revoke"])assert.equal((await act(who,id,a)).status,404);assert.equal((await call(who,"/api/speaker-tracking/"+id)).status,404);}
 assert.equal((await fetch(base+"/api/speaker-tracking",{method:"POST",headers:{Origin:"https://evil.example","Content-Type":"application/json",Cookie:"elixir_session="+cookies.root},body:JSON.stringify({id,action:"revoke"})})).status,403);
 pass("other countries, companies, states and employees can't see or act");

 // Answering
 const answer=(token,response)=>call("","/api/speaker-response",{token,...(response?{response}:{})});
 assert.equal((await answer(mail.token)).body.invitation.topic,"Practical AI");await answer(mail.token);assert.equal((await inv(event.id)).response,"pending");
 assert.equal((await act("country",id,"resend")).status,409);await q("UPDATE speaker_email_jobs SET created_at=created_at-interval '2 minutes' WHERE event_id=$1",[event.id]);
 const twice=await Promise.all([act("country",id,"resend"),act("country",id,"resend")]);assert.equal(twice.filter(r=>r.body.ok).length,1,JSON.stringify(twice.map(r=>r.body)));assert.equal(mails.length,before+2);
 assert.equal((await answer(mail.token,"accepted")).status,410);const fresh=mails.at(-1).token;
 const both=await Promise.all([answer(fresh,"accepted"),answer(fresh,"declined")]);assert.equal(both.filter(r=>r.status===200).length,1);const got=(await inv(event.id)).response;assert(["accepted","declined"].includes(got));assert.equal((await answer(fresh,"accepted")).status,410);
 await q("UPDATE speaker_invitations SET response='accepted' WHERE id=$1",[id]);assert((await seen("employee")).includes("Asha Rao"));
 const h=(await call("country","/api/speaker-tracking/"+id)).body.rows.map(r=>r.action);for(const a of ["queued","sent","page_opened","resend_requested","answered"])assert(h.includes(a),a);
 pass("opening doesn't answer, links are single-use, resend replaces the link, history is complete");

 // Manual sending
 const manual=make(org,{speakers:[speaker("m1",{invitationEmail:only,sendInvitation:false})],stateId:states[org+"IN"]});assert.equal((await save("state",manual)).status,200);await cron();assert.equal((await jobs(manual.id)).length,0);
 const mid=(await inv(manual.id)).id;const n=mails.length;const m2=await Promise.all([act("state",mid,"send"),act("state",mid,"send"),act("country",mid,"send")]);assert(m2.some(r=>r.body.ok));await settled(manual.id);assert.equal(mails.length,n+1);assert.equal((await act("state",mid,"send")).status,409);
 assert(!(await list("state2")).includes(mid));pass("manual send works once, even when clicked together");

 // Changes and cancellation
 await q("INSERT INTO registrations(id,event_id,user_id,status) VALUES($1,$2,$3,'going')",[randomUUID(),event.id,ids.employee]);
 await q("DELETE FROM google_mail_connection");const n2=mails.length;
 await save("country",{...event,location:"Hall 2"});await save("country",{...event,location:"Hall 3"});let up=(await jobs(event.id)).filter(x=>x.kind==="event_update");assert.deepEqual(up.map(x=>x.status).sort(),["queued","superseded"]);
 await connect();await settled(event.id);assert.equal(mails.length,n2+1);assert(mails.at(-1).text.includes("Hall 3")&&!mails.at(-1).text.includes("Hall 2"));
 await save("country",{...event,location:"Hall 3",description:"Only text changed"});assert.equal((await jobs(event.id)).filter(x=>x.kind==="event_update").length,2);
 assert.equal((await call("country","/api/portal",{action:"cancelEvent",args:{eventId:event.id,reason:"Rain"}})).status,200);await settled(event.id);const c=(await jobs(event.id)).filter(x=>x.kind==="cancellation");assert.equal(c.length,1);assert.equal(c[0].status,"sent");assert(mails.at(-1).text.includes("Rain"));
 pass("only the latest change is emailed, one email per person, cancellation is sent");
 const manualLink=mails.find(x=>x.text.includes("CI <Launch>")&&x.token&&x.mime.includes("m"))&&mails.filter(x=>x.token).at(-1).token;
 assert.equal((await act("state",mid,"revoke")).body.ok,true);await settled(manual.id);assert.equal((await answer(manualLink,"accepted")).status,410);assert(mails.at(-1).text.includes("withdrawn"));assert.equal((await act("state",mid,"resend")).status,409);
 pass("revoking kills the link and tells the speaker");

 // Failures
 const one=async(extra={})=>{const e=make(org,{speakers:[speaker("f1",{invitationEmail:only,...extra})]});assert.equal((await save("country",e)).status,200);return e;};
 const blocked=await one({invitationEmail:"stranger@example.net"});await cron();assert.equal((await jobs(blocked.id))[0].status,"queued");assert(!mails.some(x=>x.to==="stranger@example.net"));pass("test mode keeps restricted recipients queued without sending");
 const used=async()=>(await q("SELECT used FROM email_sender_usage WHERE day=(now() AT TIME ZONE 'Asia/Kolkata')::date"))[0]?.used||0;let u=await used();
 sendMode="429";const temp=await one();let tj=await until("retry",async()=>(await jobs(temp.id)).find(x=>x.status==="queued"&&x.attempts===1));assert(new Date(tj.available_at)>Date.now()+6e4);await until("refund",async()=>await used()===u);
 sendMode="ok";await cron();assert.equal((await jobs(temp.id))[0].status,"queued");await q("UPDATE speaker_email_jobs SET available_at=now() WHERE id=$1",[tj.id]);await cron();assert.equal((await jobs(temp.id))[0].status,"sent");pass("temporary failure backs off, refunds the quota, then sends");
 sendMode="400";const bad=await one();assert.equal((await settled(bad.id))[0].status,"failed");sendMode="ok";assert.equal((await act("country",(await inv(bad.id)).id,"retry")).body.ok,true);assert.equal((await jobs(bad.id))[0].status,"sent");pass("refused email fails, retry sends it");
 sendMode="drop";const lost=await one();assert.equal((await settled(lost.id))[0].status,"uncertain");sendMode="ok";const n3=mails.length;await cron();assert.equal(mails.length,n3);assert.equal((await act("country",(await inv(lost.id)).id,"retry")).status,409);pass("unknown outcome is recorded and never retried automatically");
 tokenMode="revoked";const auth=await one();await until("reconnect flag",async()=>(await call("country","/api/auth/google/status")).body.needsReconnect);assert.equal((await jobs(auth.id))[0].status,"queued");assert.equal((await act("country",(await inv(auth.id)).id,"send")).status,409);
 tokenMode="ok";assert.equal(await connect(),"connected");await settled(auth.id);assert.equal((await jobs(auth.id))[0].status,"sent");assert.equal((await call("country","/api/auth/google/status")).body.needsReconnect,false);pass("lost Google access keeps emails waiting, reconnecting sends them");
 const crash=await one();await settled(crash.id);const beforeCrash=await used();await q("UPDATE speaker_email_jobs SET status='sending',locked_at=now()-interval '9 minutes',send_started_at=NULL WHERE event_id=$1",[crash.id]);const n4=mails.length;await cron();assert.equal((await jobs(crash.id))[0].status,"sent");assert.equal(mails.length,n4+1);assert.equal(await used(),beforeCrash,"interrupted pre-send reservation must be refunded");
 await q("UPDATE speaker_email_jobs SET status='sending',locked_at=now()-interval '9 minutes',send_started_at=now()-interval '9 minutes' WHERE event_id=$1",[crash.id]);await cron();assert.equal((await jobs(crash.id))[0].status,"uncertain");assert.equal(mails.length,n4+1);pass("interrupted worker resumes only when Gmail was never called");

 // A locked invitation must not prevent another invitation from sending.
 await q("DELETE FROM google_mail_connection");const locked=await one(),unlocked=await one();
 const blocker=new pg.Client({connectionString:address,ssl:false});await blocker.connect();
 try{
  await blocker.query("BEGIN");await blocker.query("SELECT id FROM speaker_invitations WHERE event_id=$1 FOR UPDATE",[locked.id]);
  await connect();await cron();
  await settled(unlocked.id);assert.equal((await jobs(locked.id))[0].status,"queued");
 }finally{await blocker.query("ROLLBACK");await blocker.end();}
 await cron();await settled(locked.id);pass("a locked invitation does not block other jobs");
 // A scheduled worker must not claim a test that belongs to an explicit test request.
 const testJob=randomUUID();await q("INSERT INTO speaker_email_jobs(id,recipient_email,dedupe_key,kind,priority) VALUES($1,$2,$1,'test',0)",[testJob,only]);
 const beforeTestCron=mails.length;await cron();assert.equal((await q("SELECT status FROM speaker_email_jobs WHERE id=$1",[testJob]))[0].status,"queued");assert.equal(mails.length,beforeTestCron);
 await q("UPDATE speaker_email_jobs SET created_at=now()-interval '6 minutes' WHERE id=$1",[testJob]);await cron();assert.equal((await q("SELECT status FROM speaker_email_jobs WHERE id=$1",[testJob]))[0].status,"superseded");pass("scheduled worker never sends test jobs");
 // Stale reservations must refund the original India-time day, not today.
 const staleTest=randomUUID();await q("INSERT INTO email_sender_usage(day,sender,used) VALUES((now() AT TIME ZONE 'Asia/Kolkata')::date-1,'sender@example.org',7) ON CONFLICT(day,sender) DO UPDATE SET used=7");
 await q("INSERT INTO speaker_email_jobs(id,recipient_email,dedupe_key,kind,status,locked_at,attempts,sender) VALUES($1,$2,$1,'test','sending',now()-interval '1 day',1,'sender@example.org')",[staleTest,only]);const todayBefore=await used();await cron();
 assert.equal((await q("SELECT used FROM email_sender_usage WHERE day=(now() AT TIME ZONE 'Asia/Kolkata')::date-1"))[0].used,6);assert.equal(await used(),todayBefore);
 await q("DELETE FROM email_sender_usage WHERE day=(now() AT TIME ZONE 'Asia/Kolkata')::date-1");pass("recovery refunds the actual reservation day");
 // Cancellation jobs can still reach speakers if their event start passed while queued.
 const late=await one();await settled(late.id);await q("DELETE FROM google_mail_connection");
 assert.equal((await call("country","/api/portal",{action:"cancelEvent",args:{eventId:late.id,reason:"Late cancellation"}})).status,200);
 await q("UPDATE events SET starts_at=now()-interval '1 minute' WHERE id=$1",[late.id]);await connect();await settled(late.id);
 assert.equal((await jobs(late.id)).find(x=>x.kind==="cancellation").status,"sent");pass("delayed cancellation still sends after event start");

 // Audit fixes, December 2026
 const over=await one();await settled(over.id);await q("UPDATE events SET starts_at=now()-interval '3 hours',ends_at=now()-interval '1 hour',payload=payload||jsonb_build_object('startsAt',to_char((now()-interval '3 hours') at time zone 'UTC','YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"'),'endsAt',to_char((now()-interval '1 hour') at time zone 'UTC','YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"')) WHERE id=$1",[over.id]);
 assert.equal((await call("country","/api/portal",{action:"cancelEvent",args:{eventId:over.id,reason:"x"}})).status,200);assert(!(await jobs(over.id)).some(x=>x.kind==="cancellation"));pass("cancelling a finished event emails nobody");
 const no=await one();await settled(no.id);assert.equal((await call("","/api/speaker-response",{token:mails.at(-1).token,response:"declined"})).status,200);
 assert.equal((await save("country",{...no,speakers:[]})).status,200);assert.equal((await inv(no.id)).response,"declined");assert(!(await jobs(no.id)).some(x=>x.kind==="revoked"));pass("removing a speaker who declined keeps the answer and sends nothing");
 const moved=await one();await settled(moved.id);const later=Date.now()+12*864e5;assert.equal((await save("country",{...moved,startsAt:new Date(later).toISOString(),endsAt:new Date(later+36e5).toISOString()})).status,200);
 assert.equal(new Date((await inv(moved.id)).expires_at).getTime(),later);pass("a postponed event keeps the speaker's link working");
 const row=async(e)=>(await call("country","/api/speaker-tracking")).body.rows.find(r=>r.event_id===e);
 const again=await one();await settled(again.id);const firstLink=mails.at(-1).token,againId=(await inv(again.id)).id;await q("UPDATE speaker_email_jobs SET created_at=created_at-interval '5 minutes' WHERE event_id=$1",[again.id]);
 sendMode="400";await act("country",againId,"resend");sendMode="ok";assert.equal((await call("","/api/speaker-response",{token:firstLink})).status,200);pass("a resend Gmail refuses leaves the earlier link working");
 const wait=await one();await settled(wait.id);const waitLink=mails.at(-1).token,waitId=(await inv(wait.id)).id;await q("INSERT INTO speaker_email_jobs(id,invitation_id,event_id,recipient_email,dedupe_key,kind,available_at) VALUES($1,$2,$3,$4,$1,'invitation',now()+interval '1 hour')",[randomUUID(),waitId,wait.id,only]);
 assert.equal((await call("","/api/speaker-response",{token:waitLink,response:"discussion"})).status,200);await q("UPDATE speaker_email_jobs SET available_at=now() WHERE event_id=$1 AND status='queued'",[wait.id]);await cron();assert.equal((await row(wait.id)).email_status,"sent");pass("Tracking still says sent when a waiting resend is dropped");
 const swap=await one();await settled(swap.id);const swapId=(await inv(swap.id)).id;await act("country",swapId,"revoke");await settled(swap.id,2);
 assert.equal((await save("country",{...swap,speakers:[speaker("f1",{invitationEmail:"new.person@ci.example",sendInvitation:false})]})).status,200);const renewed=await row(swap.id);assert.equal(renewed.email,"new.person@ci.example");assert.equal(renewed.email_status,"not_sent");assert.equal(renewed.sent_at,null);
 assert.equal((await save("country",{...swap,speakers:[speaker("f1",{invitationEmail:"right.person@ci.example",sendInvitation:false})]})).status,200);pass("a replaced address starts with a clean record and can be corrected");
 const blank=await one();await settled(blank.id);assert.equal((await save("country",{...blank,speakers:[speaker("f1",{invitationEmail:""})]})).status,409);pass("clearing an emailed address says to revoke first");

 // Daily limit with several workers at once
 await q("UPDATE email_sender_usage SET used=97");const many=make(org,{speakers:Array.from({length:8},(_,i)=>speaker("q"+i,{invitationEmail:only}))});const n5=mails.length;delay=60;await save("country",many);await Promise.all([cron(),cron(),cron(),cron()]);
 await until("limit",async()=>await used()===100&&!(await jobs(many.id)).some(x=>x.status==="sending"));delay=0;assert.equal(mails.length,n5+3);assert.equal((await jobs(many.id)).filter(x=>x.status==="queued").length,5);
 await q("UPDATE email_sender_usage SET day=day-1");await cron();await until("next day",async()=>(await jobs(many.id)).every(x=>x.status==="sent"));assert.equal(mails.length,n5+8);pass("4 workers together stop at exactly 100, the rest go out next day");
 assert.equal((await fetch(base+"/api/cron/email-worker")).status,401);assert.equal((await fetch(base+"/api/cron/email-worker",{headers:{Authorization:"Bearer wrong"}})).status,401);
 const totals=(await call("country","/api/speaker-tracking")).body;assert.equal(totals.totals.total,totals.rows.length);
 assert.equal((await call("country","/api/auth/google/disconnect",{})).status,200);assert.equal((await q("SELECT 1 FROM google_mail_connection")).length,0);pass("worker needs its secret, disconnect removes the saved access");
 // Each company sends only from its handler's own address
 await q("DELETE FROM email_sender_usage");const sentBy=async s=>(await q("SELECT used FROM email_sender_usage WHERE sender=$1",[s]))[0]?.used||0;
 const theirs=async o=>{const e=make(o,{speakers:[speaker("c1",{invitationEmail:only})],...(o===org?{stateId:states[org+"IN"]}:{})});assert.equal((await save(o===org?"state":"rival",e)).status,200);return e;};
 const as=(who,token)=>{identity={email:emails[who],sub:"g-"+who,hd:"ci.example"};refreshToken=token;},plain=()=>{identity={};refreshToken="refresh-secret";},from=()=>/^From: .*<(.*)>/m.exec(mails.at(-1).mime)[1];
 // The old shared mailbox exists but must never be used.
 await q("INSERT INTO google_mail_connection(id,encrypted_refresh_token,connected_by,account_email) VALUES('primary','x','x','shared@example.org')");
 const early=await theirs(org),earlyOther=await theirs(other),none=mails.length;await cron();assert.equal(mails.length,none);for(const e of [early,earlyOther])assert.equal((await jobs(e.id))[0].status,"queued");
 let own=(await call("state","/api/speaker-tracking")).body;assert.equal(own.mail.connected,false);assert.equal(own.mail.handler,"CI country");assert.equal(own.mail.canConnect,false);
 pass("a company's emails wait until its handler allows sending, and the shared mailbox is never used");
 as("rival","rival-refresh");identity.email="someone.else@example.net";assert.equal(await connect("good",false,"rival"),"wrong_account");assert.equal((await q("SELECT 1 FROM google_mail_connection WHERE organization_id=$1",[other])).length,0);
 as("rival","rival-refresh");assert.equal(await connect("good",false,"rival"),"connected");plain();await settled(earlyOther.id);assert.equal(from(),emails.rival);assert.equal(mails.at(-1).access,"Bearer access:rival-refresh");assert.equal((await jobs(early.id))[0].status,"queued");
 await connect();await settled(early.id);assert.equal(from(),"sender@example.org");assert.equal(mails.at(-1).access,"Bearer access:refresh-secret");assert.equal(await sentBy("sender@example.org"),1);assert.equal(await sentBy(emails.rival),1);
 assert((await call("state","/api/speaker-tracking/"+(await inv(early.id)).id)).body.rows.some(r=>r.action==="sent"&&r.detail==="From sender@example.org"));
 pass("each company sends only from the address its handler signs in with; another Google account is refused");
 await q("UPDATE email_sender_usage SET used=100 WHERE sender=$1",[emails.rival]);const capped=await theirs(other),free=await theirs(org);await settled(free.id);await cron();assert.equal((await jobs(capped.id))[0].status,"queued");pass("one company's daily limit doesn't stop another company");
 await q("DELETE FROM email_sender_usage");tokenMode="revoked";tokenFor="rival-refresh";const count=mails.length;await cron();assert.equal((await call("rival","/api/auth/google/status")).body.needsReconnect,true);assert.equal(mails.length,count);
 assert.equal((await act("rival",(await inv(capped.id)).id,"send")).status,409);const still=await theirs(org);await settled(still.id);tokenMode="ok";
 pass("a handler who lost access holds back only their own company");
 // The website admin assigns handlers
 const handlers=async()=>(await call("root","/api/company-handlers")).body.companies.find(c=>c.id===org),assign=(who,u,c=org)=>call(who,"/api/company-handlers",{companyId:c,userId:ids[u]});
 for(const who of ["country","nepal","state","employee",""]){assert.equal((await call(who,"/api/company-handlers")).status,403);assert.equal((await assign(who,"nepal")).status,403);}
 for(const u of ["state","rival","root"])assert.equal((await assign("root",u)).status,409);assert.equal((await handlers()).mail,"connected");
 assert.equal((await assign("root","nepal")).status,200);let h2=await handlers();assert.equal(h2.handler_id,ids.nepal);assert.equal(h2.mail,"not_connected");assert.equal((await q("SELECT 1 FROM google_mail_connection WHERE organization_id=$1",[org])).length,0);
 const held=await theirs(org),n6=mails.length;await cron();assert.equal(mails.length,n6);assert.equal((await call("country","/api/auth/google/status")).status,403);
 as("nepal","nepal-refresh");assert.equal(await connect("good",false,"nepal"),"connected");plain();await settled(held.id);assert.equal(from(),emails.nepal);
 await q("UPDATE users SET status='suspended' WHERE id=$1",[ids.nepal]);const paused=await theirs(org),n7=mails.length;await cron();assert.equal(mails.length,n7);assert.equal((await handlers()).mail,"not_connected");await q("UPDATE users SET status='active' WHERE id=$1",[ids.nepal]);await cron();await settled(paused.id);
 pass("only the website admin assigns a handler; the old address stops at once and emails wait for the new one");

 // Signing in with Google
 async function google(claims={},{tamper=false,badNonce=false}={}){
  const start=await fetch(base+"/api/auth/google/login",{redirect:"manual"}),to=new URL(start.headers.get("location")),jar=/google_login_oauth=([^;]+)/.exec(start.headers.get("set-cookie"))[1];
  assert.equal(to.searchParams.get("scope"),"openid email profile");identity={email:emails.state,sub:"g-state",hd:"ci.example",nonce:badNonce?"x":to.searchParams.get("nonce"),...claims};
  const back=await fetch(base+"/api/auth/google/callback?code=good&state="+(tamper?"login.wrong":to.searchParams.get("state")),{redirect:"manual",headers:{Cookie:"google_login_oauth="+jar}});identity={};
  const set=back.headers.get("set-cookie")||"";return {problem:/google_login_result=([a-z_]+)/.exec(set)?.[1]||null,session:/elixir_session=([^;]+)/.exec(set)?.[1]||null,to:new URL(back.headers.get("location"))};}
 await q("UPDATE users SET must_change_password=true,v3_temporary_password_expires_at=now()-interval '1 hour' WHERE id=$1",[ids.state]);
 for(const [why,claims,opt] of [["expired",{},{tamper:true}],["failed",{},{badNonce:true}],["failed",{email_verified:false}],["failed",{aud:"someone-else"}],["not_google_hosted",{hd:undefined}]]){const g=await google(claims,opt);assert.equal(g.problem,why);assert.equal(g.session,null);assert.equal(g.to.searchParams.get("auth"),"login");}
 assert.equal((await q("SELECT 1 FROM access_requests")).length,0);
 pass("Google sign-in refuses forged and unverified identities and records nothing");
 // Added by the website admin with a name and email only, on any domain
 const add=args=>call("root","/api/portal",{action:"provisionAccount",args:{companyId:org,countryCode:"IN",stateId:states[org+"IN"],googleOnly:true,...args}});
 const added=await add({name:"Meera Shah",email:"Meera.Shah@gmail.com",level:"state_admin"});assert.equal(added.status,200,JSON.stringify(added.body).slice(0,200));assert.equal(added.body.temporaryPassword,undefined);
 const meera=await google({email:"meera.shah@gmail.com",sub:"g-meera",hd:undefined});assert.equal(meera.problem,null);cookies.meera=meera.session;assert.equal((await call("meera","/api/speaker-tracking")).status,200);
 assert.equal((await add({name:"No Company",email:"x@gmail.com",level:"employee",companyId:""})).status,400);assert.equal((await add({name:"By Password",email:"y@gmail.com",level:"employee",googleOnly:false})).status,403);
 assert.equal((await call("country","/api/portal",{action:"provisionAccount",args:{companyId:org,name:"Not Allowed",email:"z@gmail.com",level:"employee",googleOnly:true}})).status,403);
 pass("a person added with only a name and email signs in with that Google account");
 // Everyone else waits for approval
 const ask=(email,sub,name)=>google({email,sub,name,hd:undefined}),waiting=async()=>(await call("root","/api/access-requests")).body.requests;
 let g=await ask("ravi@gmail.com","g-ravi","Ravi Patel");assert.equal(g.problem,"requested");assert.equal(g.session,null);await ask("ravi@gmail.com","g-ravi","Ravi Patel");await ask("spam@gmail.com","g-spam","<b>x</b>");
 let list2=await waiting();assert.deepEqual(list2.map(x=>[x.email,x.full_name]),[["ravi@gmail.com","Ravi Patel"],["spam@gmail.com","spam"]]);assert.equal((await q("SELECT 1 FROM users WHERE email IN ('ravi@gmail.com','spam@gmail.com')")).length,0);
 for(const who of ["country","state","employee",""]){assert.equal((await call(who,"/api/access-requests")).status,403);assert.equal((await call(who,"/api/access-requests",{email:"ravi@gmail.com"})).status,403);}
 assert.equal((await call("root","/api/access-requests",{email:"spam@gmail.com"})).status,200);assert.equal((await call("root","/api/access-requests",{email:"spam@gmail.com"})).status,409);assert.equal((await ask("spam@gmail.com","g-spam","Spam")).problem,"rejected");
 assert.equal((await add({name:"Ravi Patel",email:"ravi@gmail.com",level:"employee"})).status,200);assert.equal((await waiting()).length,0);g=await ask("ravi@gmail.com","g-ravi","Ravi Patel");assert.equal(g.problem,null);cookies.ravi=g.session;assert.equal((await call("ravi","/api/speaker-tracking")).status,403);
 pass("an unknown person gets nothing until the website admin approves, and only that admin can decide");
 g=await google({email:emails.root,sub:"g-root"});assert.equal(g.problem,null);cookies.rootg=g.session;assert.equal((await call("rootg","/api/access-requests")).status,200);pass("the website admin can use Google too");
 // First sign-in of a new handler leads straight to the permission screen
 const co=randomUUID();await q("INSERT INTO organizations(id,name) VALUES($1,'CI Handler Co')",[co]);
 assert.equal((await add({companyId:co,countryCode:"",stateId:"",name:"Kapil Sharma",email:"kapil@handler.example",level:"country_admin"})).status,200);assert.equal((await add({companyId:co,countryCode:"",stateId:"",name:"Second Manager",email:"second@handler.example",level:"country_admin"})).status,200);
 const kapil=await google({email:"kapil@handler.example",sub:"g-kapil"});assert.equal(kapil.to.pathname,"/api/auth/google/connect");cookies.kapil=kapil.session;const hint=new URL((await call("kapil","/api/auth/google/connect")).headers.get("location"));assert.equal(hint.searchParams.get("login_hint"),"kapil@handler.example");
 assert.equal((await google({email:"second@handler.example",sub:"g-second"})).to.pathname,"/");identity={email:"kapil@handler.example",sub:"g-kapil"};assert.equal(await connect("good",false,"kapil"),"connected");identity={};
 assert.equal((await google({email:"kapil@handler.example",sub:"g-kapil"})).to.pathname,"/");pass("the first manager becomes the handler and is asked once, right after signing in");
 const good=await google();assert.equal(good.problem,null);assert.equal(good.to.pathname,"/");cookies.google=good.session;
 const me=await call("google","/api/speaker-tracking");assert.equal(me.status,200);assert.equal(me.body.mail.canConnect,false);assert.equal((await call("google","/api/auth/google/status")).status,403);
 assert.equal((await call("","/api/portal",{action:"login",args:{email:emails.state,password:pw}})).status,401);
 pass("a state admin signs in with Google, keeps the same permissions, and the temporary password stops working");
 assert.equal((await google({sub:"g-other"})).problem,"different_account");assert.equal((await google()).problem,null);
 await q("UPDATE users SET status='suspended' WHERE id=$1",[ids.state]);assert.equal((await google()).problem,"no_account");await q("UPDATE users SET status='active' WHERE id=$1",[ids.state]);
 assert.equal((await call("","/api/portal",{action:"login",args:{email:emails.country,password:pw}})).status,200);
 pass("a different Google account or a suspended person is refused, passwords still work");
 // Deleting a company
 const boss=(action,args)=>call("root","/api/portal",{action,args}),named=(await q("SELECT name FROM organizations WHERE id=$1",[org]))[0].name,mailsBefore=(await q("SELECT count(*)::int n FROM speaker_email_jobs j JOIN events e ON e.id=j.event_id WHERE e.organization_id=$1",[other]))[0].n;
 assert.equal((await boss("saveCompany",{company:{id:org,name:named,domains:["ci-kept.example"]}})).status,200,"a Gmail person must not block editing the company");
 assert.equal((await call("country","/api/portal",{action:"deleteCompany",args:{companyId:org,name:named}})).status,403);assert.equal((await boss("deleteCompany",{companyId:org,name:named})).status,409);
 assert.equal((await boss("companyStatus",{companyId:org,status:"suspended"})).status,200);assert.equal((await boss("deleteCompany",{companyId:org,name:named+"x"})).status,400);
 const gone=await boss("deleteCompany",{companyId:org,name:named});assert.equal(gone.status,200,JSON.stringify(gone.body).slice(0,200));assert(!gone.body.data.companies.some(c=>c.id===org));
 for(const t of ["users","events","v3_states","v3_countries","v3_memberships","organization_domains","google_mail_connection","invitations"])assert.equal((await q("SELECT count(*)::int n FROM "+t+" WHERE organization_id=$1",[org]))[0].n,0,t);
 assert.equal((await q("SELECT 1 FROM organizations WHERE id=$1",[other])).length,1);assert.equal((await q("SELECT count(*)::int n FROM speaker_email_jobs j JOIN events e ON e.id=j.event_id WHERE e.organization_id=$1",[other]))[0].n,mailsBefore);assert.equal((await q("SELECT 1 FROM users WHERE id=$1",[ids.root])).length,1);
 assert.equal((await q("SELECT 1 FROM audit_logs WHERE action='organization.deleted'")).length,1);assert.equal((await boss("deleteCompany",{companyId:org,name:named})).status,404);
 pass("only the website admin can delete a suspended company, and other companies are untouched");
 console.log("ALL EMAIL CHECKS PASSED");
}catch(e){console.error("FAILED",e.stack?.split("\n").slice(0,6).join("\n"));process.exitCode=1;}
finally{google.close();google.closeAllConnections();await db.end();}
