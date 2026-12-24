import type {NextRequest} from "next/server";
import type {Person} from "@/lib/portal-model";
/** A signed-in request to POST /api/portal. Handlers return null when the action isn't theirs. */
export type ActionContext={action:string;args:Record<string,unknown>;user:Person;req:NextRequest};
