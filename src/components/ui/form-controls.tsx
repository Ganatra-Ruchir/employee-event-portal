export function FormRow({label,children}:{label:string;children:React.ReactNode}){return <label className="ep-field"><span>{label}</span>{children}</label>;}
export function Chip({children,tone="neutral"}:{children:React.ReactNode;tone?:"neutral"|"green"|"red"|"orange"}){return <span className={"ep-chip "+tone}>{children}</span>;}
export function EmptyState({title,description}:{title:string;description:string}){return <div className="ep-empty"><h3>{title}</h3><p>{description}</p></div>;}
export function Action({children,onClick,kind="primary",disabled=false,type="button"}:{children:React.ReactNode;onClick?:()=>void;kind?:"primary"|"secondary"|"plain"|"danger";disabled?:boolean;type?:"button"|"submit"}) {
  return <button className={"ep-button "+kind} type={type} onClick={onClick} disabled={disabled}>{children}</button>;
}
