"use client";
import {useEffect, useRef, useState} from "react";
import Image from "next/image";
import {ArrowLeft} from "lucide-react";
import {activeRegistrations, validateEvent, scheduleIssue, MAX_DESCRIPTION, CATEGORIES, toInput} from "@/lib/portal-model";
import type {EventFormat, EventStatus, PortalData, PortalEvent} from "@/lib/portal-model";
import {SDG_NAMES, eventGoal} from "@/lib/insights/employee-impact";
import {useConfirm} from "@/components/ui/confirm-dialog";
import {Action, Chip, FormRow} from "@/components/ui/form-controls";
import {AdditionalFeatures} from "@/features/speakers/additional-features";
import {useUnsaved} from "@/lib/client/unsaved";
import {emailOk} from "@/lib/people/location-validation";

export function EventEditor({event,data,now,onSave,onBack}:{event:PortalEvent;data:PortalData;now:number;onSave:(event:PortalEvent)=>Promise<string|null>;onBack:()=>void}){
  const [form,setForm]=useState<PortalEvent>({...event}),[saved,setSaved]=useState<PortalEvent>(event),[inviteNote,setInviteNote]=useState("");
  const [error,setError]=useState(""),[busy,setBusy]=useState(false),[uploading,setUploading]=useState(false),[photoBusy,setPhotoBusy]=useState(false);
  const [advanced,setAdvanced]=useState(!event.contactEmail),errorRef=useRef<HTMLDivElement>(null);
  const confirm=useConfirm(),isNew=!data.events.some(e=>e.id===event.id);
  const published=!isNew&&event.status==="published",started=published&&Date.parse(event.startsAt)<=now;
  const dirty=JSON.stringify(form)!==JSON.stringify(saved),booked=activeRegistrations(event.id,data).length;
  useUnsaved(dirty);
  // The browser can't point at a field inside a closed section, so open the sections first and then ask it again.
  const blockedField=useRef<HTMLInputElement|null>(null);
  function showInvalid(e:React.FormEvent<HTMLFormElement>){
   const field=e.target as HTMLInputElement;if(blockedField.current||field.offsetParent)return;
   blockedField.current=field;setAdvanced(true);window.setTimeout(()=>{blockedField.current=null;if(field.offsetParent)field.reportValidity();},50);
  }
  const update=<K extends keyof PortalEvent>(key:K,value:PortalEvent[K])=>setForm(old=>({...old,[key]:value}));
  // Speaker emails are kept apart from the event, so load them separately for managers.
  const loadInvites=!isNew&&Boolean(event.speakers?.length),eventId=event.id;
  useEffect(()=>{
   if(!loadInvites)return;
   const stop=new AbortController();
   fetch("/api/speaker-invitations?eventId="+encodeURIComponent(eventId),{cache:"no-store",signal:stop.signal}).then(async r=>{
    if(r.status===503)return;
    if(!r.ok)throw Error();
    const {rows}=await r.json() as {rows:{speakerId:string;email:string;send:boolean}[]};
    const add=(e:PortalEvent):PortalEvent=>({...e,speakers:e.speakers?.map(s=>{const row=rows.find(x=>x.speakerId===s.id);return row&&s.invitationEmail===undefined?{...s,invitationEmail:row.email,sendInvitation:row.send}:s;})});
    setForm(add);setSaved(add);
   }).catch(()=>{if(!stop.signal.aborted)setInviteNote("Saved speaker email addresses could not be loaded. They are kept as they are unless you type a new one.");});
   return ()=>stop.abort();
  },[loadInvites,eventId]);
  const fail=(message:string)=>{setError(message);requestAnimationFrame(()=>errorRef.current?.focus());};
  async function leave(){if(busy||uploading)return;if(dirty&&!(await confirm({title:"Discard unsaved changes?",message:"Your event changes have not been saved.",confirmLabel:"Discard changes",danger:true})).confirmed)return;onBack();}
  const [nowInput]=useState(()=>toInput(new Date(Date.now()+60_000).toISOString()));
  function dateChange(key:"startsAt"|"endsAt"|"deadline",value:string){const ms=Date.parse(value);update(key,Number.isFinite(ms)?new Date(ms).toISOString():"");}
  async function uploadBanner(file?:File){
   if(!file||busy||uploading)return;setError("");
   if(!["image/jpeg","image/png","image/webp"].includes(file.type)||file.size>5*1024*1024){fail("Choose a JPG, PNG or WebP image up to 5 MB.");return;}
   setUploading(true);
   try{const image=await createImageBitmap(file);try{const canvas=document.createElement("canvas");canvas.width=1200;canvas.height=675;const ctx=canvas.getContext("2d");if(!ctx)throw Error("Image processor unavailable");const scale=Math.max(1200/image.width,675/image.height),w=image.width*scale,h=image.height*scale;ctx.drawImage(image,(1200-w)/2,(675-h)/2,w,h);const result=canvas.toDataURL("image/webp",.78);if(result.length>1800000)throw Error("Image is too large.");update("bannerDataUrl",result);}finally{image.close();}}catch(e){fail(e instanceof Error?e.message:"Unable to process image.");}finally{setUploading(false);}
  }
  async function submit(e:React.FormEvent<HTMLFormElement>){
    e.preventDefault();if(busy||uploading||photoBusy)return;
    const intent=(e.nativeEvent as SubmitEvent).submitter?.getAttribute("value");
    const status:EventStatus=published||intent==="published"?"published":"draft";
    const start=new Date(form.startsAt),end=new Date(form.endsAt),deadline=form.deadline?new Date(form.deadline):null;
    if(!Number.isFinite(start.getTime())||!Number.isFinite(end.getTime())||deadline&&!Number.isFinite(deadline.getTime())){fail("Enter valid dates and times.");return;}
    if(end<=start){fail("End time must be after start time.");return;}
    if(deadline&&deadline>start){setAdvanced(true);fail("Registration deadline must be before the event starts.");return;}
    if((isNew||start.getTime()!==Date.parse(event.startsAt))&&start.getTime()<=Date.now()){fail("Start time must be in the future.");return;}
    if(started&&(start.getTime()!==Date.parse(event.startsAt)||end.getTime()!==Date.parse(event.endsAt))){fail("An event that has started cannot change its dates.");return;}
    if(status==="published"&&!published&&start.getTime()<=Date.now()){fail("Move the draft to a future date before publishing.");return;}
    if(deadline&&deadline.getTime()!==Date.parse(event.deadline)&&deadline.getTime()<=Date.now()){setAdvanced(true);fail("Registration deadline must be in the future.");return;}
    const next:PortalEvent={...form,status,title:form.title.trim(),description:form.description.trim(),location:form.format==="online"?"":form.location.trim(),onlineLink:form.format==="in_person"?"":form.onlineLink.trim(),contactEmail:form.contactEmail.trim(),summary:form.description.trim().replace(/\s+/g," ").slice(0,180).toWellFormed().replace(/\uFFFD$/,""),bannerAlt:form.title.trim()+" event banner",startsAt:start.toISOString(),endsAt:end.toISOString(),deadline:deadline?deadline.toISOString():""};
    const issue=(start.getTime()!==Date.parse(event.startsAt)||end.getTime()!==Date.parse(event.endsAt)?scheduleIssue(next.startsAt,next.endsAt):null)||validateEvent(next,data);if(issue){if(!emailOk(next.contactEmail))setAdvanced(true);fail(issue);return;}
    setBusy(true);setError("");try{const failure=await onSave(next);if(failure)fail(failure);}catch{fail("Unable to save event. Try again.");}finally{setBusy(false);}
  }
  return <div className="evs-compact-event-editor">
   <div className="evs-editor-head"><button className="ep-back" type="button" disabled={busy||uploading} onClick={()=>void leave()}><ArrowLeft size={16}/> Back</button><div><h1>{isNew?"Create event":"Edit event"}</h1><span className="ep-hint">{isNew?"Event setup":event.title}</span></div>{!isNew&&<Chip tone={published?"green":"neutral"}>{published?"Published":"Draft"}</Chip>}</div>
   <form className="ep-panel ep-form evs-event-form" onSubmit={submit} onInvalidCapture={showInvalid}>
    <fieldset disabled={busy||uploading} className="evs-event-fields">
     <section className="evs-event-form-section"><h2>Event details</h2>
      <FormRow label="Event title"><input required minLength={3} maxLength={160} placeholder="e.g. Community tree planting" value={form.title} onChange={e=>update("title",e.target.value)}/></FormRow>
      <FormRow label="Description"><textarea required rows={3} maxLength={MAX_DESCRIPTION} placeholder="What will volunteers do?" value={form.description} onChange={e=>update("description",e.target.value)}/></FormRow>
      <div className="evs-event-form-grid">
       <FormRow label="Category"><select value={form.category} onChange={e=>update("category",e.target.value)}>{CATEGORIES.map(x=><option key={x}>{x}</option>)}</select></FormRow>
       <FormRow label="Format"><select value={form.format} onChange={e=>update("format",e.target.value as EventFormat)}><option value="in_person">In person</option><option value="online">Online</option><option value="hybrid">Hybrid</option></select></FormRow>
      </div>
      {form.format!=="online"&&<FormRow label="Venue or address"><input required maxLength={300} placeholder="Location" value={form.location} onChange={e=>update("location",e.target.value)}/></FormRow>}
      {form.format!=="in_person"&&<FormRow label="Meeting link"><input type="url" required value={form.onlineLink} onChange={e=>update("onlineLink",e.target.value)} placeholder="https://…"/></FormRow>}
     </section>
     <section className="evs-event-form-section"><div className="evs-event-section-head"><h2>Schedule & capacity</h2><small>Local time</small></div>
      <div className="evs-event-form-grid">
       <FormRow label="Starts"><input required disabled={started} type="datetime-local" min={isNew?nowInput:undefined} value={toInput(form.startsAt)} onChange={e=>dateChange("startsAt",e.target.value)}/></FormRow>
       <FormRow label="Ends"><input required disabled={started} type="datetime-local" value={toInput(form.endsAt)} onChange={e=>dateChange("endsAt",e.target.value)}/></FormRow>
      </div>
      <FormRow label="Maximum participants"><input required min={Math.max(1,booked)} max={100000} type="number" step={1} value={form.capacity} onChange={e=>update("capacity",Number(e.target.value))}/></FormRow>
      {booked>0&&<small className="ep-hint">{booked} already registered</small>}
      {started&&<small className="ep-hint">Schedule is locked because the event has started. Other details remain editable.</small>}
      <label className="ep-check"><input type="checkbox" checked={form.waitlistEnabled!==false} onChange={e=>update("waitlistEnabled",e.target.checked)}/> Allow waitlist</label>
     </section>
     <details className="evs-event-advanced" open={advanced} onToggle={e=>setAdvanced(e.currentTarget.open)}><summary>Optional settings <span>Banner, SDG, deadline, contact, speakers</span></summary>
      <div className="evs-event-advanced-body"><div className="evs-event-form-grid">
       <FormRow label="Registration deadline"><input type="datetime-local" value={toInput(form.deadline)} onChange={e=>dateChange("deadline",e.target.value)}/></FormRow>
       <FormRow label="Primary SDG"><select value={eventGoal(form)||0} onChange={e=>update("primarySdg",Number(e.target.value))}><option value={0}>Not assigned</option>{SDG_NAMES.map((name,i)=><option key={i} value={i+1}>SDG {i+1} — {name}</option>)}</select></FormRow>
       <FormRow label="Organiser email"><input type="email" value={form.contactEmail} maxLength={254} onChange={e=>update("contactEmail",e.target.value)}/></FormRow>
       <FormRow label="Event banner (up to 5 MB)"><input type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>{void uploadBanner(e.target.files?.[0]);e.target.value="";}}/></FormRow>
      </div>{form.bannerDataUrl&&<div className="evs-event-banner"><Image src={form.bannerDataUrl} width={280} height={158} unoptimized alt="Event banner preview"/><Action kind="secondary" onClick={()=>update("bannerDataUrl","")}>Remove banner</Action></div>}</div>
     {inviteNote&&<p className="ep-hint" role="status">{inviteNote}</p>}
     <AdditionalFeatures speakers={form.speakers||[]} onPhotoBusy={setPhotoBusy} onChange={change=>setForm(old=>({...old,speakers:typeof change==="function"?change(old.speakers||[]):change}))}/>
     </details>
    </fieldset>
    {error&&<div className="ep-error" role="alert" ref={errorRef} tabIndex={-1}>{error}</div>}
    <div className="evs-event-form-footer"><button type="button" className="ep-button secondary" disabled={busy||uploading} onClick={()=>void leave()}>Cancel</button><div>{published?<button type="submit" value="published" className="ep-button primary" disabled={busy||uploading||photoBusy}>{busy?"Saving…":"Save changes"}</button>:<><button type="submit" value="draft" className="ep-button secondary" disabled={busy||uploading||photoBusy}>{busy?"Saving…":"Save draft"}</button><button type="submit" value="published" className="ep-button primary" disabled={busy||uploading||photoBusy}>Publish event</button></>}</div></div>
   </form>
  </div>;
}
