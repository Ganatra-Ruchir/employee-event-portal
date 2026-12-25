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
/** Subject, plain text and HTML for every email the portal sends. */
export function composeEmail(input:EmailInput){
 const {kind,name,organization,site,event,topic,speaker,link}=input,title=event?.title||"";
 // Employees see the meeting link inside the portal, where access to it is controlled.
 const online=event&&event.format!=="in_person"?(speaker?event.onlineLink:"See the event in the portal"):"";
 const facts:Fact[]=!event||kind==="revoked"?[]:[["When",eventTime(event.startsAt,event.endsAt)],...(event.format!=="online"?[["Venue",event.location] as Fact]:[]),...(online?[["Online",online] as Fact]:[]),...(topic?[["Your topic",topic] as Fact]:[]),["Organiser",organization+(event.contactEmail?" ("+event.contactEmail+")":"")]];
 const copy:{subject:string;heading:string;intro:string}={
  invitation:{subject:"Invitation to speak: "+title,heading:"You're invited to speak",intro:organization+" would like you to speak at "+title+". Please let them know if you can join."},
  revoked:{subject:"Speaker invitation withdrawn: "+title,heading:"Your invitation was withdrawn",intro:organization+" has withdrawn your invitation to speak at "+title+". You don't need to do anything, and earlier links no longer work."},
  event_update:{subject:"Updated details: "+title,heading:"The event details have changed",intro:"The date, time or place of "+title+" has changed. Here are the current details."},
  cancellation:{subject:"Cancelled: "+title,heading:"This event is cancelled",intro:title+" has been cancelled, so you no longer need to keep this time free."+(event?.cancellationReason?" Reason: "+event.cancellationReason:"")},
  test:{subject:"Test email from your event portal",heading:"Email sending works",intro:"This test was sent from the Tracking page. The portal can now send speaker invitations from this Google account."}
 }[kind];
 const choices:[string,string][]=link?[["Accept invitation",link+"&choice=accepted"],["Decline invitation",link+"&choice=declined"],["Request discussion",link+"&choice=discussion"]]:[];
 const note=choices.length?"Each button opens a page where you confirm your answer. The link is private to you, works once and expires, so please don't forward it. The organiser can see when that page is opened.":"";
 const footer="Sent for "+organization+" by the Employee Volunteer System."+(kind==="test"?"":" If you weren't expecting this, you can ignore it.");
 const text=["Hello "+name+",",copy.intro,facts.map(([k,v])=>k+": "+v).join("\n"),choices.map(([k,v])=>k+": "+v).join("\n"),note,footer].filter(Boolean).join("\n\n");
 const html=`<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(copy.subject)}</title></head>
<body style="margin:0;padding:0;background:#fbf5e4"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#fbf5e4"><tr><td align="center" style="padding:28px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:580px;background:#ffffff;border:1px solid #d9ccb0;border-radius:16px;font-family:'Segoe UI',Arial,sans-serif;color:#2e1016">
<tr><td style="background:#7a1230;border-radius:15px 15px 0 0;padding:20px 28px;color:#ffffff;font-size:15px;font-weight:bold">${esc(organization)}</td></tr>
<tr><td style="padding:28px"><h1 style="margin:0 0 16px;font-size:24px;line-height:30px;color:#2e1016">${esc(copy.heading)}</h1>
<p style="margin:0 0 10px;font-size:16px;line-height:24px">Hello ${esc(name)},</p><p style="margin:0 0 22px;font-size:16px;line-height:24px">${esc(copy.intro)}</p>
${facts.length?`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#fbf5e4;border-radius:12px;margin:0 0 24px"><tr><td style="padding:18px 20px">${title?`<p style="margin:0 0 10px;font-size:18px;line-height:24px;font-weight:bold;color:#7a1230">${esc(title)}</p>`:""}${facts.map(([k,v])=>`<p style="margin:0 0 8px;font-size:15px;line-height:22px;word-break:break-word"><span style="color:#6b5a48">${esc(k)}</span><br><strong>${/^https:\/\//.test(v)?`<a href="${esc(v)}" style="color:#1f4fae">${esc(v)}</a>`:esc(v)}</strong></p>`).join("")}</td></tr></table>`:""}
${choices.length?`<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td style="padding:0 0 10px">${button(choices[0][1],choices[0][0],"#1f4fae","#ffffff","#1f4fae")}</td></tr><tr><td style="padding:0 0 10px">${button(choices[2][1],choices[2][0],"#ffffff","#1f4fae","#1f4fae")}</td></tr><tr><td style="padding:0 0 20px">${button(choices[1][1],choices[1][0],"#ffffff","#7a1230","#c9b48c")}</td></tr></table><p style="margin:0 0 14px;font-size:13px;line-height:19px;color:#6b5a48">${esc(note)}</p>`:""}
${kind==="event_update"&&!speaker||kind==="cancellation"&&!speaker?`<p style="margin:0 0 20px;font-size:15px"><a href="${esc(site)}/events" style="color:#1f4fae;font-weight:bold">Open the event portal</a></p>`:""}
<p style="margin:0;font-size:13px;line-height:19px;color:#6b5a48">${esc(footer)}</p></td></tr></table></td></tr></table></body></html>`;
 return {subject:copy.subject,text,html};
}
