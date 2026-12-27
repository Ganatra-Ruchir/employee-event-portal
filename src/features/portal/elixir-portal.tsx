"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import PublicLanding from "@/features/landing/public-landing";

import {accountsForCompany,otherAccounts} from "@/lib/access/company-accounts";
import {previewActor} from "@/lib/demo/v3-preview";
import {navigationForLevel} from "@/lib/access/v3-navigation";
import {portalPath,eventPath,companyPath,otherAccountsPath,resolvePortalLocation,needsPortalLogin,type CompanySection} from "@/lib/access/portal-routing";
import {invalidateV3Workspace,fetchV3Workspace} from "@/lib/client/v3-client-cache";
import {fetchPortalSnapshot,invalidatePortalSnapshot} from "@/lib/client/portal-client-cache";
import {employeeId} from "@/lib/events/event-attendance";
import {hasUnsaved} from "@/lib/client/unsaved";
import {createDemoData,DEMO_DATA_VERSION} from "@/lib/demo/demo-data";
import {GoingFaces, EventCover} from "@/features/events/event-discovery";
import dynamic from "next/dynamic";
import {MotionToggle} from "@/components/ui/motion-toggle";
import {Confetti} from "@/components/ui/confetti";
import {Action,Chip,EmptyState,FormRow} from "@/components/ui/form-controls";
import {EventEditor} from "@/features/events/event-editor";
import {CompanyEditor} from "@/features/organizations/company-editor";
import {AuthPage} from "@/features/auth/auth-page";
import {googleSignIn} from "@/features/auth/google-sign-in";
import {initialEvent} from "@/lib/events/new-event";
import {encodePassword,passwordMatches} from "@/lib/demo/passwords";
import {emailOk} from "@/lib/people/location-validation";
import {WorkspaceSkeleton,ContextSkeleton,SkeletonContext,InitialSkeleton,LoadingError} from "@/components/ui/workspace-skeleton";
const EventSkeleton=()=> <WorkspaceSkeleton kind="events"/>;
const TableSkeleton=()=> <WorkspaceSkeleton kind="table"/>;
const DashboardSkeleton=()=> <WorkspaceSkeleton kind="dashboard"/>;
const FormSkeleton=()=> <WorkspaceSkeleton kind="form"/>;
const EventQrPanel=dynamic(()=>import("@/features/events/event-qr-panel"),{loading:FormSkeleton});
const EventFeedback=dynamic(()=>import("@/features/events/event-feedback"),{loading:FormSkeleton});
const CertificateTemplateEditor=dynamic(()=>import("@/features/certificates/certificate-template-editor"),{loading:FormSkeleton});
const ProfileRecognition=dynamic(()=>import("@/features/achievements/profile-recognition"),{loading:()=> <WorkspaceSkeleton kind="achievements"/>});
const TrackingPage=dynamic(()=>import("@/features/tracking/tracking-page"),{loading:EventSkeleton});
const EventCalendar=dynamic(()=>import("@/features/calendar/event-calendar"),{loading:EventSkeleton});
const EmployeeEvents=dynamic(()=>import("@/features/events/employee-events"),{loading:EventSkeleton});
const EventsWorkspace=dynamic(()=>import("@/features/events/events-workspace"),{loading:EventSkeleton});
const V3Workspace=dynamic(()=>import("@/features/portal/v3-workspace"),{loading:ContextSkeleton});
const SpeakerGallery=dynamic(()=>import("@/features/events/speaker-gallery").then(m=>m.SpeakerGallery),{loading:FormSkeleton});
import {CompanyOverview,WorkspaceHeading,WorkspaceSection} from "@/features/dashboards/admin-workspace";
const RoleDashboard=dynamic(()=>import("@/features/dashboards/role-dashboard"),{loading:DashboardSkeleton});
const CompanyDirectory=dynamic(()=>import("@/features/accounts/admin-directory").then(m=>m.CompanyDirectory),{loading:TableSkeleton});
const PeopleDirectory=dynamic(()=>import("@/features/accounts/admin-directory").then(m=>m.PeopleDirectory),{loading:TableSkeleton});
const AccountProvision=dynamic(()=>import("@/features/accounts/account-provision"),{loading:FormSkeleton});
const AccountApproval=dynamic(()=>import("@/features/accounts/account-approval"),{loading:FormSkeleton});
const AccountDirectory=dynamic(()=>import("@/features/accounts/admin-directory").then(m=>m.AccountDirectory),{loading:TableSkeleton});
const InvitationDirectory=dynamic(()=>import("@/features/accounts/admin-directory").then(m=>m.InvitationDirectory),{loading:TableSkeleton});
const DeleteCompany=dynamic(()=>import("@/features/organizations/delete-company"));
const AccessRequests=dynamic(()=>import("@/features/accounts/access-requests"),{loading:TableSkeleton});
const CompanyApplicationsAdmin=dynamic(()=>import("@/features/organizations/company-applications-admin"),{loading:TableSkeleton});
const EmployeeEditor=dynamic(()=>import("@/features/accounts/employee-editor").then(m=>m.EmployeeEditor),{loading:FormSkeleton});
import {makeRecurringDrafts} from "@/lib/events/recurring-events";
import InstallApp from "@/features/portal/install-app";
import {ConfirmProvider,useConfirm} from "@/components/ui/confirm-dialog";
import {PersonAvatar} from "@/components/ui/person-avatar";
import {optimizeLocalAvatar,optimizePngAvatar,MAX_AVATAR_SOURCE_BYTES} from "@/lib/client/avatar-optimization";
import {EventQuickActions} from "@/features/events/event-quick-actions";
import {FirstLoginPasswordChange} from "@/features/auth/first-login-password-change";
import {EmployeeEventNotifications} from "@/features/events/employee-event-notifications";
import {ArrowLeft, ArrowRight, CalendarDays, MapPin, ChevronRight, Download, LogOut, Menu, Plus, LayoutDashboard, Building2, Users, Mail, UserRound, Network, UserRoundCheck, Award, UserPlus, X} from "lucide-react";
import {
  activeRegistrations, canCancel, canRegister, cancelLocally, dateText, DEMO_PASSWORD, eventAccess, exportCsv, makeId, registrationLabel, registrationState, remainingPlaces, registerLocally, signupCompany, waitlistedRegistrations, waitlistPosition, promoteWaitlistLocally
} from "@/lib/portal-model";
import type {Company, Invitation, Person, PortalData, PortalEvent, Role} from "@/lib/portal-model";

type View="home"|"achievements"|"events"|"calendar"|"tracking"|"people"|"companies"|"invitations"|"profile"|"attendance"|"hierarchy"|"event"|"eventForm"|"companyForm";

const STORE="elixir-events-data-v3",SESSION="elixir-events-session-v2";

const roleName=(role:Role)=>role==="platform_admin"?"Platform admin":role==="company_admin"?"Company admin":"Employee";
const pageName=(view:View)=>({
  home:"Discover",achievements:"Achievements",events:"Events",calendar:"Calendar",tracking:"Tracking",people:"People",companies:"Companies",
  invitations:"Invitations",profile:"Profile & settings",attendance:"Attendance",hierarchy:"Hierarchy",event:"Event details",eventForm:"Event form",companyForm:"Company form"
})[view];

