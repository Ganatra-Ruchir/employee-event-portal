import type {NextRequest} from "next/server";
import {databaseEnabled} from "@/server/db/server";
import {finishLogin,googleLoginEnabled,startLogin} from "@/server/modules/speakers/google-login";
export const dynamic="force-dynamic";
export async function GET(req:NextRequest){return databaseEnabled()&&googleLoginEnabled()?startLogin():finishLogin(req,"unavailable");}
