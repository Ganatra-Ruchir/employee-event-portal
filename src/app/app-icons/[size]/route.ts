import {ImageResponse} from "next/og";
import {createElement} from "react";
export async function GET(_request:Request,{params}:{params:Promise<{size:string}>}){
 const {size}=await params;if(!["192","512","180"].includes(size))return new Response("Not found",{status:404});
 const width=Number(size);
 return new ImageResponse(createElement("div",{style:{display:"flex",alignItems:"center",justifyContent:"center",width:"100%",height:"100%",background:"#286232",color:"#fff",fontSize:width*.58,fontWeight:800}}, "E"),{width,height:width,headers:{"Cache-Control":"public, max-age=86400"}});
}
