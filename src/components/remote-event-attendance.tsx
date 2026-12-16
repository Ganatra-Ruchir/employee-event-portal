"use client";
import {useState} from "react";
import {ArrowLeft,Check,Plus,Search} from "lucide-react";
import type {Person,PortalData} from "@/lib/portal-model";
import {employeeId} from "@/lib/event-attendance";
import AttendanceEventCard from "@/components/attendance-event-card";
type Mark={event_id:string;user_id:string;status:string};
type Extra={event_id:string;employee_id:string;phone:string};
type Props={user:Person;data:PortalData;now:number;scope:{organization_id?:string;country_code?:string;state_id?:string}|null;members:Record<string,unknown>[];marks:Mark[];extras:Extra[];submissions:{event_id:string}[];onRefresh:()=>Promise<void>};
export default function RemoteEventAttendance({user,data,now,scope,members,marks,extras,submissions,onRefresh}:Props){
 const [eventId,setEventId]=useState(""),[search,setSearch]=useState(""),[checks,setChecks]=useState<Record<string,boolean>>({}),[submitted,setSubmitted]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(""),[message,setMessage]=useState("");
 const [extraId,setExtraId]=useState(""),[phone,setPhone]=useState(""),[employeeQuery,setEmployeeQuery]=useState("");
 const companyEvents=data.events.filter(e=>e.companyId===user.companyId&&e.status==="published"&&(!scope?.state_id||e.stateId===scope.state_id)).sort((a,b)=>Date.parse(b.startsAt)-Date.parse(a.startsAt));
 const event=companyEvents.find(e=>e.id===eventId);
 const scopedIds=new Set(members.filter(m=>m.level==="employee").map(m=>String(m.user_id)));
 const roster=event?data.registrations.filter(r=>r.eventId===event.id&&r.status==="going"&&scopedIds.has(r.userId)).map(r=>({id:r.userId,person:data.users.find(p=>p.id===r.userId)})).filter((r):r is {id:string;person:Person}=>Boolean(r.person)):[];
 const existing=marks.filter(m=>m.event_id===eventId);
 const present=roster.filter(r=>(checks[r.id]??existing.find(m=>m.user_id===r.id)?.status==="present")).length;
 const extrasForEvent=extras.filter(x=>x.event_id===eventId);
 const registeredIds=new Set(data.registrations.filter(r=>r.eventId===eventId&&r.status==="going").map(r=>r.userId));
 const extraIds=new Set(extrasForEvent.map(x=>x.employee_id.toUpperCase()));
 const employees=data.users.filter(p=>p.role==="employee"&&p.status==="active"&&p.companyId===user.companyId&&scopedIds.has(p.id)&&!registeredIds.has(p.id)&&!extraIds.has(employeeId(p).toUpperCase()));
 const employeeMatches=employeeQuery.trim()?employees.filter(p=>[p.fullName,employeeId(p),p.department,p.email].join(" ").toLowerCase().includes(employeeQuery.trim().toLowerCase())).slice(0,8):[];
 function open(id:string){setEventId(id);setChecks({});setSubmitted(submissions.some(m=>m.event_id===id));setError("");setMessage("");setSearch("");}
 async function send(action:string,fields:Record<string,unknown>){
  const r=await fetch("/api/v3",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action,organization_id:scope?.organization_id,country_code:scope?.country_code,state_id:scope?.state_id,event_id:eventId,...fields})});
  const j=await r.json();if(!r.ok)throw Error(j.error||"Unable to save");return j;
 }
 async function submit(){if(!event)return;setBusy(true);setError("");setMessage("");try{
  await send("attendanceSubmit",{rows:roster.map(r=>({user_id:r.id,present:checks[r.id]??existing.find(m=>m.user_id===r.id)?.status==="present"}))});
  setSubmitted(true);setChecks({});await onRefresh();setMessage("Attendance submitted. You can now add extra employees.");
 }catch(e){setError(e instanceof Error?e.message:"Could not submit attendance");}finally{setBusy(false);}}
 async function addExtra(){setBusy(true);setError("");setMessage("");try{
  if(!employees.some(p=>employeeId(p).toUpperCase()===extraId.trim().toUpperCase()))throw Error("Select an existing company employee from search results.");
  await send("attendanceExtra",{employee_id:extraId.trim(),phone:phone.trim()});
  setExtraId("");setEmployeeQuery("");setPhone("");await onRefresh();setMessage("Extra attendee added.");
 }catch(e){setError(e instanceof Error?e.message:"Could not add attendee");}finally{setBusy(false);}}
 if(!event){const visible=companyEvents.filter(e=>[e.title,e.location,e.category].join(" ").toLowerCase().includes(search.trim().toLowerCase()));return <section className="ep-panel cc-attendance att-visual-page"><div className="att-visual-heading"><div><div className="ed-eyebrow">DAILY OPERATIONS</div><h2>Event attendance</h2><p className="ep-hint">Choose an event to view or record attendance.</p></div><label className="cc-att-search"><Search size={16}/><input type="search" placeholder="Search events" aria-label="Search events" value={search} onChange={e=>setSearch(e.target.value)}/></label></div><div className="att-visual-grid">{visible.map(e=>{const ids=new Set(data.registrations.filter(r=>r.eventId===e.id&&r.status==="going"&&scopedIds.has(r.userId)).map(r=>r.userId));return <AttendanceEventCard key={e.id} event={e} now={now} registered={ids.size} present={marks.filter(m=>m.event_id===e.id&&m.status==="present"&&ids.has(m.user_id)).length} submitted={submissions.some(m=>m.event_id===e.id)} onOpen={()=>open(e.id)}/>;})}{!visible.length&&<p className="ep-hint">No matching published events.</p>}</div></section>;}
 const readOnly=Date.parse(event.startsAt)>now;
 return <section className="ep-panel cc-attendance"><button className="ep-back" type="button" onClick={()=>setEventId("")}><ArrowLeft size={16}/> Back to events</button><div className="ed-eyebrow">EVENT ATTENDANCE</div><h2>{event.title}</h2><p className="ep-hint">{new Date(event.startsAt).toLocaleString("en-IN")} · {event.location||"Online"}</p><div className="v3-metrics cc-att-metrics"><div><strong>{roster.length}</strong><span>Registered employees</span></div><div><strong>{present}</strong><span>Present</span></div><div><strong>{roster.length-present}</strong><span>Absent</span></div><div><strong>{extrasForEvent.length}</strong><span>Extra attendees</span></div></div>
 <div className="cc-att-head"><h3>Registered participants</h3><label className="cc-att-search"><Search size={16}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search employee" aria-label="Search employees"/></label></div>
 <div className="ep-table-scroll cc-att-table"><table><thead><tr><th>Employee name</th><th>Employee ID</th><th style={{textAlign:"right"}}>Present ✓</th></tr></thead><tbody>{roster.filter(r=>[r.person.fullName,r.person.id,r.person.department].join(" ").toLowerCase().includes(search.toLowerCase())).map(r=><tr key={r.id}><td><strong>{r.person.fullName}</strong><small>{r.person.department}</small></td><td>{employeeId(r.person)}</td><td style={{textAlign:"right"}}><input style={{width:21,height:21,accentColor:"var(--elixir-green-dark)"}} type="checkbox" aria-label={"Present: "+r.person.fullName} disabled={busy||readOnly} checked={checks[r.id]??existing.find(m=>m.user_id===r.id)?.status==="present"} onChange={e=>{setChecks(v=>({...v,[r.id]:e.target.checked}));setSubmitted(false);}}/></td></tr>)}</tbody></table>{!roster.length&&<p className="ep-hint">No registered employees within your assigned scope.</p>}</div>
 <div className="cc-att-submit"><span className="ep-hint">Checked = present. Unchecked = absent.</span><button className="ep-button primary" type="button" onClick={()=>void submit()} disabled={busy||readOnly}>{busy?"Submitting…":"Submit attendance"}</button></div>
 {submitted&&<div className="cc-att-extras"><h3>Add extra attendees</h3><p className="ep-hint">Employees who participated without registering. Both employee ID and phone are required.</p>{extrasForEvent.length>0&&<div className="v3-list">{extrasForEvent.map(x=><div key={x.employee_id}><strong>{x.employee_id}</strong><span>{x.phone}</span></div>)}</div>}<div className="cc-att-add"><div className="cc-employee-picker"><label>Search existing company employee<input type="search" value={employeeQuery} disabled={readOnly||busy} onChange={e=>{setEmployeeQuery(e.target.value);setExtraId("");setPhone("");}} placeholder="Search by name or employee ID" aria-label="Search existing company employees" autoComplete="off"/></label>{employeeMatches.length>0&&<div className="cc-employee-results" role="listbox" aria-label="Matching employees">{employeeMatches.map(p=>{const id=employeeId(p);return <button type="button" role="option" aria-selected={extraId===id} key={p.id} onClick={()=>{setExtraId(id);setEmployeeQuery(p.fullName+" · "+id);setPhone(p.phone||"");setError("");}}><strong>{p.fullName}</strong><small>{id} · {p.department||"Employee"}</small></button>})}</div>}{employeeQuery.trim()&&!extraId&&!employeeMatches.length&&<small className="ep-hint">No eligible employees. Registered and previously added employees are excluded.</small>}{extraId&&<small className="ep-hint">Selected employee: {extraId}</small>}</div><label>Phone<input type="tel" disabled={!extraId||busy||readOnly} value={phone} onChange={e=>setPhone(e.target.value)} placeholder="+91 …"/></label><button className="ep-button secondary" type="button" disabled={busy||readOnly||!extraId.trim()||!phone.trim()} onClick={()=>void addExtra()}><Plus size={16}/> Add extra</button></div></div>}
 {error&&<p className="ep-error" role="alert">{error}</p>}{message&&<p className="ep-success" role="status"><Check size={16}/>{message}</p>}
 </section>;
}
