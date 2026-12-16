"use client";
import {createContext,useContext} from "react";
import {usePathname} from "next/navigation";
export type SkeletonKind="achievements"|"dashboard"|"employee"|"events"|"attendance"|"people"|"hierarchy"|"table"|"profile"|"detail"|"form"|"landing";
export const SkeletonContext=createContext<SkeletonKind>("employee");
export function Bone({width="100%",height=12,round=false}:{width?:string;height?:number;round?:boolean}){return <span aria-hidden="true" className={"evs-bone"+(round?" evs-bone-round":"")} style={{width,height}}/>;}
function Lines({count=3}:{count?:number}){return <div className="evs-sk-lines">{Array.from({length:count},(_,i)=><Bone key={i} width={i%3===0?"85%":i%3===1?"62%":"95%"} height={12}/>)}</div>;}
function Heading(){return <div className="evs-sk-heading"><Bone width="110px" height={9}/><Bone width="min(310px, 85%)" height={29}/><Bone width="min(420px, 95%)" height={12}/></div>;}
function Card({children}:{children:React.ReactNode}){return <div className="evs-sk-card">{children}</div>;}
function Kpis({count=4}:{count?:number}){return <div className="evs-sk-kpis" style={{"--sk-count":count} as React.CSSProperties}>{Array.from({length:count},(_,i)=><Card key={i}><Bone width="38%" height={25}/><Bone width="76%" height={12}/></Card>)}</div>;}
function Calendar(){return <Card><Bone width="45%" height={16}/><div className="evs-sk-calendar-head"><Bone width="26px" height={26}/><Bone width="104px"/><Bone width="26px" height={26}/></div><div className="evs-sk-days">{Array.from({length:35},(_,i)=><Bone key={i} height={28}/>)}</div><Bone width="60%" height={10}/></Card>;}
function Chart({kind="bar"}:{kind?:"bar"|"donut"}){return <Card><Bone width="58%" height={16}/>{kind==="donut"?<div className="evs-sk-donut-wrap"><div className="evs-sk-donut"/><Lines count={3}/></div>:<div className="evs-sk-chart">{[54,82,44,67,37,76].map((height,i)=><Bone key={i} width="11%" height={height+32}/>)}</div>}<Bone width="70%" height={10}/></Card>;}
function Rows({count=3,photo=false}:{count?:number;photo?:boolean}){return <Card><Bone width="45%" height={16}/>{Array.from({length:count},(_,i)=><div className="evs-sk-row" key={i}>{photo&&<Bone width="64px" height={52}/>}<Lines count={2}/><Bone width="62px" height={24}/></div>)}</Card>;}
function Tiles({count=3,attendance=false}:{count?:number;attendance?:boolean}){return <div className={attendance?"evs-sk-att-grid":"evs-sk-event-grid"}>{Array.from({length:count},(_,i)=><div className="evs-sk-tile" key={i}><div className="evs-sk-cover evs-bone"/><div className="evs-sk-tile-body"><Bone width="88%" height={19}/><Lines count={attendance?3:5}/><Bone height={8}/><Bone height={38}/></div></div>)}</div>;}
function Table(){return <Card><div className="evs-sk-toolbar"><Bone width="160px" height={16}/><Bone width="120px" height={34}/></div><div className="evs-sk-table">{Array.from({length:6},(_,i)=><div className="evs-sk-table-row" key={i}>{Array.from({length:4},(_,j)=><Bone key={j} height={i===0?11:16} width={j===0?"82%":"64%"}/>)}</div>)}</div></Card>;}
function Form(){return <Card><Bone width="45%" height={18}/><div className="evs-sk-form-grid">{Array.from({length:6},(_,i)=><div className="evs-sk-lines" key={i}><Bone width="32%" height={11}/><Bone height={42}/></div>)}</div><Bone width="125px" height={40}/></Card>;}
function Body({kind}:{kind:SkeletonKind}){
 switch(kind){
 case "events":return <><Heading/><div className="evs-sk-events"><div className="evs-sk-stack"><Kpis/><Card><div className="evs-sk-toolbar">{Array.from({length:4},(_,i)=><Bone key={i} width="80px" height={36}/>)}</div><Bone height={36}/></Card><Tiles count={6}/></div><div className="evs-sk-stack evs-sk-side"><Calendar/><Rows count={2}/><Rows count={2}/></div></div></>;
 case "attendance":return <><Heading/><Bone width="min(300px,100%)" height={38}/><Tiles count={8} attendance/></>;
 case "employee":return <div className="evs-sk-employee"><div className="evs-sk-stack"><Heading/><Card><Bone width="55%" height={19}/><Kpis count={3}/></Card><Card><Bone width="45%" height={18}/><Bone height={10}/><Bone width="90px" height={35}/></Card><div className="evs-sk-pair"><Rows count={2}/><Rows count={2}/></div><div className="evs-sk-pair"><Chart kind="donut"/><Chart kind="donut"/></div><Chart/><Rows count={3}/></div><div className="evs-sk-stack"><Heading/><div className="evs-sk-calendar-pair"><Rows count={3} photo/><Calendar/></div><Rows count={3} photo/><div className="evs-sk-pair"><Rows count={1}/><Rows count={1}/></div><Rows count={3}/></div></div>;
 case "dashboard":return <><Heading/><Kpis count={5}/><div className="evs-sk-dashboard-grid"><Chart/><Chart/><Chart kind="donut"/><Chart kind="donut"/><Rows photo/><Calendar/><Rows/><Rows/><Rows/></div></>;
 case "people":return <><Heading/><Kpis/><div className="evs-sk-pair"><Chart kind="donut"/><Chart/></div><Table/></>;
 case "hierarchy":return <><Heading/><Kpis/><div className="evs-sk-dashboard-grid">{Array.from({length:3},(_,i)=><Rows key={i} count={2}/>)}</div><Table/></>;
 case "table":return <><Heading/><Table/></>;
 case "achievements":return <><Heading/><Kpis count={3}/><Card><Bone height={30} width="45%"/><Bone height={8}/></Card><div className="evs-sk-dashboard-grid">{Array.from({length:9},(_,i)=><Card key={i}><Bone width="62px" height={62} round/><Lines count={2}/><Bone height={8}/></Card>)}</div></>;
 case "profile":return <><Heading/><Card><div className="evs-sk-row"><Bone width="88px" height={88} round/><Lines count={3}/></div></Card><Form/></>;
 case "detail":return <><Heading/><div className="evs-sk-events"><div className="evs-sk-stack"><div className="evs-sk-cover evs-bone"/><Rows count={3}/></div><Rows count={4}/></div></>;
 case "form":return <><Heading/><Form/></>;
 default:return <><Heading/><div className="evs-sk-pair"><Rows count={4}/><div className="evs-sk-cover evs-bone"/></div><Tiles count={3}/></>;
 }
}
export function WorkspaceSkeleton({kind,full=false}:{kind:SkeletonKind;full?:boolean}){
 return <div className={"evs-skeleton"+(full?" evs-sk-full":"")} data-skeleton={kind} role="status" aria-busy="true" aria-label="Loading workspace"><span className="sr-only">Loading workspace. Please wait.</span>{full&&<div className="evs-sk-header" aria-hidden="true"><span className="evs-sk-brand">Employee Volunteer System</span><div className="evs-sk-nav">{Array.from({length:4},(_,i)=><Bone key={i} width="80px" height={22}/>)}</div><Bone width="38px" height={38} round/></div>}<div className="evs-sk-content" aria-hidden="true"><Body kind={kind}/></div></div>;
}
export function ContextSkeleton(){return <WorkspaceSkeleton kind={useContext(SkeletonContext)}/>;}
export function InitialSkeleton(){const path=usePathname();const kind:SkeletonKind=path==="/achievements"?"achievements":path==="/events"?"events":path==="/attendance"?"attendance":path==="/people"?"people":path==="/hierarchy"?"hierarchy":path==="/profile"?"profile":path==="/accounts"||path==="/companies"||path==="/invitations"?"table":path==="/"?"landing":"dashboard";return <WorkspaceSkeleton kind={kind} full/>;}
export function LoadingError({message,onRetry}:{message:string;onRetry:()=>void}){return <section className="ep-panel evs-load-error" role="alert"><h2>Unable to load workspace</h2><p>{message}</p><button type="button" className="ep-button primary" onClick={onRetry}>Retry</button></section>;}
