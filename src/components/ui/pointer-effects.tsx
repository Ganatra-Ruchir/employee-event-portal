"use client";
import {useEffect} from "react";
import {applyMotionChoice} from "@/components/ui/motion-toggle";
const CARDS=".ed-tile,.att-visual-card,.md-company,.evb-tile,.cc-kpi,.evs-tilt",SCENES=".evs-hero,.evd-hero";
/** One listener for the whole site: cards lean towards the mouse and glow under it, hero scenes shift for depth. */
export function PointerEffects(){
 useEffect(applyMotionChoice,[]);
 useEffect(()=>{
  if(!window.matchMedia("(hover: hover) and (prefers-reduced-motion: no-preference)").matches)return;
  let frame=0,last:PointerEvent|null=null;
  const apply=()=>{
   frame=0;const target=last?.target;if(!last||!(target instanceof Element)||document.documentElement.dataset.motion==="off")return;
   for(const [selector,tilt] of [[CARDS,5],[SCENES,0]] as const){
    const node=target.closest<HTMLElement>(selector);if(!node)continue;
    const box=node.getBoundingClientRect(),x=(last.clientX-box.left)/box.width,y=(last.clientY-box.top)/box.height;
    node.style.setProperty("--mx",(x*100).toFixed(1)+"%");node.style.setProperty("--my",(y*100).toFixed(1)+"%");
    if(tilt){node.style.setProperty("--ry",((x-.5)*tilt).toFixed(2)+"deg");node.style.setProperty("--rx",((.5-y)*tilt).toFixed(2)+"deg");}
    else{node.style.setProperty("--px",(x-.5).toFixed(3));node.style.setProperty("--py",(y-.5).toFixed(3));}
   }
  };
  const move=(event:PointerEvent)=>{last=event;if(!frame)frame=requestAnimationFrame(apply);};
  document.addEventListener("pointermove",move,{passive:true});
  return()=>{document.removeEventListener("pointermove",move);cancelAnimationFrame(frame);};
 },[]);
 return null;
}
