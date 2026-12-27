"use client";
import {useEffect,useRef} from "react";
const format=(n:number)=>n.toLocaleString("en-IN",{maximumFractionDigits:2});
/** Counts up once when it appears. The real value is always in the HTML, and reduced-motion users never see it move. */
export function CountUp({value}:{value:number}){
 const ref=useRef<HTMLSpanElement>(null);
 useEffect(()=>{
  const node=ref.current;
  if(node)node.textContent=format(value);
  if(!node||!Number.isFinite(value)||value<=0||window.matchMedia("(prefers-reduced-motion: reduce)").matches)return;
  let frame=0;const start=performance.now(),whole=Number.isInteger(value);
  const step=(t:number)=>{
   const p=Math.min(1,(t-start)/700),n=value*(1-Math.pow(1-p,3));
   node.textContent=format(p===1?value:whole?Math.round(n):Number(n.toFixed(1)));
   if(p<1)frame=requestAnimationFrame(step);
  };
  frame=requestAnimationFrame(step);
  return()=>{cancelAnimationFrame(frame);};
 },[value]);
 return <span ref={ref}>{format(value)}</span>;
}
