import {notFound} from "next/navigation";
import Home from "../page";
const known=new Set(["overview","events","calendar","tracking","achievements","registrations","people","companies","invitations","accounts","profile","attendance","hierarchy"]);
export default async function PortalSection({params}:{params:Promise<{section:string}>}){
 const {section}=await params;
 if(!known.has(section))notFound();
 return <Home/>;
}
