import type {PortalEvent} from "@/lib/portal-model";
const esc=(v:string)=>v.replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]!);
const zone="Asia/Kolkata";
const part=(iso:string,o:Intl.DateTimeFormatOptions)=>new Intl.DateTimeFormat("en-IN",{timeZone:zone,...o}).format(new Date(iso));
const day=(iso:string)=>part(iso,{weekday:"long",day:"numeric",month:"long",year:"numeric"}),clock=(iso:string)=>part(iso,{hour:"numeric",minute:"2-digit"});
export const eventTime=(from:string,to:string)=>day(from)===day(to)?day(from)+", "+clock(from)+" to "+clock(to)+" (India time)":day(from)+", "+clock(from)+" to "+day(to)+", "+clock(to)+" (India time)";
export type EmailKind="invitation"|"revoked"|"event_update"|"cancellation"|"test";
export type EmailInput={kind:EmailKind;name:string;organization:string;site:string;event?:PortalEvent;topic?:string;speaker?:boolean;link?:string};
type Fact=[string,string];
const button=(href:string,label:string,background:string,color:string,border:string)=>`<a href="${esc(href)}" style="display:block;background:${background};color:${color};border:2px solid ${border};text-decoration:none;font-weight:bold;font-size:16px;line-height:20px;padding:13px 20px;border-radius:10px;text-align:center">${esc(label)}</a>`;
const SYSTEM="Employee Volunteer System";
/** Says who is writing and which system sent it, because the address alone shows neither. */
export const senderName=(organization?:string)=>organization&&organization!==SYSTEM?organization.trim()+" via "+SYSTEM:SYSTEM;
/** Subject, plain text and HTML for every email the portal sends. */
export function composeEmail(input:EmailInput){
 const {kind,name,organization,site,event,topic,speaker,link}=input,title=event?.title||"";
 // Employees see the meeting link inside the portal, where access to it is controlled.
 const online=event&&event.format!=="in_person"?(speaker?event.onlineLink:"See the event in the portal"):"";
 const facts:Fact[]=!event||kind==="revoked"?[]:[["When",eventTime(event.startsAt,event.endsAt)],...(event.format!=="online"?[["Venue",event.location] as Fact]:[]),...(online?[["Online",online] as Fact]:[]),...(topic?[["Your topic",topic] as Fact]:[]),["Organiser",organization+(event.contactEmail?" ("+event.contactEmail+")":"")]];
 const copy:{subject:string;heading:string;intro:string}={
  invitation:{subject:(name==="there"?"Invitation":name+", invitation")+" to speak at "+title,heading:"Invitation to speak at "+title,intro:organization+" is organising "+title+" and would like you to be one of the speakers. The details are below. Could you let us know whether you can join?"},
  revoked:{subject:"Speaker invitation withdrawn: "+title,heading:"Your invitation was withdrawn",intro:organization+" has withdrawn your invitation to speak at "+title+". You don't need to do anything, and earlier links no longer work."},
  event_update:{subject:"Updated details: "+title,heading:"The event details have changed",intro:"The date, time or place of "+title+" has changed. Here are the current details."},
  cancellation:{subject:"Cancelled: "+title,heading:"This event is cancelled",intro:title+" has been cancelled, so you no longer need to keep this time free."+(event?.cancellationReason?" Reason: "+event.cancellationReason:"")},
  test:{subject:"Test email from your event portal",heading:"Email sending works",intro:"This test was sent from the Tracking page. The portal can now send speaker invitations from this Google account."}
 }[kind];
 const choices=link?{accept:link+"&choice=accepted",decline:link+"&choice=declined",discuss:link+"&choice=discussion"}:null;
 const note=choices?"The link opens a page where you confirm your answer. It is private to you, works once and expires, so please don't forward it. The organiser can see when that page is opened.":"";
 const questions=kind==="invitation"&&event?.contactEmail?"Questions? Reply to this email and it will reach the organiser at "+event.contactEmail+".":"";
 const footer=kind==="test"?"Sent by the "+SYSTEM+".":kind==="invitation"?"You received this because "+organization+" added you as a speaker for this event. It was sent through the "+SYSTEM+". If you weren't expecting it, you can ignore it.":"Sent for "+organization+" by the "+SYSTEM+". If you weren't expecting this, you can ignore it.";
 const text=["Hello "+name+",",copy.intro,facts.map(([k,v])=>k+": "+v).join("\n"),choices?"See the invitation and answer here:\n"+link:"",questions,note,kind==="invitation"?"Thank you,\n"+organization:"",footer].filter(Boolean).join("\n\n");
 const html=`<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(copy.subject)}</title></head>
<body style="margin:0;padding:0;background:#fbf5e4"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#fbf5e4"><tr><td align="center" style="padding:28px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:580px;background:#ffffff;border:1px solid #d9ccb0;border-radius:16px;font-family:'Segoe UI',Arial,sans-serif;color:#2e1016">
<tr><td style="background:#7a1230;border-radius:15px 15px 0 0;padding:20px 28px;color:#ffffff;font-size:15px;font-weight:bold">${esc(organization)}</td></tr>
<tr><td style="padding:28px"><h1 style="margin:0 0 16px;font-size:24px;line-height:30px;color:#2e1016">${esc(copy.heading)}</h1>
<p style="margin:0 0 10px;font-size:16px;line-height:24px">Hello ${esc(name)},</p><p style="margin:0 0 22px;font-size:16px;line-height:24px">${esc(copy.intro)}</p>
${facts.length?`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#fbf5e4;border-radius:12px;margin:0 0 24px"><tr><td style="padding:18px 20px">${title?`<p style="margin:0 0 10px;font-size:18px;line-height:24px;font-weight:bold;color:#7a1230">${esc(title)}</p>`:""}${facts.map(([k,v])=>`<p style="margin:0 0 8px;font-size:15px;line-height:22px;word-break:break-word"><span style="color:#6b5a48">${esc(k)}</span><br><strong>${/^https:\/\//.test(v)?`<a href="${esc(v)}" style="color:#1f4fae">${esc(v)}</a>`:esc(v)}</strong></p>`).join("")}</td></tr></table>`:""}
${choices?`<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td style="padding:0 0 14px">${button(choices.accept,"Accept invitation","#1f4fae","#ffffff","#1f4fae")}</td></tr></table><p style="margin:0 0 20px;font-size:15px;line-height:24px">Not sure yet, or can't make it? <a href="${esc(choices.discuss)}" style="color:#1f4fae">Ask to discuss it first</a> or <a href="${esc(choices.decline)}" style="color:#1f4fae">decline the invitation</a>.</p>${questions?`<p style="margin:0 0 20px;font-size:15px;line-height:24px">${esc(questions)}</p>`:""}<p style="margin:0 0 20px;font-size:16px;line-height:24px">Thank you,<br>${esc(organization)}</p><p style="margin:0 0 14px;font-size:13px;line-height:19px;color:#6b5a48">${esc(note)}</p>`:""}
${kind==="event_update"&&!speaker||kind==="cancellation"&&!speaker?`<p style="margin:0 0 20px;font-size:15px"><a href="${esc(site)}/events" style="color:#1f4fae;font-weight:bold">Open the event portal</a></p>`:""}
<p style="margin:0;font-size:13px;line-height:19px;color:#6b5a48">${esc(footer)}</p></td></tr></table></td></tr></table></body></html>`;
 return {subject:copy.subject,text,html};
}
