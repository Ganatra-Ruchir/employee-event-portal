import {test} from "node:test";
import assert from "node:assert/strict";
import {buildMime,displayName,header,quotedPrintable} from "../src/server/modules/speakers/mime";
import {composeEmail,senderName} from "../src/server/modules/speakers/email-content";
import type {PortalEvent} from "../src/lib/portal-model";
const decode=(s:string)=>Buffer.from(s.replace(/=\r\n/g,"").replace(/=([0-9A-F]{2})/g,(_,h)=>String.fromCharCode(parseInt(h,16))),"latin1").toString("utf8");
const event={title:"Tech <Day>",format:"in_person",location:"Hall 1",onlineLink:"",startsAt:"2027-02-01T05:00:00Z",endsAt:"2027-02-01T06:00:00Z",contactEmail:"host@example.org"} as PortalEvent;
const link="https://portal.example/speaker-response#token="+"a".repeat(43);
const invitation=composeEmail({kind:"invitation",name:"Asha Rao",organization:"Horizon",site:"https://portal.example",event,topic:"AI",speaker:true,link});
test("plain English headers are not encoded, other scripts are",()=>{
 assert.equal(header("Invitation to speak"),"Invitation to speak");
 assert.equal(displayName('A "B" \\ C'),'"A \\"B\\" \\\\ C"');
 assert.equal(displayName("Horizon — DEMO"),"\"Horizon - DEMO\"");
 for(const line of header("नमस्ते ".repeat(30)).split("\r\n "))assert.ok(line.length<=75);
 assert.match(header("=?UTF-8?Q?fake?="),/^=\?UTF-8\?B\?/);
});
test("a header can't be used to add another header",()=>{
 const mime=buildMime({to:"a@example.org",fromName:"X\r\nBcc: x@example.org",fromEmail:"s@example.org",subject:"Hi\r\nBcc: y@example.org",text:"t",html:"h",boundaryId:"1"});
 assert.doesNotMatch(mime,/^Bcc:/m);
 assert.throws(()=>buildMime({to:"a@example.org\r\nBcc: b@example.org",fromName:"X",subject:"s",text:"t",html:"h",boundaryId:"1"}));
});
test("quoted-printable survives a round trip in short lines",()=>{
 for(const s of ["a=b ","tab\t","नमस्ते — ₹500 🎤 ".repeat(20),"one\n\ntwo\n","x".repeat(400),link]){
  const out=quotedPrintable(s);
  assert.equal(decode(out).replace(/\r\n/g,"\n"),s);
  for(const line of out.split("\r\n")){assert.ok(line.length<=76);assert.match(line,/^[\t\x20-\x7e]*$/);assert.doesNotMatch(line,/[ \t]$/);}
 }
});
test("the invitation is personal, has one button, and has both versions",()=>{
 assert.equal(invitation.subject,"Asha Rao, invitation to speak at Tech <Day>");
 assert.equal(senderName("Horizon"),"Horizon via Employee Volunteer System");
 assert.equal(senderName(),"Employee Volunteer System");
 assert.equal(invitation.html.match(/display:block;background/g)?.length,1);
 assert.equal(invitation.text.split(link).length,2);
 for(const c of ["accepted","declined","discussion"])assert.ok(invitation.html.includes("choice="+c));
 assert.ok(invitation.html.includes("Tech &lt;Day&gt;")&&!invitation.html.includes("<Day>"));
 assert.doesNotMatch(invitation.html,/<img|<script/i);
 for(const part of [invitation.text,invitation.html])assert.match(part,/organiser can see when that page is opened/);
});
