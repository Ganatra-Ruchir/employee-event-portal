"use client";
import {useEffect,useId} from "react";
const forms=new Set<string>();
/** True while any open form has edits that aren't saved. */
export const hasUnsaved=()=>forms.size>0;
const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();};
/** Marks a form as edited, so menus, the Back button and closing the tab ask before throwing the edits away. */
export function useUnsaved(dirty:boolean){
 const id=useId();
 useEffect(()=>{
  if(!dirty)return;
  if(!forms.size)window.addEventListener("beforeunload",warn);
  forms.add(id);
  return()=>{forms.delete(id);if(!forms.size)window.removeEventListener("beforeunload",warn);};
 },[dirty,id]);
}
