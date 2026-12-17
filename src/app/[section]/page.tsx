import {notFound} from "next/navigation";
import Home from "../page";
const known=new Set(["overview","events","achievements","registrations","people","companies","invitations","accounts","profile","attendance","hierarchy","impact","certificates"]);
export default async function PortalSection({params}:{params:Promise<{section:string}>}){
 const {section}=await params;
 if(!known.has(section))notFound();
 return <Home/>;
}
