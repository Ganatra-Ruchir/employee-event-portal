"use client";
import dynamic from "next/dynamic";
import {useState} from "react";
import {previewActor,seedPreview} from "@/lib/v3-preview";
import {canManageScope} from "@/lib/v3-permissions";
import {ArrowLeft,Check,Plus,Search,Trash2} from "lucide-react";
import type {Person,PortalData} from "@/lib/portal-model";
import {attendanceEvents,attendanceRoster,employeeId,saveEventAttendance,type AttendanceRow,type WalkInInput} from "@/lib/event-attendance";
import AttendanceEventCard from "@/components/attendance-event-card";
const CertificateTemplateEditor=dynamic(()=>import("@/components/certificate-template-editor"));
type Props={initialEventId?:string;user:Person;data:PortalData;now:number;onSave:(data:PortalData)=>boolean};
export default function EventAttendance(props:Props){
 const {user,data,now}=props;
 const [eventId,setEventId]=useState(props.initialEventId||""),[query,setQuery]=useState("");
 const events=attendanceEvents(user,data,now);
 if(eventId&&events.some(e=>e.id===eventId))return <AttendanceSheet key={eventId} {...props} eventId={eventId} onBack={()=>{setEventId("");window.history.replaceState(null,"","/attendance");}}/>;
 const visible=events.filter(e=>[e.title,e.location,e.category].join(" ").toLowerCase().includes(query.trim().toLowerCase()));
 return <section className="ep-panel v3-workspace cc-attendance att-visual-page">
  <div className="att-visual-heading"><div><div className="ed-eyebrow">DAILY OPERATIONS</div><h2>Event attendance</h2><p className="ep-hint">Choose an event to view or record attendance.</p></div><label className="cc-att-search"><Search size={17}/><input aria-label="Search events" type="search" placeholder="Search events" value={query} onChange={e=>setQuery(e.target.value)}/></label></div>
  <div className="att-visual-grid">{visible.map(e=>{const roster=attendanceRoster(user,data,e.id);return <AttendanceEventCard key={e.id} event={e} now={now} registered={roster.rows.length} present={roster.rows.filter(r=>r.status==="present").length} submitted={roster.rows.length>0&&roster.rows.every(r=>r.status!=="unmarked")} onOpen={()=>setEventId(e.id)}/>;})}{!visible.length&&<p className="ep-hint">No matching published events.</p>}</div>
 </section>;
}

