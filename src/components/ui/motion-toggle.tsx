"use client";
import {useSyncExternalStore} from "react";
import {Pause,Play} from "lucide-react";
const KEY="evs-motion",EVENT="evs-motion-change";
const read=()=>{try{return localStorage.getItem(KEY)==="off";}catch{return false;}};
/** Called on every page, so the choice holds even where the switch itself isn't shown. */
export const applyMotionChoice=()=>{document.documentElement.dataset.motion=read()?"off":"on";};
const subscribe=(changed:()=>void)=>{
 const update=()=>{applyMotionChoice();changed();};
 update();window.addEventListener(EVENT,update);window.addEventListener("storage",update);
 return()=>{window.removeEventListener(EVENT,update);window.removeEventListener("storage",update);};
};
/** Lets anyone stop the moving artwork; the choice is remembered on this device. */
export function MotionToggle({role}:{role?:"menuitem"}){
 const off=useSyncExternalStore(subscribe,read,()=>false);
 return <button type="button" role={role} className="evs-motion-toggle" onClick={()=>{try{localStorage.setItem(KEY,off?"on":"off");}catch{}window.dispatchEvent(new Event(EVENT));}}>{off?<Play size={17}/>:<Pause size={17}/>} {off?"Turn animations on":"Turn animations off"}</button>;
}
