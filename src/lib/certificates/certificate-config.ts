export type NameField={x:number;y:number;width:number;size:number;color:string;font:"serif"|"sans";alignment:"left"|"center"|"right"};
export const defaultNameField:NameField={x:.5,y:.49,width:.76,size:4,color:"#24563e",font:"serif",alignment:"center"};
export function validateNameField(input:unknown):NameField{
 if(!input||typeof input!=="object")throw Error("Missing name field configuration");
 const a=input as Record<string,unknown>;
 const n=(key:string,min:number,max:number)=>{const v=a[key];if(typeof v!=="number"||!Number.isFinite(v)||v<min||v>max)throw Error("Invalid "+key+" setting");return v;};
 const x=n("x",.02,.98),y=n("y",.08,.94),width=n("width",.1,.96),size=n("size",1.2,9);
 if(a.font!=="serif"&&a.font!=="sans")throw Error("Invalid font");
 if(a.alignment!=="left"&&a.alignment!=="center"&&a.alignment!=="right")throw Error("Invalid alignment");
 if(typeof a.color!=="string"||!/^#[0-9a-fA-F]{6}$/.test(a.color))throw Error("Invalid text color");
 const left=a.alignment==="left"?x:a.alignment==="right"?x-width:x-width/2;
 if(left<-.00001||left+width>1.00001)throw Error("The name box must stay inside the template");
 return {x,y,width,size,color:a.color,font:a.font,alignment:a.alignment};
}
export function fitName(measure:(size:number)=>number,maxWidth:number,initial:number,minimum:number){
 if(measure(minimum)>maxWidth)throw Error("Name does not fit at the minimum font size. Widen the name area.");
 let lo=minimum,hi=initial;
 if(measure(hi)<=maxWidth)return hi;
 for(let i=0;i<24;i++){const mid=(lo+hi)/2;if(measure(mid)<=maxWidth)lo=mid;else hi=mid;}
 return lo;
}
