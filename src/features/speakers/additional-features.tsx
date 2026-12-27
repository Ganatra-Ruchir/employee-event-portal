"use client";
import {useState} from "react";
import {SpeakerEditor} from "@/features/events/speaker-editor";
import type {SpeakerChange} from "@/features/events/speaker-editor";
import type {Speaker} from "@/lib/portal-model";
export function AdditionalFeatures({speakers,onChange,onPhotoBusy}:{speakers:Speaker[];onChange:SpeakerChange;onPhotoBusy:(busy:boolean)=>void}){
 const [open,setOpen]=useState(speakers.length>0);
 return <section className="evs-event-form-section" onInvalidCapture={()=>setOpen(true)}><h2>Additional features</h2><button type="button" className="ep-button secondary" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>{open?"Hide speaker settings":"Add / manage speakers"}{speakers.length?` (${speakers.length})`:""}</button><p className="ep-hint">Optional. Events without speakers need no additional details.</p><div hidden={!open}><SpeakerEditor speakers={speakers} onChange={onChange} onPhotoBusy={onPhotoBusy}/></div></section>;
}
