"use client";
import {useEffect,useState} from "react";
import {Smartphone} from "lucide-react";
type InstallEvent=Event&{prompt:()=>Promise<void>;userChoice:Promise<{outcome:string}>};
export default function InstallApp(){
 const [prompt,setPrompt]=useState<InstallEvent|null>(null),[installed,setInstalled]=useState(false),[expanded,setExpanded]=useState(false);
 useEffect(()=>{const onPrompt=(event:Event)=>{event.preventDefault();setPrompt(event as InstallEvent);};const onInstall=()=>{setInstalled(true);setPrompt(null);};window.addEventListener("beforeinstallprompt",onPrompt);window.addEventListener("appinstalled",onInstall);const timer=setTimeout(()=>setInstalled(window.matchMedia("(display-mode: standalone)").matches||Boolean((navigator as Navigator&{standalone?:boolean}).standalone)),0);return()=>{clearTimeout(timer);window.removeEventListener("beforeinstallprompt",onPrompt);window.removeEventListener("appinstalled",onInstall);};},[]);
 if(installed)return null;
 return <section className="evd-card"><h3><Smartphone size={18}/> Install EVS</h3><p>Open EVS directly from your home screen. An internet connection is required.</p><button className="evd-small-button" onClick={async()=>{if(prompt){try{await prompt.prompt();const result=await prompt.userChoice;if(result.outcome==="accepted")setInstalled(true);}finally{setPrompt(null);}}else setExpanded(v=>!v);}}>{prompt?"Install app":expanded?"Hide instructions":"Installation instructions"}</button>{expanded&&<p>On Android or desktop, use the browser menu and choose Install app or Add to home screen. On iPhone, open in Safari, tap Share and choose Add to Home Screen. Availability depends on your browser.</p>}</section>;
}