function AttendanceSheet({user,data,now,onSave,eventId,onBack}:Props&{eventId:string;onBack:()=>void}){
 const roster=attendanceRoster(user,data,eventId);
 const [rows,setRows]=useState<AttendanceRow[]>(()=>roster.rows.map(({userId,status,minutes,contribution})=>({userId,status,minutes,contribution})));
 const [extras,setExtras]=useState<WalkInInput[]>(()=>roster.extras.map(({employeeId,phone})=>({employeeId,phone})));
 const [search,setSearch]=useState(""),[error,setError]=useState(""),[saved,setSaved]=useState(false),[dirty,setDirty]=useState(false);
 const [draftId,setDraftId]=useState(""),[draftPhone,setDraftPhone]=useState(""),[employeeQuery,setEmployeeQuery]=useState("");
 const [attendanceSubmitted,setAttendanceSubmitted]=useState(()=>roster.extras.length>0||roster.rows.some(r=>r.status!=="unmarked"));
 const readOnly=Date.parse(roster.event.startsAt)>now;
 const present=rows.filter(r=>r.status==="present").length,absent=rows.filter(r=>r.status==="absent").length,unmarked=rows.length-present-absent;
 const visible=roster.rows.filter(r=>[r.person.fullName,employeeId(r.person),r.person.department].join(" ").toLowerCase().includes(search.trim().toLowerCase()));
 const preview=seedPreview(data),actor=previewActor(user,preview);
 const registeredIds=new Set(preview.registrations.filter(r=>r.eventId===eventId&&r.status==="going").map(r=>r.userId));
 const extraIds=new Set(extras.map(x=>x.employeeId.toUpperCase()));
 const extraPersonIds=new Set((preview.v3?.walkIns||[]).filter(x=>x.eventId===eventId&&x.userId).map(x=>x.userId));
 const candidates=preview.users.filter(p=>p.role==="employee"&&p.status==="active"&&p.companyId===roster.event.companyId&&!registeredIds.has(p.id)&&!extraIds.has(employeeId(p).toUpperCase())&&!extraPersonIds.has(p.id)&&preview.v3?.members.some(m=>m.user_id===p.id&&m.level==="employee"&&canManageScope(actor,m)));
 const searchMatches=employeeQuery.trim()&&!draftId?candidates.filter(p=>[p.fullName,employeeId(p),p.department,p.email].join(" ").toLowerCase().includes(employeeQuery.trim().toLowerCase())).slice(0,8):[];
 function change(id:string,patch:Partial<AttendanceRow>){setRows(prev=>prev.map(r=>r.userId===id?{...r,...patch}:r));setDirty(true);setSaved(false);setError("");setAttendanceSubmitted(false);}
 function addExtra(){
  const employeeNumber=draftId.trim().toUpperCase(),phone=draftPhone.trim();
  if(!candidates.some(p=>employeeId(p).toUpperCase()===employeeNumber)){setError("Select an existing company employee from search results.");return;}
  if(!employeeNumber||!phone){setError("Enter both employee ID and phone number.");return;}
  const next=[...extras,{employeeId:employeeNumber,phone}];
  try{const finalRows=rows.map(r=>({...r,status:r.status==="present"?"present" as const:"absent" as const}));const updated=saveEventAttendance(user,data,eventId,finalRows,next);if(!onSave(updated))throw Error("Unable to save extra attendee.");setExtras(next);setDraftId("");setDraftPhone("");setEmployeeQuery("");setError("");setDirty(false);setSaved(true);}catch(e){setError(e instanceof Error?e.message:"Cannot add attendee.");}
 }
 function save(){
  setError("");setSaved(false);
  try{if(draftId.trim()||draftPhone.trim())throw Error("Add or clear the unfinished extra attendee before saving.");
   const finalRows=rows.map(r=>({...r,status:r.status==="present"?"present" as const:"absent" as const}));
   const next=saveEventAttendance(user,data,eventId,finalRows,extras);
   if(!onSave(next))throw Error("Attendance could not be saved in this browser.");
   const updated=attendanceRoster(user,next,eventId);setExtras(updated.extras.map(({employeeId,phone})=>({employeeId,phone})));setSaved(true);setDirty(false);setAttendanceSubmitted(true);
  }catch(e){setError(e instanceof Error?e.message:"Could not save attendance.");}
 }
 return <section className="ep-panel v3-workspace cc-attendance">
  <button type="button" className="ep-back" onClick={()=>{if((!dirty&&!draftId&&!draftPhone)||window.confirm("Discard unsaved attendance changes?"))onBack();}}><ArrowLeft size={16}/> Back to attendance</button>
  <div><div className="ed-eyebrow">EVENT ATTENDANCE</div><h2>{roster.event.title}</h2><p className="ep-hint">{new Date(roster.event.startsAt).toLocaleString("en-IN")} · {roster.event.location||"Online"}</p></div>
  <div className="v3-metrics cc-att-metrics">{[{label:"Registered",value:rows.length},{label:"Registered present",value:present},{label:"Marked absent",value:absent},{label:"Not marked",value:unmarked},{label:"Extra attendees",value:extras.length},{label:"Total present",value:present+extras.length}].map(m=><div key={m.label}><strong>{m.value}</strong><span>{m.label}</span></div>)}</div>
  {readOnly&&<p className="ep-info">This event has not started. The roster is available to review; attendance can be marked after the event begins.</p>}
  {roster.event.countryCode===actor.scope?.country_code&&<CertificateTemplateEditor key={eventId} eventId={eventId} remote={false} previewEligible={Date.parse(roster.event.endsAt)<=now?data.registrations.filter(r=>r.eventId===eventId&&r.status==="going"&&data.v3?.attendanceMarks?.some(a=>a.eventId===eventId&&a.userId===r.userId&&a.status==="present")&&data.v3?.contributions.some(a=>a.event_id===eventId&&a.user_id===r.userId)).length:0}/>}
  <div className="cc-att-head"><h3>Registered employees</h3><label className="cc-att-search"><Search size={16}/><input type="search" aria-label="Search registered employees" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search name or employee ID"/></label></div>
  <div className="ep-table-scroll cc-att-table"><table><thead><tr><th>Employee</th><th>Employee ID</th><th>Present ✓</th><th>Contribution (optional)</th></tr></thead><tbody>{visible.map(({person,userId})=>{
   const row=rows.find(r=>r.userId===userId)!;
   return <tr key={userId}><td><strong>{person.fullName}</strong><small>{person.department}</small></td><td>{employeeId(person)}</td><td><input type="checkbox" aria-label={"Present: "+person.fullName} disabled={readOnly} checked={row.status==="present"} onChange={e=>change(userId,{status:e.target.checked?"present":"absent"})} style={{width:20,height:20,accentColor:"var(--elixir-green-dark)",cursor:"pointer"}}/></td><td>{row.status==="present"?<details className="cc-att-contribution"><summary>{row.minutes||row.contribution?"Edit contribution":"Add contribution"}</summary><label>Volunteer minutes<input disabled={readOnly} type="number" min={0} max={10080} step={1} value={row.minutes} onChange={e=>change(userId,{minutes:e.target.value})}/></label><label>Contribution<textarea disabled={readOnly} maxLength={1000} value={row.contribution} onChange={e=>change(userId,{contribution:e.target.value})}/></label></details>:<span className="ep-hint">—</span>}</td></tr>
  })}</tbody></table>{!visible.length&&<p className="ep-hint">{rows.length?"No matching employees.":"No confirmed registrations for this event."}</p>}</div>
  {attendanceSubmitted&&<div className="cc-att-extras"><h3>Extra attendees (walk-ins)</h3><p className="ep-hint">Add employees who attended without a confirmed registration. They count as present automatically.</p>
   {extras.length>0&&<div className="ep-table-scroll"><table><thead><tr><th>Employee ID</th><th>Phone number</th><th>Action</th></tr></thead><tbody>{extras.map((x,i)=><tr key={x.employeeId}><td>{x.employeeId}</td><td>{x.phone}</td><td><button type="button" className="ep-button secondary" aria-label={"Remove "+x.employeeId} disabled={readOnly} onClick={()=>{setExtras(prev=>prev.filter((_,j)=>j!==i));setDirty(true);setSaved(false);setError("");}}><Trash2 size={15}/> Remove</button></td></tr>)}</tbody></table></div>}
   <div className="cc-att-add"><div className="cc-employee-picker"><label>Search existing company employee<input type="search" disabled={readOnly} value={employeeQuery} onChange={e=>{setEmployeeQuery(e.target.value);setDraftId("");setDraftPhone("");setError("");}} placeholder="Search by name or employee ID" aria-label="Search existing company employees" autoComplete="off"/></label>{searchMatches.length>0&&<div className="cc-employee-results" role="listbox" aria-label="Matching employees">{searchMatches.map(p=><button type="button" role="option" aria-selected={draftId===employeeId(p)} key={p.id} onClick={()=>{setDraftId(employeeId(p));setEmployeeQuery(p.fullName+" · "+employeeId(p));setDraftPhone(p.phone||"");setError("");}}><strong>{p.fullName}</strong><small>{employeeId(p)} · {p.department||"Employee"}</small></button>)}</div>}{employeeQuery.trim()&&!draftId&&!searchMatches.length&&<small className="ep-hint">No eligible employees found. Registered or already added employees are excluded.</small>}{draftId&&<small className="ep-hint">Selected employee: {draftId}</small>}</div><label>Phone number<input disabled={readOnly||!draftId} type="tel" value={draftPhone} maxLength={25} onChange={e=>setDraftPhone(e.target.value)} placeholder="+91 …"/></label><button type="button" className="ep-button secondary" disabled={readOnly||!draftId||!draftPhone.trim()} onClick={addExtra}><Plus size={16}/> Add extra attendee</button></div>
  </div>}
  {error&&<p className="ep-error" role="alert">{error}</p>}{saved&&<p className="ep-success" role="status"><Check size={16}/> Attendance saved. {present+extras.length} total present.</p>}
  <div className="cc-att-submit"><span className="ep-hint">{"Checked = present, unchecked = absent. Submit attendance before adding extra attendees."}</span><button className="ep-button primary" type="button" disabled={readOnly} onClick={save}>{attendanceSubmitted?"Update attendance":"Submit attendance"}</button></div>
 </section>;
}
