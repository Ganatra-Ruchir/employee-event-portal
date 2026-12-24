"use client";
import {useState} from "react";
import Image from "next/image";
import type {Person} from "@/lib/portal-model";

const tones=[["#3a3a41","#ffffff"],["#2a2a30","#ff8cc4"],["#4a4a52","#ffffff"],["#232328","#ffffff"]];
const toneOf=(id:string)=>tones[[...id].reduce((n,c)=>(n*31+c.charCodeAt(0))>>>0,7)%tones.length];
export function PersonAvatar({person,size=44}:{person:Person;size?:number}){
 const [failedUrl,setFailedUrl]=useState<string|null>(null);
 const name=(person.fullName||"User").trim();
 const initials=name.split(/\s+/).slice(0,2).map(p=>p[0]||"").join("").toUpperCase();
 const avatar=person.avatarUrl,[background,color]=toneOf(person.id);
 const showImage=Boolean(avatar)&&failedUrl!==avatar;
 return <span className="user-photo" style={{"--avatar-bg":background,"--avatar-ink":color,width:size,height:size,fontSize:Math.max(10,Math.round(size*.3)),overflow:"hidden",display:"inline-flex",alignItems:"center",justifyContent:"center"} as React.CSSProperties} aria-label={name}>
   {showImage?<Image alt="" aria-hidden="true" src={avatar!} width={size} height={size} unoptimized onError={()=>setFailedUrl(avatar!)} style={{width:"100%",height:"100%",objectFit:"cover"}}/>:<span aria-hidden="true">{initials||"U"}</span>}
 </span>;
}
