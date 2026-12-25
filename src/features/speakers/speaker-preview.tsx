"use client";
import {useState} from "react";
import Image from "next/image";
import type {Speaker} from "@/lib/portal-model";
function Portrait({speaker}:{speaker:Speaker}){const [failed,setFailed]=useState(false);return speaker.photoDataUrl&&!failed?<Image src={speaker.photoDataUrl} alt="" width={34} height={34} unoptimized onError={()=>setFailed(true)}/>:<span className="evs-speaker-preview-avatar">{speaker.name.trim().split(/\s+/).slice(0,2).map(x=>x[0]).join("").toUpperCase()}</span>;}
export function SpeakerPreview({speakers}:{speakers:Speaker[]}){const speaker=speakers[0];if(!speaker)return null;return <div className="evs-speaker-preview"><Portrait key={speaker.id+speaker.photoDataUrl} speaker={speaker}/><span><strong>{speaker.name}</strong><small>{speakers.length>1?`Speaker · +${speakers.length-1} more`:"Guest speaker"}</small></span></div>;}
