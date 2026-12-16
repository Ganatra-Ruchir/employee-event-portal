export type BadgeRow=Record<string,string|number|null>;
export type BadgeEvent={id:string;title:string;category:string;sdg:number|null;date:string;minutes:number;verifiedAt:string};
export type Achievement={id:string;name:string;description:string;value:number;target:number;unit:string;color:string;earned:boolean;category?:string;tier?:number};
export const categoryBadges:Record<string,{name:string;color:string}>={"Environment":{name:"Green Warrior",color:"#357448"},"Education":{name:"Knowledge Hero",color:"#3265a2"},"Health":{name:"Health Champion",color:"#b74b68"},"Community":{name:"Community Hero",color:"#7855a4"},"Workshop":{name:"Skill Builder",color:"#a3712a"},"Social":{name:"Helping Hands",color:"#34847e"}};
const clean=(v:unknown)=>String(v??"");
const monthIndex=(value:string)=>{const d=new Date(value);if(!Number.isFinite(d.getTime()))return null;const parts=new Intl.DateTimeFormat("en-GB",{timeZone:"Asia/Kolkata",year:"numeric",month:"numeric"}).formatToParts(d);return Number(parts.find(p=>p.type==="year")?.value)*12+Number(parts.find(p=>p.type==="month")?.value)-1;};
export function buildBadges(rows:BadgeRow[],now=Date.now()){
 const eligible=new Map<string,BadgeEvent>();
 for(const row of rows){
  const id=clean(row.id??row.event_id),date=clean(row.starts_at),end=Date.parse(clean(row.ends_at)),start=Date.parse(date);
  if(Number(row.certificate_eligible)!==1||!id||!Number.isFinite(start)||!Number.isFinite(end)||start>end||end>now||eligible.has(id))continue;
  const sdg=Number(row.primary_sdg),minutes=Number(row.volunteer_minutes);
  eligible.set(id,{id,title:clean(row.title)||"Completed event",category:clean(row.category)||"Volunteering",sdg:Number.isInteger(sdg)&&sdg>=1&&sdg<=17?sdg:null,date,minutes:Number.isFinite(minutes)?Math.max(0,minutes):0,verifiedAt:clean(row.verified_at)});
 }
 const events=[...eligible.values()].sort((a,b)=>Date.parse(b.date)-Date.parse(a.date));
 const hours=events.reduce((s,e)=>s+e.minutes,0)/60;
 const categories=new Set(events.map(e=>e.category.toLowerCase())),sdgs=new Set(events.flatMap(e=>e.sdg===null?[]:[e.sdg]));
 const months=[...new Set(events.map(e=>monthIndex(e.date)).filter((n):n is number=>n!==null))].sort((a,b)=>a-b);
 let longest=0,run=0,previous=-Infinity;
 for(const m of months){run=m===previous+1?run+1:1;longest=Math.max(longest,run);previous=m;}
 const achievement=(id:string,name:string,value:number,target:number,unit:string,color:string):Achievement=>({id,name,description:unit==="events"?"Complete "+target+" verified "+(target===1?"event":"events"):unit==="hours"?"Contribute "+target+" verified volunteer hours":unit==="months"?"Volunteer in "+target+" consecutive calendar months":"Complete events across "+target+" different "+unit,value,target,unit,color,earned:value>=target});
 const milestones=([[1,"First Step","#627c69"],[5,"Rising Volunteer","#629756"],[10,"Bronze Volunteer","#a76a3d"],[25,"Silver Volunteer","#718596"],[50,"Gold Volunteer","#af861f"],[100,"Platinum Champion","#53798e"],[250,"Volunteer Legend","#8056b5"]] as const).map(([n,name,color])=>achievement("events-"+n,name,events.length,n,"events",color));
 const categoryAchievements=Object.entries(categoryBadges).flatMap(([category,badge])=>[5,15,50].map((target,index)=>{const value=events.filter(e=>e.category.toLowerCase()===category.toLowerCase()).length;return {...achievement("category-"+category.toLowerCase()+"-"+target,badge.name+" "+["I","II","III"][index],value,target,"events",badge.color),description:"Complete "+target+" verified "+category.toLowerCase()+" events",category,tier:index+1};}));
 const special=[achievement("hours-25","Time Giver",hours,25,"hours","#34847e"),achievement("hours-100","Impact Maker",hours,100,"hours","#357448"),achievement("hours-500","Impact Master",hours,500,"hours","#af861f"),achievement("months-6","Consistency Champion",longest,6,"months","#3265a2"),achievement("categories-5","All-Rounder",categories.size,5,"categories","#7855a4"),achievement("sdgs-5","SDG Champion",sdgs.size,5,"SDGs","#b74b68"),achievement("months-12","Year of Service",longest,12,"months","#af861f")];
 return {events,hours,categories:categories.size,sdgs:sdgs.size,longest,milestones,special,categoryAchievements,total:events.length+[...milestones,...special,...categoryAchievements].filter(a=>a.earned).length,next:milestones.find(a=>!a.earned)||null};
}