export default function ElixirPortal(){return <ConfirmProvider><PortalApplication/></ConfirmProvider>;}
function PortalApplication(){
  const confirmAction=useConfirm();
  const [data,setData]=useState<PortalData>(()=>({companies:[],users:[],events:[],registrations:[],invitations:[]}));
  const [remote,setRemote]=useState(false);
  const [remoteRole,setRemoteRole]=useState<"root"|"country_admin"|"state_admin"|"employee"|null>(null);
  const [remoteStateId,setRemoteStateId]=useState<string|null>(null);
  const [remoteCountryCode,setRemoteCountryCode]=useState<string|null>(null);
  const [remoteError,setRemoteError]=useState("");
  const [session,setSession]=useState<string|null>(null);
  const [ready,setReady]=useState(false);
  const [now,setNow]=useState(0);
  const [view,setView]=useState<View>("home");
  const [selectedEvent,setSelectedEvent]=useState<string|null>(null);
  const [selectedCompany,setSelectedCompany]=useState<string|null>(null);
  const [companySection,setCompanySection]=useState<CompanySection>("accounts");
  const [editingEvent,setEditingEvent]=useState<PortalEvent|null>(null);
  const [notice,setNotice]=useState("");
  const [directorySearch,setDirectorySearch]=useState("");
  const [,setSignedOut]=useState(false);
  const [authMessage,setAuthMessage]=useState("");
  const [showAuth,setShowAuth]=useState(false);
  // On narrow screens the menu scrolls sideways, so keep the current page's button in sight.
  useEffect(()=>{const active=document.querySelector<HTMLElement>(".ep-nav-link.active"),bar=active?.closest<HTMLElement>(".ep-top-navigation");if(active&&bar&&bar.scrollWidth>bar.clientWidth)bar.scrollLeft+=active.getBoundingClientRect().left-bar.getBoundingClientRect().left-(bar.clientWidth-active.offsetWidth)/2;},[view,ready]);
  useEffect(()=>{void Promise.resolve().then(()=>{if(needsPortalLogin(window.location.pathname,window.location.search))setShowAuth(true);});},[]);
  const [showAttendees,setShowAttendees]=useState(false);
  const [accountMenuOpen,setAccountMenuOpen]=useState(false);
  const accountMenuRef=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    if(!accountMenuOpen)return;
    const onPointer=(event:PointerEvent)=>{if(!accountMenuRef.current?.contains(event.target as Node))setAccountMenuOpen(false);};
    const onKey=(event:KeyboardEvent)=>{if(event.key==="Escape")setAccountMenuOpen(false);};
    document.addEventListener("pointerdown",onPointer);
    document.addEventListener("keydown",onKey);
    return ()=>{document.removeEventListener("pointerdown",onPointer);document.removeEventListener("keydown",onKey);};
  },[accountMenuOpen]);

  const [menu,setMenu]=useState(false);
  const [inviteEmail,setInviteEmail]=useState("");
  const [inviteName,setInviteName]=useState("");
  const [inviteCompany,setInviteCompany]=useState("");
  const [inviteCountry,setInviteCountry]=useState("");
  const [inviteCountries,setInviteCountries]=useState<{organization_id:string;code:string;name:string}[]>([]);
  const [inviteError,setInviteError]=useState("");
  const [inviteLoadFailed,setInviteLoadFailed]=useState(false),[inviteRetry,setInviteRetry]=useState(0);
  const [approvalPerson,setApprovalPerson]=useState<Person|null>(null);
  const [profileMode,setProfileMode]=useState<"view"|"edit"|"security">("view");
  const [profileName,setProfileName]=useState<string|null>(null);
  const [profileDepartment,setProfileDepartment]=useState<string|null>(null);
  const [profileJobTitle,setProfileJobTitle]=useState<string|null>(null);
  const [profilePhone,setProfilePhone]=useState<string|null>(null);
  const [profilePhotoBusy,setProfilePhotoBusy]=useState(false);
  const [photoError,setPhotoError]=useState("");
  const [photoSuccess,setPhotoSuccess]=useState("");
  const [editingEmployeeId,setEditingEmployeeId]=useState<string|null>(null);
  const [rootEditId,setRootEditId]=useState<string|null>(null);
  const [employeeFilter,setEmployeeFilter]=useState("All");
  const [profilePw,setProfilePw]=useState("");
  const [profileCurrentPw,setProfileCurrentPw]=useState("");
  const [provisionOpen,setProvisionOpen]=useState<"employee"|"country_admin"|null>(null);
  const [resetResult,setResetResult]=useState<{email:string;temporaryPassword:string}|null>(null);
  const [profilePwConfirm,setProfilePwConfirm]=useState("");
  const [profileError,setProfileError]=useState("");
  const [profileSuccess,setProfileSuccess]=useState("");
  // Typed names and passwords must never carry over to another form or another person.
  const clearProfileDraft=useCallback(()=>{
    setProfileName(null);setProfileDepartment(null);setProfileJobTitle(null);setProfilePhone(null);setProfilePw("");setProfilePwConfirm("");setProfileCurrentPw("");setProfileError("");
  },[]);
  // The server no longer recognizes this session (expired, suspended or signed out elsewhere).
  const endSession=useCallback(()=>{
    invalidateV3Workspace();setSession(null);setRemoteRole(null);setRemoteStateId(null);setRemoteCountryCode(null);
    setData({companies:[],users:[],events:[],registrations:[],invitations:[]});setEditingEvent(null);setSelectedCompany(null);setCompanySection("accounts");setResetResult(null);setProvisionOpen(null);setRootEditId(null);setApprovalPerson(null);
    clearProfileDraft();setProfileSuccess("");setAuthMessage("Your session has ended. Sign in again to continue.");setShowAuth(true);
  },[clearProfileDraft]);
  useEffect(()=>{
    void Promise.resolve().then(async()=>{
      // Sample data is only for the local browser demo. A deployed site without a database shows an error instead.
      if(process.env.PORTAL_BROWSER_DEMO==="1"){
        let restored=createDemoData();let savedSession:string|null=null;
        try{
          const saved=localStorage.getItem(STORE);savedSession=localStorage.getItem(SESSION);
          if(saved){const parsed=JSON.parse(saved) as PortalData;
            if(parsed.v3?.demoVersion===DEMO_DATA_VERSION){restored=parsed;}
            else if(Array.isArray(parsed.users)&&Array.isArray(parsed.companies)){
              try{localStorage.setItem(STORE+"-before-expanded-demo",saved);localStorage.setItem(STORE+"-before-expanded-demo-session",savedSession||"");}
              catch{setData(parsed);setSession(savedSession);setNotice("Browser storage is full. Previous sample data was retained. Export or clear storage before loading the larger demo.");setNow(Date.now());setReady(true);return;}
              // Older demo accounts remain in the backup; use the new three-company demo.
              if(savedSession!=="platform")savedSession=null;
            }
          }
          localStorage.setItem(STORE,JSON.stringify(restored));
          if(!savedSession)localStorage.removeItem(SESSION);
        }catch{}
        setData(restored);setSession(savedSession);setNow(Date.now());setReady(true);return;
      }
      try{
        const {ok,payload}=await fetchPortalSnapshot();
        setRemote(true);
        if(!ok || payload.enabled!==true){
          setRemoteError(payload.error||"The PostgreSQL portal is not configured. Contact the platform administrator.");
          setReady(true);return;
        }
        if(payload.data)setData(payload.data);
        setRemoteRole(payload.accessLevel||null);
        setRemoteStateId(payload.accessStateId||null);
        setRemoteCountryCode(payload.accessCountryCode||null);
        setSession(payload.currentId||null);
        setNow(Date.now());setReady(true);return;
      }catch{
        setRemote(true);setRemoteError("Unable to connect to the PostgreSQL portal. Refresh to retry.");
        setReady(true);return;
      }
    });
  },[]);
  useEffect(()=>{if(remote||!session)return;const timer=window.setInterval(()=>setNow(Date.now()),30000);return ()=>window.clearInterval(timer);},[remote,session]);
  const requestRevision=useRef(0),activeWrites=useRef(0);
  // Signing out cancels the save in progress and makes late replies from the old session harmless.
  const currentWrite=useRef<{action:string;controller:AbortController}|null>(null),sessionEpoch=useRef(0);
  const [savingAction,setSavingAction]=useState(false);
  // Refresh the database feed while employees are signed in so newly
  // published events also reach the reminder bell without reloading.
  useEffect(()=>{
    if(!remote||!session)return;
    let disposed=false,running=false,lastAttempt=Date.now();
    const refresh=async()=>{
      if(disposed||running||activeWrites.current||document.visibilityState!=="visible"||Date.now()-lastAttempt<55_000)return;
      lastAttempt=Date.now();running=true;const revision=requestRevision.current;
      try{
        const {ok,payload}=await fetchPortalSnapshot();
        if(disposed||revision!==requestRevision.current||activeWrites.current||!ok)return;
        if(payload.enabled&&!payload.currentId){endSession();return;}
        // Someone else signed in from another tab: never keep showing one person while acting as another.
        if(payload.enabled&&payload.currentId!==session){window.location.reload();return;}
        if(payload.enabled&&payload.currentId===session&&payload.data){
          setData(payload.data);setNow(Date.now());
          setRemoteRole(payload.accessLevel||null);setRemoteStateId(payload.accessStateId||null);setRemoteCountryCode(payload.accessCountryCode||null);
        }
      }catch{}finally{running=false;}
    };
    const timer=window.setInterval(()=>void refresh(),60_000);
    document.addEventListener("visibilitychange",refresh);
    return ()=>{disposed=true;window.clearInterval(timer);document.removeEventListener("visibilitychange",refresh);};
  },[remote,session,endSession]);
  const remoteRequest=async(action:string,args:Record<string,unknown>={}):Promise<{error?:string;data?:PortalData;currentId?:string;message?:string;accessLevel?:"root"|"country_admin"|"state_admin"|"employee";accessStateId?:string|null;accessCountryCode?:string|null}>=>{
    const signingOut=action==="logout";
    if(activeWrites.current&&(!signingOut||currentWrite.current?.action==="logout"))return {error:signingOut?"Already signing you out. One moment.":"Another change is being saved. Try again shortly."};
    if(signingOut)currentWrite.current?.controller.abort();
    const write={action,controller:new AbortController()};currentWrite.current=write;
    let timedOut=false;
    const timer=window.setTimeout(()=>{timedOut=true;write.controller.abort();},signingOut?10_000:30_000);
    activeWrites.current++;setSavingAction(true);requestRevision.current++;invalidatePortalSnapshot();
    try{
      const r=await fetch("/api/portal",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action,args,as:action==="login"||signingOut?undefined:session||undefined}),cache:"no-store",signal:write.controller.signal});
      const result=await r.json();
      if(r.status===401&&action!=="login")endSession();
      if(r.status===412)window.setTimeout(()=>window.location.reload(),2500);
      if(!r.ok)return {error:result.error||"Request failed"};
      return result;
    }catch{
      if(timedOut)return {error:signingOut?"Sign out took too long, so you may still be signed in. Check your connection and try again.":action==="login"?"Sign in took too long. Check your connection and try again.":"This is taking too long. Your change may still have been saved, so refresh the page before trying again."};
      return {error:write.controller.signal.aborted?"Stopped because you signed out.":"Unable to reach the database server"};
    }finally{
      window.clearTimeout(timer);if(currentWrite.current===write)currentWrite.current=null;
      activeWrites.current--;setSavingAction(activeWrites.current>0);requestRevision.current++;invalidatePortalSnapshot();
    }
  };
  const remoteRefresh=async()=>{
    const epoch=sessionEpoch.current;
    try{
      const {ok,payload:json}=await fetchPortalSnapshot();
      if(epoch!==sessionEpoch.current)return false;
      if(ok&&json.data){setData(json.data);setRemoteRole(json.accessLevel||null);setRemoteStateId(json.accessStateId||null);setRemoteCountryCode(json.accessCountryCode||null);setSession(json.currentId||null);return true;}
    }catch{}
    return false;
  };
  const remoteAction=async(action:string,args:Record<string,unknown>={},success="Saved")=>{
    const result=await remoteRequest(action,args);
    if(result.error){setNotice(result.error);return false;}
    invalidateV3Workspace();
    if(result.data)setData(result.data);
    else if(!await remoteRefresh()){setNotice("Saved, but unable to refresh the workspace. Refresh to view the latest data.");return false;}
    if(result.accessLevel)setRemoteRole(result.accessLevel);
    if(result.accessStateId!==undefined)setRemoteStateId(result.accessStateId||null);
    if(result.accessCountryCode!==undefined)setRemoteCountryCode(result.accessCountryCode||null);
    if(success)setNotice(success);return true;
  };
  const save=(newData:PortalData)=>{
    if(remote){setNotice("Database mode requires a server action.");return false;}
    try{localStorage.setItem(STORE,JSON.stringify(newData));setData(newData);return true;}
    catch{setNotice("Browser storage is full. Try smaller photos or remove unused images. Your changes were not saved.");return false;}
  };
  const flash=(message:string)=>{setNotice(message);};
  const [celebration,setCelebration]=useState(0);
  // Messages float over the page and tidy themselves away.
  useEffect(()=>{if(!notice)return;const timer=window.setTimeout(()=>setNotice(""),8000);return()=>window.clearTimeout(timer);},[notice]);
  useEffect(()=>{if(!celebration)return;const timer=window.setTimeout(()=>setCelebration(0),1800);return()=>window.clearTimeout(timer);},[celebration]);
  const current=data.users.find(p=>p.id===session)||null;
  const company=current?.companyId?data.companies.find(c=>c.id===current.companyId)||null:null;
  const portalBrand=company?.name?`Employee Volunteer System | ${company.name}`:"Employee Volunteer System";
  useEffect(()=>{
    document.title=portalBrand;
    return ()=>{document.title="Employee Volunteer System";};
  },[portalBrand]);
  const blocked=Boolean(current&&(current.status==="suspended"||(current.companyId&&(!company||company.status==="suspended"))));
  const events=current?.role==="platform_admin"?data.events:current?.companyId?data.events.filter(e=>e.companyId===current.companyId):[];
  const companyEvents=events;
  useEffect(()=>{
    if(!remote||current?.role!=="platform_admin"||view!=="invitations")return;
    let active=true;
    void fetchV3Workspace<{countries?:{organization_id:string;code:string;name:string}[]}>().then(payload=>{
      if(active){setInviteCountries(Array.isArray(payload.countries)?payload.countries:[]);setInviteLoadFailed(false);}
    }).catch(()=>{if(active){setInviteCountries([]);setInviteLoadFailed(true);}});
    return()=>{active=false;};
  },[remote,current?.id,current?.role,view,inviteRetry]);
  const inviteCountryOptions=inviteCountries.filter(c=>c.organization_id===inviteCompany);
  const isStateAdmin=Boolean(current&&(remote?remoteRole==="state_admin":previewActor(current,data).level==="state_admin"));
  const isCountryAdmin=Boolean(current&&(remote?remoteRole==="country_admin":previewActor(current,data).level==="country_admin"));
  const assignedEventState=isStateAdmin&&current?(remote?remoteStateId:previewActor(current,data).scope?.state_id||null):null;
  const canManageEvent=(event:PortalEvent)=>Boolean(
   current?.role==="company_admin"&&current.companyId===event.companyId&&
    (!remote||remoteRole==="country_admin"&&remoteCountryCode&&(event.countryCode===remoteCountryCode||!event.countryCode&&(event.createdBy===current.id||!!event.stateId)))||
   isStateAdmin&&assignedEventState&&event.stateId===assignedEventState&&event.companyId===current?.companyId&&(!remote||!event.countryCode||event.countryCode===remoteCountryCode)
  );
  const canCreateCalendarEvent=Boolean(current?.companyId&&(isCountryAdmin&&(!remote||remoteCountryCode)||isStateAdmin&&assignedEventState));
  const effectiveLevel=current?(remote?remoteRole||"employee":previewActor(current,data).level):"employee";
  const roleNavigation=navigationForLevel(effectiveLevel);
  const dailyNav=roleNavigation.daily;
  const settingsNav=roleNavigation.settings;
  // An organization admin whose country isn't set yet can sign in, but the server allows them nothing to manage.
  const unassignedAdmin=Boolean(remote&&current?.role==="company_admin"&&!isCountryAdmin);
  const nav=[...dailyNav,...settingsNav].filter(v=>!unassignedAdmin||v!=="achievements");
  const restoredRouteKey=useRef(""),shownPath=useRef("/");
  useEffect(()=>{shownPath.current=window.location.pathname+window.location.search;});
  // Before signing in, Back and Forward move between the landing page and the login form.
  useEffect(()=>{
    if(session)return;
    const sync=()=>setShowAuth(needsPortalLogin(window.location.pathname,window.location.search));
    window.addEventListener("popstate",sync);return ()=>window.removeEventListener("popstate",sync);
  },[session]);
  const navKey=nav.join(",");
  useEffect(()=>{
    if(!ready||!current){restoredRouteKey.current="";return;}
    const restore=()=>{
      if(hasUnsaved()&&!window.confirm("Discard unsaved changes? What you entered on this page has not been saved.")){window.history.pushState(null,"",shownPath.current);return;}
      const target=resolvePortalLocation(window.location.pathname,window.location.search,nav,id=>{
        const event=data.events.find(e=>e.id===id);
        return !!event&&eventAccess(current,event,data)&&(effectiveLevel!=="employee"||event.status==="published"||event.status==="cancelled"&&data.registrations.some(r=>r.eventId===event.id&&r.userId===current.id&&r.status!=="cancelled"));
      },id=>current.role==="platform_admin"&&data.companies.some(c=>c.id===id));
      if(window.location.pathname+window.location.search!==target.path)window.history.replaceState(null,"",target.path);
      setSelectedEvent(target.eventId);setSelectedCompany(target.companyId||null);setCompanySection(target.companySection||"accounts");setDirectorySearch("");setProvisionOpen(null);setRootEditId(null);setApprovalPerson(null);setView(target.view);setNotice("");setShowAttendees(false);setAccountMenuOpen(false);setMenu(false);
      if(target.view==="profile")setProfileMode("view");
    };
    const key=current.id+":"+navKey;
    if(restoredRouteKey.current!==key){restoredRouteKey.current=key;restore();}
    window.addEventListener("popstate",restore);return ()=>window.removeEventListener("popstate",restore);
  },[ready,current,data,navKey,effectiveLevel]);
  const goto=(v:View)=>{
    clearProfileDraft();if(v==="profile")setProfileMode("view");
    if(v!=="event"&&v!=="eventForm"&&v!=="companyForm"){
      if(!nav.includes(v)&&v!=="profile")v="home";
      const path=portalPath(v);
      if(window.location.pathname+window.location.search!==path)window.history.pushState(null,"",path);
      setSelectedEvent(null);
    }
    setSelectedCompany(null);setCompanySection("accounts");setProvisionOpen(null);setRootEditId(null);setApprovalPerson(null);
    setView(v);setNotice("");setAccountMenuOpen(false);setShowAttendees(false);setMenu(false);setDirectorySearch("");
    window.scrollTo({top:0});
  };
  /** For menus: asks before throwing away an unfinished form. */
  const leave=async(go:()=>void)=>{
    if(hasUnsaved()&&!(await confirmAction({title:"Discard unsaved changes?",message:"What you entered on this page has not been saved.",confirmLabel:"Discard changes",danger:true})).confirmed)return;
    go();
  };
  const openCompany=(id:string|null,section:CompanySection="accounts")=>{
    if(current?.role!=="platform_admin")return;
    const path=id?companyPath(id,section==="details"?"details":"accounts"):section==="other"?otherAccountsPath:portalPath("companies");
    if(window.location.pathname+window.location.search!==path)window.history.pushState(null,"",path);
    setSelectedCompany(id);setCompanySection(section);setView("companies");setDirectorySearch("");setNotice("");setProvisionOpen(null);setApprovalPerson(null);setRootEditId(null);
    setSelectedEvent(null);setAccountMenuOpen(false);setMenu(false);window.scrollTo({top:0});
  };
  const openEvent=(id:string)=>{
    setSelectedEvent(id);goto("event");
    const path=eventPath(id);
    if(window.location.pathname+window.location.search!==path)window.history.pushState(null,"",path);
  };

  async function login(email:string,password:string):Promise<string|null>{
    if(remote){
      invalidateV3Workspace();
      setRemoteRole(null);setRemoteStateId(null);setRemoteCountryCode(null);
      const result=await remoteRequest("login",{email,password});
      if(result.error)return result.error;
      // The login response already carries the portal data; only fall back to a second request if it doesn't.
      if(result.data&&result.currentId){setData(result.data);setRemoteRole(result.accessLevel||null);setRemoteStateId(result.accessStateId||null);setRemoteCountryCode(result.accessCountryCode||null);setSession(result.currentId);setNow(Date.now());}
      else if(!await remoteRefresh())return "Signed in, but could not load your account. Refresh the page.";
      setSignedOut(false);setAuthMessage("");setShowAuth(false);return null;
    }
    const loginId=email.toLowerCase().trim();
    const u=data.users.find(x=>x.email.toLowerCase()===loginId||x.id.toLowerCase()===loginId||x.employeeNumber?.toLowerCase()===loginId);
    if(!u)return "This account is not saved in this browser. Demo accounts created in another browser or device cannot sign in here. Use the same browser profile or enable the shared database backend.";
    if(!(await passwordMatches(u.password,password)))return "Invalid password for this local demo account.";
    if(!u.verified)return "Verify the sample email before signing in.";
    if(u.mustChangePassword&&u.temporaryPasswordExpiresAt&&Date.parse(u.temporaryPasswordExpiresAt)<=Date.now())return "Temporary password expired. Ask your demo administrator to reset it.";
    const org=u.companyId?data.companies.find(c=>c.id===u.companyId):null;
    if(u.status==="suspended"||org?.status==="suspended")return "This account or company is suspended. Contact the platform administrator.";
    if(u.mustChangePassword&&u.temporaryPasswordConsumedAt)return "Temporary password already used. Ask your administrator to generate a new one.";
    if(u.mustChangePassword&&u.employeeNumber&&!save({...data,users:data.users.map(p=>p.id===u.id?{...p,temporaryPasswordConsumedAt:new Date().toISOString()}:p)}))return "Unable to save your first sign-in.";
    setSession(u.id);setSignedOut(false);setShowAuth(false);setNow(Date.now());try{localStorage.setItem(SESSION,u.id);}catch{}
    return null;
  }
  async function signup(name:string,email:string,dept:string,password:string):Promise<string|null>{
    if(remote){
      const result=await remoteRequest("signup",{name,email,department:dept,password});
      return result.error||null;
    }
    const result=signupCompany(email,data);
    if(result.error||!result.company)return result.error||"Company not found.";
    if(name.trim().length<2)return "Enter your full name.";
    if(password.length<6)return "Use a demo password with at least six characters.";
    const invitation=data.invitations.find(i=>i.email===email.toLowerCase().trim()&&i.companyId===result.company?.id&&!i.accepted);
    const user:Person={
      id:makeId("user"),fullName:name.trim(),email:email.toLowerCase().trim(),
      department:dept.trim(),role:invitation?"company_admin":"employee",companyId:result.company.id,
      status:"active",verified:false,password:await encodePassword(password)
    };
    save({...data,users:[...data.users,user],invitations:data.invitations.map(i=>i.id===invitation?.id?{...i,accepted:true}:i)});
    return null;
  }
  function verify(id:string){save({...data,users:data.users.map(u=>u.id===id?{...u,verified:true}:u)});}
  function reset(email:string){
    if(remote)return "Password reset by email is not yet available. Contact an administrator.";
    const u=data.users.find(x=>x.email.toLowerCase()===email.toLowerCase().trim());
    if(!u)return "If an account exists, its demonstration password has been reset.";
    if(u.mustChangePassword||u.id.startsWith("EMP-"))return "Ask your administrator for a new temporary password."; 
    save({...data,users:data.users.map(p=>p.id===u.id?{...p,password:DEMO_PASSWORD}:p)});
    return "Local demo password reset to "+DEMO_PASSWORD+". No email was sent.";
  }
  async function logout(){
    // Wait for the server to revoke the session; otherwise a quick refresh signs the user straight back in.
    if(remote){const result=await remoteRequest("logout");if(result.error){setNotice(result.error);return;}}
    sessionEpoch.current++;clearProfileDraft();setProfileSuccess("");setEditingEvent(null);invalidateV3Workspace();setRemoteRole(null);setRemoteStateId(null);setRemoteCountryCode(null);setSession(null);setSignedOut(false);setShowAuth(false);setResetResult(null);try{localStorage.removeItem(SESSION);}catch{}setView("home");window.history.replaceState(null,"","/");
  }

  async function saveEvent(e:PortalEvent):Promise<string|null>{
    // openEvent() clears notices, so the confirmation is set after navigating to the saved event.
    if(remote){const result=await remoteRequest("saveEvent",{event:e});if(result.error)return result.error;invalidateV3Workspace();if(result.data)setData(result.data);else if(!await remoteRefresh())return "Saved but could not refresh. Reload the page before editing again.";setEditingEvent(null);openEvent(e.id);setNotice(e.status==="published"?"Event saved.":"Draft saved.");return null;}
    if(!current?.companyId||e.companyId!==current.companyId||!(current.role==="company_admin"||isStateAdmin&&assignedEventState&&(!e.stateId||e.stateId===assignedEventState)&&(!data.events.some(x=>x.id===e.id)||data.events.some(x=>x.id===e.id&&x.stateId===assignedEventState)))){return "Permission denied.";}
    if(isStateAdmin&&assignedEventState)e={...e,stateId:assignedEventState};
    const existing=data.events.some(x=>x.id===e.id);
    const next={...data,events:existing?data.events.map(x=>x.id===e.id?e:x):[...data.events,e]};
    if(save(promoteWaitlistLocally(e,next))){setEditingEvent(null);openEvent(e.id);flash(existing?"Event updated.":"Event created.");return null;}return "Unable to save event.";
  }
  async function modifyRegistration(event:PortalEvent,cancel:boolean){
    if(!current||activeWrites.current)return;
    const {confirmed}=await confirmAction({title:cancel?"Cancel your registration?":"Register for this event?",message:cancel?"Your place may be released to another volunteer.":event.title+" — "+(remainingPlaces(event,data)===0?"Join the waitlist.":"Confirm your attendance commitment."),confirmLabel:cancel?"Cancel registration":remainingPlaces(event,data)===0?"Join waitlist":"Confirm registration",danger:cancel});
    if(!confirmed||activeWrites.current)return;
    const joining=!cancel&&remainingPlaces(event,data)>0;
    if(remote){
      const result=await remoteRequest(cancel?"cancelRegistration":"register",{eventId:event.id});
      if(result.error){setNotice(result.error);return;}
      invalidateV3Workspace();
      if(!result.data){await remoteRefresh();setNotice("Saved. Check your registration below.");return;}
      setData(result.data);
      // Say what the server decided: the last place may have gone since this page loaded.
      const going=result.data.registrations.find(r=>r.eventId===event.id&&r.userId===current.id)?.status==="going";
      setNotice(cancel?"Registration cancelled.":going?"Registration confirmed.":"You joined the waitlist.");
      if(!cancel&&going)setCelebration(Date.now());
      return;
    }
    const output=cancel?cancelLocally(current,event,data):registerLocally(current,event,data);
    if(output.error)flash(output.error);else if(save(output.data))flash(cancel?"Registration cancelled.":output.data.registrations.find(r=>r.eventId===event.id&&r.userId===current.id)?.status==="waitlisted"?"You joined the waitlist.":"Registration confirmed.");
    if(!output.error&&joining)setCelebration(Date.now());
  }
  async function cancelEvent(event:PortalEvent){
    if(!canManageEvent(event)||activeWrites.current)return;
    const {confirmed,reason}=await confirmAction({title:"Cancel event?",message:"Employees will see the cancellation status. This action is irreversible.",confirmLabel:"Cancel event",danger:true,reason:true});
    if(!confirmed||activeWrites.current)return;
    if(remote){await remoteAction("cancelEvent",{eventId:event.id,reason},"Event cancelled.");return;}
    if(save({...data,events:data.events.map(e=>e.id===event.id?{...e,status:"cancelled",cancellationReason:reason}:e)}))flash("Event cancelled.");
  }
  function saveCompany(c:Company){
    if(remote){void (async()=>{if(await remoteAction("saveCompany",{company:c},"Organization saved.")){openCompany(c.id);flash("Organization saved.");}})();return;}
    if(current?.role!=="platform_admin")return;
    if(save({...data,companies:data.companies.some(x=>x.id===c.id)?data.companies.map(x=>x.id===c.id?c:x):[...data.companies,c]})){openCompany(c.id);flash("Company saved.");}
  }
  function changeCompanyStatus(c:Company){
    if(remote){void (async()=>{const status=c.status==="active"?"suspended":"active";if((await confirmAction({title:(status==="suspended"?"Suspend ":"Reactivate ")+c.name+"?",message:status==="suspended"?"All organization members will be signed out.":"Organization members can sign in again.",confirmLabel:status==="suspended"?"Suspend":"Reactivate",danger:status==="suspended"})).confirmed)void remoteAction("companyStatus",{companyId:c.id,status},"Organization status updated.");})();return;}
    if(current?.role!=="platform_admin")return;
    const status=c.status==="active"?"suspended":"active";
    if(!window.confirm((status==="suspended"?"Suspend":"Reactivate")+" "+c.name+"?"))return;
    save({...data,companies:data.companies.map(x=>x.id===c.id?{...x,status}:x)});flash("Company "+status+".");
  }
  function changeRole(person:Person){
    if(remote){if(!window.confirm("Change admin access for "+person.fullName+"?"))return;void remoteAction("role",{userId:person.id},"Role updated.");return;}
    if(current?.role!=="company_admin"||person.companyId!==current.companyId||person.id===current.id||person.status==="suspended")return;
    if(data.v3){flash("Use the V3 hierarchy workspace to assign administrators.");return;}
    const role=person.role==="employee"?"company_admin":"employee";
    if(!window.confirm("Change "+person.fullName+" to "+roleName(role)+"?"))return;
    save({...data,users:data.users.map(x=>x.id===person.id?{...x,role}:x)});flash("Account role updated.");
  }
  async function provisionAccount(details:Record<string,unknown>):Promise<string|null>{
    const result=await remoteRequest("provisionAccount",details) as {error?:string;data?:PortalData;email?:string;temporaryPassword?:string;googleOnly?:boolean};
    if(result.data)setData(result.data);
    if(result.error)return result.error;
    if(!result.email||!result.temporaryPassword&&!result.googleOnly)return "Account response incomplete. Check the company accounts before retrying.";
    invalidateV3Workspace();setProvisionOpen(null);
    if(result.temporaryPassword){setResetResult({email:result.email,temporaryPassword:result.temporaryPassword});window.scrollTo({top:0,behavior:"smooth"});}
    else setNotice(result.email+" can now sign in with “Continue with Google”.");
    return null;
  }
  function approveUser(person:Person){
    if(!remote){setNotice("Local sample accounts use simulated verification.");return;}
    setApprovalPerson(person);
  }
  function rejectUser(person:Person){
    if(!remote)return;
    void (async()=>{if((await confirmAction({title:"Reject account request?",message:person.fullName+" · "+person.email+". They can submit a new request.",confirmLabel:"Reject request",danger:true})).confirmed)await remoteAction("rejectUser",{userId:person.id},"Account request rejected.");})();
  }
  function changeUserStatus(person:Person){
    if(remote){void (async()=>{const status=person.status==="active"?"suspended":"active";if((await confirmAction({title:(status==="suspended"?"Suspend ":"Reactivate ")+person.fullName+"?",message:status==="suspended"?"Existing sessions will be revoked.":"The account can sign in again.",confirmLabel:status==="suspended"?"Suspend":"Reactivate",danger:status==="suspended"})).confirmed)void remoteAction("userStatus",{userId:person.id,status},"Account status updated.");})();return;}
    if(current?.role!=="platform_admin"||person.role==="platform_admin")return;
    const status=person.status==="active"?"suspended":"active";
    if(!window.confirm((status==="suspended"?"Suspend":"Reactivate")+" "+person.email+"?"))return;
    save({...data,users:data.users.map(u=>u.id===person.id?{...u,status}:u)});flash("User "+status+".");
  }
  function invite(e:React.FormEvent){
    e.preventDefault();setInviteError("");
    if(remote){void (async()=>{
      const result=await remoteRequest("invite",{email:inviteEmail,name:inviteName,companyId:inviteCompany,countryCode:inviteCountry});
      if(result.error){setInviteError(result.error);return;}
      if(result.data)setData(result.data);
      setInviteEmail("");setInviteName("");setNotice("Manager invitation created. Copy the signup instructions from Invitation history and share them privately. No email was sent.");
    })();return;}
    if(current?.role!=="platform_admin")return;
    const email=inviteEmail.trim().toLowerCase(),c=data.companies.find(x=>x.id===inviteCompany);
    if(!emailOk(email)||!c||c.status==="suspended"){setInviteError("Enter a valid email and select an active company.");return;}
    if(data.users.some(u=>u.email===email)){setInviteError("That email already has an account. Promote the employee from the company's People page instead.");return;}
    if(data.invitations.some(i=>i.email===email&&!i.accepted)){setInviteError("A pending invitation already exists for that email.");return;}
    const invitation:Invitation={id:makeId("invite"),email,companyId:c.id,role:"company_admin",code:makeId("code"),accepted:false};
    save({...data,invitations:[...data.invitations,invitation]});setInviteEmail("");flash("Company-admin invitation created in this browser. Share the email instructions manually; no email has been sent.");
  }
  async function revokeInvitation(invitation:Invitation){
    if(invitation.accepted)return;
    if(!window.confirm("Revoke the pending invitation for "+invitation.email+"? This cannot be undone."))return;
    if(remote){
      const result=await remoteRequest("revokeInvitation",{invitationId:invitation.id});
      if(result.error){setNotice(result.error);return;}
      if(result.data)setData(result.data);else await remoteRefresh();
    }else save({...data,invitations:data.invitations.filter(i=>i.id!==invitation.id)});
    setNotice("Pending invitation revoked.");
  }
  async function copyInvitation(invitation:Invitation){
    const companyName=data.companies.find(c=>c.id===invitation.companyId)?.name||"your organization";
    const instructions="You have an invitation to join "+companyName+" as a company administrator. Sign up with "+invitation.email+" at "+window.location.origin+"/signup, submit your account request, and share the request reference privately with the platform administrator. Sign in once your request has been approved.";
    try{await navigator.clipboard.writeText(instructions);setNotice("Invitation instructions copied. No email has been sent.");}
    catch{setNotice("Unable to copy invitation instructions in this browser.");}
  }
  async function profileSave(e:React.FormEvent){
    e.preventDefault();if(!current)return;
    if(remote){
      setProfileSuccess("");
      if(profilePw&&profilePw!==profilePwConfirm){setProfileError("The new passwords do not match.");return;}
      if(profilePw&&profilePw.length<12){setProfileError("Use at least 12 characters for your new password.");return;}
      if(profilePw&&!profileCurrentPw){setProfileError("Enter your current password to set a new one.");return;}
      const result=await remoteRequest("profile",{fullName:profileName??current.fullName,department:profileDepartment??current.department,jobTitle:profileJobTitle??current.jobTitle??"",phone:profilePhone??current.phone??"",...(profileMode==="security"?{password:profilePw,currentPassword:profileCurrentPw}:{})});
      if(result.error){setProfileError(result.error);return;}
      const changed=Boolean(profilePw);
      if(result.data)setData(result.data);setProfilePw("");setProfilePwConfirm("");setProfileCurrentPw("");setProfileError("");
      setProfileSuccess(changed?"Profile and password saved. You've been signed out on your other devices.":"Profile saved.");setProfileName(null);setProfileDepartment(null);setProfileJobTitle(null);setProfilePhone(null);setProfileMode("view");return;
    }
    setProfileError("");setProfileSuccess("");
    const fullName=profileName??current.fullName,department=profileDepartment??current.department;
    if(fullName.trim().length<2){setProfileError("Enter your full name.");return;}
    if(profilePw&&profilePw!==profilePwConfirm){setProfileError("The new passwords do not match.");return;}
    if(profilePw&&profilePw.length<6){setProfileError("Use at least six characters for the demonstration password.");return;}
    const password=profilePw?await encodePassword(profilePw):current.password;
    save({...data,users:data.users.map(u=>u.id===current.id?{...u,fullName:fullName.trim(),department:department.trim(),jobTitle:profileJobTitle??current.jobTitle??"",phone:profilePhone??current.phone??"",password}:u)});
    setProfilePw("");setProfilePwConfirm("");setProfileSuccess("Profile saved in this browser.");setProfileName(null);setProfileDepartment(null);setProfileJobTitle(null);setProfilePhone(null);setProfileMode("view");
  }
  function saveLocalPhoto(userId:string,avatarUrl:string|undefined){
    if(localStorage.getItem(SESSION)!==userId)throw Error("Your session changed. Sign in again before changing your photo.");
    const stored=localStorage.getItem(STORE);
    const latest:PortalData=stored?JSON.parse(stored):data;
    if(!latest.users.some(u=>u.id===userId))throw Error("Your account is no longer available.");
    if(!save({...latest,users:latest.users.map(u=>u.id===userId?{...u,avatarUrl}:u)}))throw Error("Browser storage is full. Your previous photo was kept.");
  }
  async function uploadProfilePhoto(file?:File){
    if(!file||!current||profilePhotoBusy)return;
    setPhotoError("");setPhotoSuccess("");
    if(!["image/png","image/jpeg","image/webp"].includes(file.type)||file.size>MAX_AVATAR_SOURCE_BYTES||file.size===0){setPhotoError("Choose a JPG, PNG or WebP image up to 20 MB.");return;}
    setProfilePhotoBusy(true);
    try{
      if(!remote){const url=await optimizeLocalAvatar(file);saveLocalPhoto(current.id,url);setPhotoSuccess("Profile picture saved in this browser.");return;}
      const optimized=await optimizePngAvatar(file);
      const form=new FormData();form.set("avatar",optimized);
      const r=await fetch("/api/portal/avatar",{method:"POST",body:form});
      const response=await r.json();
      if(!r.ok)throw Error(response.error||"Unable to upload the picture.");
      if(response.data)setData(response.data);
      setPhotoSuccess("Profile picture updated.");
    }catch(e){setPhotoError(e instanceof Error&&e.message?e.message:"Unable to upload profile picture.");}
    finally{setProfilePhotoBusy(false);}
  }
  async function removeProfilePhoto(){
    if(!current||profilePhotoBusy)return;
    setProfilePhotoBusy(true);setPhotoError("");setPhotoSuccess("");
    try{
      if(!remote){saveLocalPhoto(current.id,undefined);setPhotoSuccess("Profile picture removed.");return;}
      const r=await fetch("/api/portal/avatar",{method:"DELETE"});
      const response=await r.json();
      if(!r.ok)throw Error(response.error||"Unable to remove profile picture.");
      if(response.data)setData(response.data);
      setPhotoSuccess("Profile picture removed.");
    }catch(e){setPhotoError(e instanceof Error?e.message:"Unable to remove picture.");}
    finally{setProfilePhotoBusy(false);}
  }
  async function employeeAction(action:"editEmployee"|"changeEmployeeStatus",args:Record<string,unknown>){
    const result=await remoteRequest(action,args);
    if(result.error)return result.error;
    if(result.data)setData(result.data);
    setNotice(action==="editEmployee"?"Employee details updated.":"Employee account status updated.");
    return null;
  }
  async function resetPassword(person:Person){
    if(!remote)return;
    if(!window.confirm("Reset the password for "+person.fullName+" ("+person.email+")?\n\nThey will be signed out everywhere and must sign in with a temporary password, then choose a new one."))return;
    const result=await remoteRequest("resetPassword",{userId:person.id}) as {error?:string;data?:PortalData;email?:string;temporaryPassword?:string};
    if(result.error){setNotice(result.error);return;}
    if(result.data)setData(result.data);
    if(result.email&&result.temporaryPassword){setResetResult({email:result.email,temporaryPassword:result.temporaryPassword});window.scrollTo({top:0,behavior:"smooth"});}
  }
  if(!ready)return <InitialSkeleton/>;
  if(remoteError&&remote)return <main className="evs-initial-error"><LoadingError message={remoteError} onRetry={()=>window.location.reload()}/></main>;
  if(!current)return showAuth?
    <AuthPage data={data} onLogin={login} onSignup={signup} onVerified={verify} onReset={reset} remoteMode={remote} notice={authMessage} onBack={()=>{setAuthMessage("");setShowAuth(false);window.history.replaceState(null,"","/");}}/>:
    <PublicLanding onEnter={()=>{setShowAuth(true);window.history.pushState(null,"","/?auth=login");}}/>;
  if(current.mustChangePassword)return <FirstLoginPasswordChange person={current} onLogout={logout} onSave={async password=>{
    if(!remote){if(password.length<12)return "Use at least 12 characters.";if(await passwordMatches(current.password,password))return "Choose a different password.";const hashed=await encodePassword(password);if(!save({...data,users:data.users.map(u=>u.id===current.id?{...u,password:hashed,mustChangePassword:false,temporaryPasswordExpiresAt:undefined,temporaryPasswordConsumedAt:undefined}:u)}))return "Unable to save password.";setView("home");return null;}
    const result=await remoteRequest("profile",{fullName:current.fullName,department:current.department,password});
    if(result.error)return result.error;
    if(!await remoteRefresh())return "Password updated. Refresh to continue.";
    setView("home");return null;
  }}/>;
  if(blocked)return <main className="ep-auth-layout"><div className="ep-auth-card"><h1>Account unavailable</h1><p>Your account or company is suspended.</p><Action onClick={logout}>Sign out</Action></div></main>;

  const selected=selectedEvent?data.events.find(e=>e.id===selectedEvent):null;
  const permittedAttendees=selected?activeRegistrations(selected.id,data).map(r=>data.users.find(u=>u.id===r.userId))
     .filter((p):p is Person=>Boolean(p)&&p!.showInAttendeeLists!==false&&p!.companyId===selected.companyId):[];
  const chosenCompany=selectedCompany?data.companies.find(c=>c.id===selectedCompany):null;

  const companyPeople=data.users.filter(u=>u.companyId===current.companyId&&(!isCountryAdmin||remote||data.v3?.members.some(m=>m.user_id===u.id&&m.country_code===previewActor(current,data).scope?.country_code&&m.level==="employee")));
  const availableCompanies=data.companies;
  const scopedCompanyAccounts=chosenCompany?accountsForCompany(data.users,chosenCompany.id):[];
  const unassignedAccounts=otherAccounts(data.users,data.companies);
  return <div className="ep-shell">
    <a className="ep-skip" href="#main-content">Skip to main content</a>
    <header className="ep-topbar">
      <div className="ep-top-left"><button className="ep-menu" aria-label="Toggle navigation" onClick={()=>setMenu(!menu)}><Menu size={20}/></button><span className="ep-brand"><span className="cc-brand-mark" aria-hidden="true">E</span>Employee Volunteer System</span><span className="ep-divider-line"/><span className="ep-context">{current.role==="platform_admin"?"Platform management":company?.name||"Company events"}</span></div>
      <nav className="ep-top-navigation" aria-label="Main navigation">
        <div className="ep-nav-title">{isStateAdmin?"State admin":roleName(current.role)}</div>
        {nav.map((v,i)=><div className="cc-nav-entry" key={v}>{i===dailyNav.length&&<div className="cc-nav-group-title">Administration & settings</div>}<button key={v} data-view={v} aria-current={view===v?"page":undefined} className={"ep-nav-link"+(view===v?" active":"")} onClick={()=>void leave(()=>goto(v))}>{v==="home"?<LayoutDashboard size={18}/>:(v==="events"||v==="calendar")?<CalendarDays size={18}/>:v==="achievements"?<Award size={18}/>:v==="companies"?<Building2 size={18}/>:(v==="invitations"||v==="tracking")?<Mail size={18}/>:v==="profile"?<UserRound size={18}/>:v==="hierarchy"?<Network size={18}/>:v==="attendance"?<UserRoundCheck size={18}/>:<Users size={18}/>} {v==="home"?(current.role==="platform_admin"?"Overview":current.role==="company_admin"||isStateAdmin?"Dashboard":"My impact"):v==="hierarchy"&&current.role==="platform_admin"?"Global hierarchy":pageName(v)}</button></div>)}
      </nav>
 
      <div className="ep-top-right">
        {current.role==="employee"&&!isStateAdmin&&<EmployeeEventNotifications user={current} data={data} events={companyEvents} onOpen={id=>void leave(()=>openEvent(id))}/>}
        <div className="ep-account-menu" ref={accountMenuRef}>
          <button className="ep-account cc-account-label" type="button" aria-label="Open profile and settings" aria-expanded={accountMenuOpen} aria-haspopup="menu" onClick={()=>setAccountMenuOpen(open=>!open)}>
            <PersonAvatar person={current} size={27}/><span>{current.fullName}</span><ChevronRight size={15} className={accountMenuOpen?"ep-account-caret open":"ep-account-caret"}/>
          </button>
          {accountMenuOpen&&<div className="ep-account-dropdown" role="menu">
            <div className="ep-account-dropdown-head"><strong>{current.fullName}</strong><small>{current.email}</small></div>
            <button type="button" role="menuitem" onClick={()=>void leave(()=>goto("profile"))}><UserRound size={17}/> Profile & settings</button>
            <MotionToggle role="menuitem"/>
            <button type="button" role="menuitem" onClick={()=>{setAccountMenuOpen(false);void leave(()=>void logout());}}><LogOut size={17}/> Sign out</button>
          </div>}
        </div>
      </div>
    </header>
    <div className="ep-layout">
     <main className="ep-main" id="main-content" tabIndex={-1}>
                {!remote&&<div className="ep-demobar"><strong>Preview mode.</strong> Fictional sample data stays in this browser. It is not shared between devices.</div>}
        {celebration>0&&<Confetti key={celebration}/>}
        {savingAction&&<div className="evs-saving-status" role="status">Saving changes…</div>}{notice&&<div className="ep-info ep-notice" role="status"><span>{notice}</span><button aria-label="Dismiss message" onClick={()=>setNotice("")}><X size={17}/></button></div>}
        {unassignedAdmin&&<div className="ep-info" role="alert"><strong>Country access not assigned.</strong> A platform administrator must assign you to a country under Global hierarchy before you can manage events or employees.</div>}
        {resetResult&&<div className="ep-reset-result" role="status">
          <div><strong>Temporary password for {resetResult.email}</strong><p>Give it to them privately. It is shown only once; they&apos;ll choose a new password when they sign in.</p></div>
          <code>{resetResult.temporaryPassword}</code>
          <div className="ep-reset-actions"><button type="button" onClick={()=>{void navigator.clipboard.writeText("Login: "+window.location.origin+"/login\nUsername: "+resetResult.email+"\nTemporary password: "+resetResult.temporaryPassword+"\nValid for 24 hours. Change your password at first sign-in.").then(()=>setNotice("Login credentials copied."),()=>setNotice("Copy the password by selecting it."));}}>Copy login credentials</button><button type="button" onClick={()=>setResetResult(null)}>Done</button></div>
        </div>}
        {view==="eventForm"&&editingEvent&&<EventEditor key={editingEvent.id} event={editingEvent} data={data} now={now} onSave={saveEvent} onBack={()=>{setEditingEvent(null);if(data.events.some(e=>e.id===editingEvent.id))openEvent(editingEvent.id);else goto("events");}}/>}
        {view==="companyForm"&&current.role==="platform_admin"&&<CompanyEditor key="new" data={data} onSave={saveCompany} onBack={()=>goto("companies")}/>}
        {((view==="home"||view==="achievements")&&current.role==="employee"&&!isStateAdmin||view==="attendance"&&(isCountryAdmin||isStateAdmin)||view==="people"&&(isStateAdmin||isCountryAdmin)||view==="hierarchy"&&(current.role==="platform_admin"||isCountryAdmin))&&<SkeletonContext.Provider value={view==="attendance"||view==="people"||view==="hierarchy"||view==="achievements"?view:"employee"}><V3Workspace key={current.id+":"+view} user={current} data={data} remote={remote} now={now} onEvent={openEvent} onBrowse={()=>goto("events")} onAchievements={()=>goto("achievements")} onSave={save} onRemoteChange={remoteRefresh} hash={encodePassword} showPeopleDirectory={current.role!=="company_admin"} section={view==="attendance"||view==="people"||view==="hierarchy"||view==="achievements"?view:"home"}/></SkeletonContext.Provider> }
        {view==="tracking"&&effectiveLevel!=="employee"&&<TrackingPage/>}
        {view==="calendar"&&<EventCalendar events={companyEvents.filter(e=>(e.status==="published"||e.status==="draft"&&canManageEvent(e))&&eventAccess(current,e,data))} data={data} user={current} now={now} onOpen={openEvent} canManage={canManageEvent} onCreate={canCreateCalendarEvent?(day)=>{const draft={...initialEvent(current.companyId!,current.id),stateId:assignedEventState||undefined,countryCode:remote?remoteCountryCode||undefined:previewActor(current,data).scope?.country_code||undefined,contactEmail:current.email};if(day&&Number.isFinite(Date.parse(day))){const start=new Date(day+"T09:00:00+05:30"),end=new Date(day+"T12:00:00+05:30");if(start.getTime()>Date.now()){draft.startsAt=start.toISOString();draft.endsAt=end.toISOString();}}setEditingEvent(draft);goto("eventForm");}:undefined} onEdit={canCreateCalendarEvent?e=>{if(canManageEvent(e)&&e.status!=="cancelled"){setEditingEvent(e);goto("eventForm");}}:undefined}/>}
         {view==="events"&&current.role==="employee"&&!isStateAdmin&&<EmployeeEvents user={current} data={data} events={companyEvents} now={now} onOpen={e=>openEvent(e.id)}/>}
        {view==="home"&&(current.role==="platform_admin"||isCountryAdmin||isStateAdmin)&&<RoleDashboard key={current.id} user={current} data={data} remote={remote} role={current.role==="platform_admin"?"root":isStateAdmin?"state_admin":"country_admin"} now={now} onEvent={openEvent} onNavigate={goto}/>}
        {view==="home"&&current.role==="company_admin"&&!isCountryAdmin&&company&&<CompanyOverview data={data} current={current} company={company} now={now} onEvent={e=>openEvent(e.id)}/>}
        {view==="events"&&(current.role==="company_admin"||current.role==="platform_admin"||isStateAdmin)&&<>
          <WorkspaceHeading eyebrow={(company?.name||"COMPANY").toUpperCase()+" · EVENT MANAGEMENT"} title={current.role==="platform_admin"?"All partner events":isStateAdmin?"State events":"Manage events"} description={current.role==="platform_admin"?"Track events across partner organizations.":isStateAdmin?"Create and manage events for your assigned state. Other states are view-only.":"Plan, publish and manage events for your organization."}
            action={current.role==="company_admin"&&!unassignedAdmin||isStateAdmin?<Action onClick={()=>{setEditingEvent({...initialEvent(current.companyId!,current.id),stateId:assignedEventState||undefined,countryCode:remote?remoteCountryCode||undefined:previewActor(current,data).scope?.country_code||undefined,contactEmail:current.email});goto("eventForm");}}><Plus size={17}/> Create event</Action>:undefined}/>
          <EventsWorkspace events={companyEvents.filter(e=>eventAccess(current,e,data))} data={data} now={now} root={current.role==="platform_admin"} canManage={canManageEvent} onOpen={e=>openEvent(e.id)} onEdit={e=>{if(canManageEvent(e)&&e.status!=="cancelled"){setEditingEvent(e);goto("eventForm");}}} onDuplicate={e=>{if(!canManageEvent(e))return;const fresh=initialEvent(e.companyId,current.id);setEditingEvent({...fresh,title:e.title+" (copy)",summary:e.summary,description:e.description,category:e.category,format:e.format,location:e.location,onlineLink:"",capacity:e.capacity,primarySdg:e.primarySdg,waitlistEnabled:e.waitlistEnabled,stateId:assignedEventState||e.stateId,countryCode:e.countryCode||remoteCountryCode||undefined,contactEmail:current.email});goto("eventForm");}} onRecurring={async(e,count,intervalDays,firstStart)=>{if(!canManageEvent(e))return false;if(!(await confirmAction({title:"Create recurring drafts?",message:"Create "+count+" scheduled draft copies. Each must be reviewed and published separately.",confirmLabel:"Create drafts"})).confirmed)return false;if(remote)return remoteAction("recurringDrafts",{eventId:e.id,count,intervalDays,firstStart},"Recurring drafts created.");try{const drafts=makeRecurringDrafts(e,{count,intervalDays,firstStart,createdBy:current.id,contactEmail:current.email,id:()=>makeId("event")});if(save({...data,events:[...data.events,...drafts]})){flash("Recurring drafts created.");return true;}}catch(e){flash(e instanceof Error?e.message:"Invalid schedule");}return false;}} onAttendance={isCountryAdmin||isStateAdmin?()=>goto("attendance"):undefined}/>

        </>}
        {view==="event"&&selected&&(eventAccess(current,selected,data))&&<>
          <button className="ep-back" onClick={()=>goto("events")}><ArrowLeft size={16}/> Back to events</button>
          <div className="ep-page-head"><div><div className="ep-event-label">{selected.category} · {selected.format.replace("_"," ")}</div><h1>{selected.title}</h1><p>{selected.summary}</p></div><div className="evs-detail-edit"><Chip tone={selected.status==="published"?"green":selected.status==="cancelled"?"red":"neutral"}>{selected.status}</Chip>{canManageEvent(selected)&&selected.status!=="cancelled"&&<button type="button" className="ep-button primary" onClick={()=>{setEditingEvent(selected);goto("eventForm");}}>Edit event</button>}</div></div>
          <EventQuickActions event={selected}/>
          {selected.status==="published"&&canManageEvent(selected)&&<EventQrPanel key={selected.id} event={selected} now={now} remote={remote}/>}
          {remote&&selected.status==="published"&&Date.parse(selected.endsAt)<=now&&(effectiveLevel==="employee"||canManageEvent(selected))&&<EventFeedback key={"feedback-"+selected.id} eventId={selected.id} employee={effectiveLevel==="employee"}/> }
          {remote&&canManageEvent(selected)&&(effectiveLevel==="country_admin"||effectiveLevel==="state_admin")&&selected.status!=="cancelled"&&<CertificateTemplateEditor key={selected.id} eventId={selected.id}/>}
          {selected.status==="cancelled"&&<div className="ep-error" role="status">Event cancelled. {selected.cancellationReason||"Contact the organiser for details."}</div>}
          <div className="ep-detail-layout ep-event-sketch-layout">
            <div className="ep-event-sketch-main">
              <div className="ep-banner ed-event-detail-preview"><EventCover event={selected} wide/></div>
              <aside className="ep-detail-right"><section className="ep-panel ep-detail-side ed-linktree-registration cc-priority-registration ep-compact-registration" aria-label="Event registration">
              <div className="ep-compact-registration-stats">
                <strong>{["open","waitlist","full"].includes(registrationState(selected,data,now))?remainingPlaces(selected,data):activeRegistrations(selected.id,data).length}</strong>
                <span>{["open","waitlist","full"].includes(registrationState(selected,data,now))?"spots left":"registered"}</span>
                <small>of {selected.capacity}</small>
              </div>
              <div className="ep-compact-registration-action">
                {current.role==="platform_admin"||unassignedAdmin?<div className="ep-hint">Monitoring only</div>:selected.status==="cancelled"?<div className="ep-registration-closed" role="status"><strong>Cancelled</strong><span>You don&apos;t need to do anything.</span></div>:data.registrations.some(r=>r.eventId===selected.id&&r.userId===current.id&&(r.status==="going"||r.status==="waitlisted"))?
                  <><div className="ep-success">{waitlistPosition(selected.id,current.id,data)>0?"Waitlist #"+waitlistPosition(selected.id,current.id,data):"You're going"}</div><Action kind="secondary" onClick={()=>modifyRegistration(selected,true)} disabled={savingAction||!!canCancel(current,selected,data)}>Cancel RSVP</Action></>:
                  ["closed","started","cancelled","draft","full"].includes(registrationState(selected,data,now))?
                  <div className="ep-registration-closed" role="status"><strong>{registrationLabel(selected,data,now)}</strong><span>{canRegister(current,selected,data)||"Registration is not open."}</span></div>:
                  <><Action disabled={savingAction||!!canRegister(current,selected,data)} onClick={()=>modifyRegistration(selected,false)}>{remainingPlaces(selected,data)===0?"Join waitlist":"Attend"}</Action>{canRegister(current,selected,data)&&<p className="ep-hint">{canRegister(current,selected,data)}</p>}</>}
              </div>
              <div className="cc-progress evs-seat-bar" role="progressbar" aria-label="Places taken" aria-valuemin={0} aria-valuemax={selected.capacity} aria-valuenow={activeRegistrations(selected.id,data).length}><span style={{width:Math.min(100,100*activeRegistrations(selected.id,data).length/Math.max(1,selected.capacity))+"%"}}/></div>
              {canManageEvent(selected)&&<div className="ep-compact-registration-manage">
                {selected.status!=="cancelled"&&<button type="button" className="ep-compact-cancel" disabled={savingAction} onClick={()=>cancelEvent(selected)}>Cancel event</button>}
              </div>}
              {waitlistedRegistrations(selected.id,data).length>0&&<small className="ep-compact-waitlist">{waitlistedRegistrations(selected.id,data).length} waitlisted</small>}
            </section></aside>
            </div>
            <article className="ep-panel ep-detail-copy">
              <div className="ed-detail-keyfacts"><span><CalendarDays size={19}/>{dateText(selected.startsAt)}</span><span><MapPin size={19}/>{selected.format==="online"?"Online event":selected.location}</span></div>
              <h2>About this event</h2><p>{selected.description}</p>
              <dl><div><dt>Starts</dt><dd>{dateText(selected.startsAt)}</dd></div><div><dt>Ends</dt><dd>{dateText(selected.endsAt)}</dd></div>
                {selected.format!=="online"&&<div><dt>Location</dt><dd>{selected.location} <a href={"https://www.google.com/maps/search/?api=1&query="+encodeURIComponent(selected.location)} target="_blank" rel="noopener noreferrer">Open in Maps</a></dd></div>}
                {selected.format!=="in_person"&&<div><dt>Online link</dt><dd>{activeRegistrations(selected.id,data).some(r=>r.userId===current.id)||canManageEvent(selected)?<a href={selected.onlineLink} target="_blank" rel="noopener noreferrer">Join online event</a>:"Available after RSVP"}</dd></div>}
                <div><dt>Organiser</dt><dd>{(()=>{const host=data.users.find(u=>u.email===selected.contactEmail);return host?.fullName?<>{host.fullName} · </>:null;})()}<a href={"mailto:"+selected.contactEmail}>{selected.contactEmail}</a></dd></div>
                {["open","waitlist","full"].includes(registrationState(selected,data,now))&&<div><dt>Available places</dt><dd>{remainingPlaces(selected,data)} of {selected.capacity}</dd></div>}
                {selected.deadline&&<div><dt>Registration closes</dt><dd>{dateText(selected.deadline)}</dd></div>}
              </dl>
              <section className="ep-event-about-community" aria-label="Event host and attendees">
                <div className="ep-event-host"><span>Hosted by</span><strong>{data.companies.find(company=>company.id===selected.companyId)?.name||"Event organization"}</strong></div>
                <div className="ep-event-attendees">
                  <div className="ep-event-attendee-heading"><strong>Who&apos;s going</strong><span>{activeRegistrations(selected.id,data).length} going</span></div>
                  <div className="ep-event-attendee-actions">
                    <GoingFaces event={selected} data={data} limit={5}/>
                    <button type="button" className="ep-button secondary" onClick={()=>setShowAttendees(open=>!open)} aria-expanded={showAttendees}>{showAttendees?"Hide attendees":"See attendees"}</button>
                  </div>
                  {showAttendees&&<div className="ed-bottom-attendee-list">{permittedAttendees.length?permittedAttendees.map(person=><span key={person.id}>{person.fullName}</span>):<span>No attendee names available.</span>}</div>}
                </div>
              </section>
            </article>
          </div>

        </>}
        {view==="event"&&selected&&eventAccess(current,selected,data)&&(selected.speakers||[]).length>0&&<div className="ed-detail-speakers cc-speakers-secondary"><SpeakerGallery speakers={selected.speakers||[]}/></div>}
        {view==="event"&&(!selected||!eventAccess(current,selected,data))&&<EmptyState title="Event not available" description="The event was not found or you do not have access."/>}
        {view==="people"&&current.role==="company_admin"&&!remote&&<>
          {(!isCountryAdmin||remote)&&<WorkspaceHeading eyebrow={company?.name.toUpperCase()||"COMPANY"} title="Your people" description="Manage employee accounts."/>}
          {remote&&remoteRole==="employee"&&<div className="ep-info" role="alert"><strong>Country access not assigned.</strong> A platform administrator must assign this company admin to a country under Global hierarchy before employee provisioning can be used.</div>}
          <div className="employee-list-actions ep-people-toolbar">
            <label>Status <select value={employeeFilter} onChange={e=>setEmployeeFilter(e.target.value)}><option>All</option><option value="active">Active</option><option value="suspended">Suspended</option></select></label>
            <button type="button" className="ep-export-button" onClick={()=>exportCsv("company-employees.csv",["Employee ID","Name","Email","Department","Job title","Phone","Role","Status"],companyPeople.map(p=>[employeeId(p),p.fullName,p.email,p.department,p.jobTitle||"",p.phone||"",p.role,p.status]))}><Download size={15}/> Export employees CSV</button>
          </div>
          {editingEmployeeId&&companyPeople.some(p=>p.id===editingEmployeeId&&p.role==="employee")&&<EmployeeEditor key={editingEmployeeId} person={companyPeople.find(p=>p.id===editingEmployeeId)!}
            onSave={values=>employeeAction("editEmployee",values)}
            onStatus={person=>employeeAction("changeEmployeeStatus",{userId:person.id,status:person.status==="active"?"suspended":"active"})}
            onClose={()=>setEditingEmployeeId(null)}/>}
          <PeopleDirectory people={employeeFilter==="All"?companyPeople:companyPeople.filter(p=>p.status===employeeFilter)}
            search={directorySearch} onSearch={setDirectorySearch} selfId={current.id} onRole={remote?changeRole:undefined}
            onEdit={remote?p=>setEditingEmployeeId(p.id):undefined}
            onResetPassword={remote?p=>void resetPassword(p):undefined}
            onStatus={remote?p=>{if(window.confirm((p.status==="active"?"Suspend ":"Reactivate ")+p.fullName+"? "+(p.status==="active"?"They will lose portal access until reactivated.":"Their portal access will be restored.")))void employeeAction("changeEmployeeStatus",{userId:p.id,status:p.status==="active"?"suspended":"active"});}:undefined}/>
        </>}
        {view==="companies"&&current.role==="platform_admin"&&<>
          {!chosenCompany&&companySection!=="other"?<>
            <WorkspaceHeading eyebrow="PARTNER MANAGEMENT" title="Companies" description="Manage partner details, employees and account requests."
              action={<Action onClick={()=>goto("companyForm")}><Plus size={17}/> Add company</Action>}/>
            <CompanyDirectory companies={availableCompanies} data={data} query={directorySearch} onQuery={setDirectorySearch} onSelect={c=>openCompany(c.id)}/>
            <div className="ep-actions"><Action kind="secondary" onClick={()=>openCompany(null,"other")}><Users size={17}/> Platform &amp; unassigned accounts ({unassignedAccounts.length}){unassignedAccounts.some(p=>!p.verified)&&" · "+unassignedAccounts.filter(p=>!p.verified).length+" pending"}</Action></div>
            {remote&&googleSignIn&&<AccessRequests companies={data.companies.filter(c=>c.status==="active")} onCreate={provisionAccount}/>}
            {remote&&<CompanyApplicationsAdmin onApproved={()=>{invalidateV3Workspace();void remoteRequest("refresh",{}).then(result=>{if(result.data)setData(result.data);});}}/>}
          </>:<>
            <button className="ep-back" onClick={()=>openCompany(null)}><ArrowLeft size={16}/> Back to companies</button>
            <WorkspaceHeading eyebrow="COMPANY MANAGEMENT" title={chosenCompany?.name||"Platform & unassigned accounts"} description={chosenCompany?chosenCompany.domains.join(", "):"Platform administrators and accounts without a company."}
              action={chosenCompany?<Chip tone={chosenCompany.status==="active"?"green":"red"}>{chosenCompany.status}</Chip>:undefined}/>
            {chosenCompany&&<div className="ep-actions" aria-label="Company management sections">
              <button type="button" aria-pressed={companySection==="accounts"} className={"ep-button "+(companySection==="accounts"?"primary":"secondary")} onClick={()=>openCompany(chosenCompany.id,"accounts")}><Users size={17}/> Accounts ({scopedCompanyAccounts.length})</button>
              <button type="button" aria-pressed={companySection==="details"} className={"ep-button "+(companySection==="details"?"primary":"secondary")} onClick={()=>openCompany(chosenCompany.id,"details")}><Building2 size={17}/> Edit company</button>
            </div>}
            {chosenCompany&&companySection==="details"?<>
              <CompanyEditor key={chosenCompany.id} embedded company={chosenCompany} data={data} onSave={saveCompany} onBack={()=>openCompany(chosenCompany.id)}/>
              <div className="ep-actions"><Action kind={chosenCompany.status==="active"?"danger":"secondary"} onClick={()=>changeCompanyStatus(chosenCompany)}>{chosenCompany.status==="active"?"Suspend company":"Reactivate company"}</Action></div>
              {remote&&<DeleteCompany key={chosenCompany.id+"-delete"} company={chosenCompany} accounts={scopedCompanyAccounts.length} events={data.events.filter(e=>e.companyId===chosenCompany.id).length} onDelete={async name=>{const result=await remoteRequest("deleteCompany",{companyId:chosenCompany.id,name});if(result.error)return result.error;invalidateV3Workspace();openCompany(null);if(result.data)setData(result.data);setNotice(name+" was deleted.");return null;}}/>}
            </>:<>
          {remote&&chosenCompany?.status==="active"&&<><div className="ep-actions evs-add-people"><Action onClick={()=>setProvisionOpen("employee")}><UserPlus size={17}/> Add employee</Action><Action kind="secondary" onClick={()=>setProvisionOpen("country_admin")}><UserPlus size={17}/> Add manager</Action></div>{provisionOpen&&<AccountProvision kind={provisionOpen} companies={[chosenCompany]} onClose={()=>setProvisionOpen(null)} onCreate={provisionAccount}/>}</>}
          {remote&&rootEditId&&data.users.some(p=>p.id===rootEditId&&p.role!=="platform_admin")&&<EmployeeEditor key={rootEditId} person={data.users.find(p=>p.id===rootEditId)!} onSave={async details=>{const result=await remoteRequest("rootAccountUpdate",details);if(result.error)return result.error;if(result.data)setData(result.data);invalidateV3Workspace();setNotice("Account details updated.");return null;}} onClose={()=>setRootEditId(null)}/>}
          {approvalPerson&&<AccountApproval key={approvalPerson.id} person={approvalPerson} companyName={data.companies.find(c=>c.id===approvalPerson.companyId)?.name||"Company"} onClose={()=>setApprovalPerson(null)} onApprove={async details=>{const result=await remoteRequest("approveUser",{userId:approvalPerson.id,...details});if(result.error)return result.error;if(result.data)setData(result.data);else await remoteRefresh();invalidateV3Workspace();setApprovalPerson(null);setNotice("Account approved. They can now sign in.");return null;}}/>}
              <AccountDirectory now={now} onEdit={remote?p=>setRootEditId(p.id):undefined} people={chosenCompany?scopedCompanyAccounts:unassignedAccounts} companies={data.companies} search={directorySearch} onSearch={setDirectorySearch} onStatus={changeUserStatus} onApprove={remote?approveUser:undefined} onReject={remote?rejectUser:undefined} onResetPassword={remote?p=>void resetPassword(p):undefined}/>
            </>}
          </>}
        </>}
        {view==="invitations"&&current.role==="platform_admin"&&<>
          <WorkspaceHeading eyebrow="PARTNER ACCESS" title="Admin invitations" description="Grant a manager access to a partner company. Roles are assigned from the invitation, never chosen at login."/>
          <div className="aw-two-col aw-invitation-layout">
            <WorkspaceSection title="Invite a manager" description="Choose an active company and enter the recipient's email.">
              <form className="ep-panel ep-invite-form aw-form-panel" onSubmit={invite}>
                <FormRow label="Partner company"><select required value={inviteCompany} onChange={e=>{setInviteCompany(e.target.value);const choices=inviteCountries.filter(c=>c.organization_id===e.target.value);setInviteCountry(choices.length===1?choices[0].code:"");}}><option value="">Select company</option>{data.companies.filter(c=>c.status==="active").map(c=><option value={c.id} key={c.id}>{c.name}</option>)}</select></FormRow>
                {remote&&<><FormRow label="Assigned country"><select required value={inviteCountry} onChange={e=>setInviteCountry(e.target.value)}><option value="">Select country</option>{inviteCountryOptions.map(c=><option key={c.code} value={c.code}>{c.name} ({c.code})</option>)}</select></FormRow>{inviteLoadFailed&&<p className="ep-error" role="alert">Countries could not be loaded. <button type="button" className="ep-button plain" onClick={()=>{invalidateV3Workspace();setInviteRetry(v=>v+1);}}>Try again</button></p>}{!inviteLoadFailed&&inviteCompany&&inviteCountryOptions.length===0&&<p className="ep-hint">Add a country for this company in Global hierarchy first.</p>}</>}
                <FormRow label="Manager name"><input required minLength={2} value={inviteName} onChange={e=>setInviteName(e.target.value)} placeholder="Manager full name"/></FormRow>
                <FormRow label="Manager email"><input required type="email" value={inviteEmail} onChange={e=>setInviteEmail(e.target.value)} placeholder="manager@company.example"/></FormRow>
                {inviteError&&<div className="ep-error" role="alert">{inviteError}</div>}
                <Action type="submit" disabled={remote&&(!inviteCountry||!inviteCountryOptions.length)}>Create manager invitation <ArrowRight size={16}/></Action>
                <p className="ep-hint">Copy the invitation from the history and share it privately by WhatsApp or email. The manager sets a password, submits a request and waits for platform administrator approval in Companies. No email service is required.</p>
              </form>
            </WorkspaceSection>
            <WorkspaceSection title="Invitation history" description="Invitations and their current status.">
              <InvitationDirectory invitations={data.invitations} companies={data.companies} onRevoke={invitation=>void revokeInvitation(invitation)} onCopy={invitation=>void copyInvitation(invitation)}/>
            </WorkspaceSection>
          </div>
        </>}
        {view==="profile"&&<>
          <div className="cc-page-heading"><div><div className="ed-eyebrow">YOUR ACCOUNT</div><h1>Profile & settings</h1><p>Account details, privacy and security in one place.</p></div>
            <div className="cc-page-actions"><button type="button" className="ep-button secondary" onClick={()=>{clearProfileDraft();setProfileMode(profileMode==="edit"?"view":"edit");}}> {profileMode==="edit"?"Close editor":"Edit profile"}</button><button type="button" className="ep-button secondary" onClick={()=>{clearProfileDraft();setProfileMode(profileMode==="security"?"view":"security");}}>Security</button></div>
          </div>
          <div className="aw-two-col aw-profile-layout cc-profile-layout">
            <div className="aw-profile-summary cc-profile-summary">
              <PersonAvatar person={current} size={88}/>
              {profileMode==="edit"&&<div className="cc-profile-photo-control" key={current.id}>
                <label className="cc-photo-upload"><input type="file" aria-label="Choose profile picture" accept="image/png,image/jpeg,image/webp" disabled={profilePhotoBusy} onChange={e=>{void uploadProfilePhoto(e.currentTarget.files?.[0]);e.currentTarget.value="";}}/><span>{profilePhotoBusy?"Processing…":current.avatarUrl?"Change photo":"Upload photo"}</span></label>
                {current.avatarUrl&&<button className="cc-photo-remove" type="button" disabled={profilePhotoBusy} onClick={()=>void removeProfilePhoto()}>Remove picture</button>}
                <small>JPG, PNG or WebP · Up to 20 MB</small>
                {photoError&&<p className="ep-error" role="alert">{photoError}</p>}{photoSuccess&&<p className="ep-success" role="status">{photoSuccess}</p>}
              </div>}
              <h2 title={current.fullName}>{current.fullName}</h2><p title={current.email}>{current.email}</p><span className="md-role">{isStateAdmin?"State admin":roleName(current.role)}</span>
              <div className="aw-profile-company"><span>Organization</span><strong>{company?.name||"Elixir Foundation"}</strong></div>
              <div className="aw-profile-company"><span>Department</span><strong>{current.department||"Not provided"}</strong></div>
              {current.jobTitle&&<div className="aw-profile-company"><span>Job title</span><strong>{current.jobTitle}</strong></div>}
            </div>
            <div className="cc-profile-content">
              {profileMode==="view"&&<section className="ep-panel cc-profile-readonly">
                <div className="cc-card-heading"><h2>Personal details</h2></div>
                <dl className="cc-profile-details">
                  <div><dt>Full name</dt><dd>{current.fullName}</dd></div><div><dt>Department</dt><dd>{current.department||"Not provided"}</dd></div>
                  <div><dt>Job title</dt><dd>{current.jobTitle||"Not provided"}</dd></div><div><dt>Phone</dt><dd>{current.phone||"Not provided"}</dd></div>
                  <div className="cc-detail-wide"><dt>Work email</dt><dd>{current.email}</dd></div>
                </dl>
                <InstallApp/><div className="cc-profile-preferences"><h3>Privacy</h3><label className="ep-check aw-privacy-setting"><input type="checkbox" checked={current.showInAttendeeLists!==false} onChange={e=>remote?void remoteAction("privacy",{visible:e.target.checked},"Privacy preference saved."):save({...data,users:data.users.map(u=>u.id===current.id?{...u,showInAttendeeLists:e.target.checked}:u)})}/> Show my name in attendee lists</label></div>
                <div className="cc-profile-preferences"><div className="cc-card-heading"><h3>Account security</h3><button type="button" className="ep-button secondary" onClick={()=>setProfileMode("security")}>Change password</button></div><p className="ep-hint">Manage your password separately from your profile details.</p></div>
                {!remote&&<details className="cc-demo-tools"><summary>Demo data tools</summary><p className="ep-hint">Only changes the fictional sample records in this browser.</p><div className="cc-page-actions"><button type="button" className="ep-button secondary" onClick={()=>{if(window.confirm("Reset every sample company, account and event in this browser?")){save(createDemoData());setSession(null);localStorage.removeItem(SESSION);}}}>Reset local demo</button><button type="button" className="ep-button secondary" onClick={()=>{const old=localStorage.getItem(STORE+"-before-expanded-demo");if(!old){flash("No previous demo backup is stored.");return;}const url=URL.createObjectURL(new Blob([old],{type:"application/json"}));const link=document.createElement("a");link.href=url;link.download="previous-demo-backup.json";link.click();URL.revokeObjectURL(url);}}>Download previous demo backup</button></div></details>}
                {profileSuccess&&<div className="ep-success" role="status">{profileSuccess}</div>}
              </section>}
              {profileMode==="view"&&effectiveLevel==="employee"&&<ProfileRecognition key={current.id} user={current} data={data} remote={remote} now={now} onAchievements={()=>goto("achievements")} onEvent={openEvent}/>}
              {profileMode==="edit"&&<form className="ep-panel ep-form aw-profile-form" onSubmit={profileSave}>
                <div className="cc-card-heading"><h2>Edit profile</h2><button type="button" className="ep-button secondary" onClick={()=>{setProfileMode("view");setProfileName(null);setProfileDepartment(null);setProfileJobTitle(null);setProfilePhone(null);setProfileError("");}}>Cancel</button></div>
                <div className="ep-form-grid"><FormRow label="Full name"><input required minLength={2} maxLength={100} value={profileName??current.fullName} onChange={e=>setProfileName(e.target.value)}/></FormRow>
                <FormRow label="Department"><input value={profileDepartment??current.department} onChange={e=>setProfileDepartment(e.target.value)}/></FormRow></div>
                <div className="ep-form-grid"><FormRow label="Job title"><input maxLength={100} value={profileJobTitle??current.jobTitle??""} onChange={e=>setProfileJobTitle(e.target.value)}/></FormRow>
                <FormRow label="Phone (optional)"><input type="tel" maxLength={25} value={profilePhone??current.phone??""} onChange={e=>setProfilePhone(e.target.value)}/></FormRow></div>
                <FormRow label="Work email (managed by organization)"><input value={current.email} disabled/></FormRow>
                {profileError&&<div className="ep-error" role="alert">{profileError}</div>}
                <div className="cc-page-actions"><Action type="submit">Save profile <ArrowRight size={16}/></Action></div>
              </form>}
              {profileMode==="security"&&<form className="ep-panel ep-form aw-profile-form" onSubmit={profileSave}>
                <div className="cc-card-heading"><h2>Change password</h2><button type="button" className="ep-button secondary" onClick={()=>{setProfileMode("view");setProfileError("");setProfilePw("");setProfilePwConfirm("");setProfileCurrentPw("");}}>Cancel</button></div>
                <p className="ep-hint">{remote?"Choose a unique password with at least 12 characters.":"This is a browser-only demo. Do not use your real work password."}</p>
                {remote&&<FormRow label="Current password"><input type="password" required autoComplete="current-password" value={profileCurrentPw} onChange={e=>setProfileCurrentPw(e.target.value)}/></FormRow>}
                <FormRow label="New password"><input type="password" required minLength={remote?12:6} autoComplete="new-password" value={profilePw} onChange={e=>setProfilePw(e.target.value)}/></FormRow>
                <FormRow label="Confirm new password"><input type="password" required minLength={remote?12:6} autoComplete="new-password" value={profilePwConfirm} onChange={e=>setProfilePwConfirm(e.target.value)}/></FormRow>
                {profileError&&<div className="ep-error" role="alert">{profileError}</div>}
                <div className="cc-page-actions"><Action type="submit">Update password</Action></div>
              </form>}
            </div>
          </div>
        </>}
        <footer className="ep-footer">{portalBrand} · Team events and experiences</footer>
      </main>
    </div>
  </div>;
}
