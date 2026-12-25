import "server-only";
import { NextRequest } from "next/server";
import {
  databaseEnabled,
  getSessionWithMembership
} from "@/server/db/server";

export async function googleMailAdmin(req: NextRequest) {
  if (!databaseEnabled()) return null;

  const session = await getSessionWithMembership(
    req.cookies.get("elixir_session")?.value
  );

  if (!session) return null;

  const user = session.user;

  if (
    user.role !== "platform_admin" ||
    user.status !== "active" ||
    !user.verified ||
    user.mustChangePassword
  ) {
    return null;
  }

  return user;
}

/** The verified address inside Google's ID token, or null if any claim is wrong. */
export function idTokenEmail(token: unknown, clientId: string): string | null {
  if (typeof token !== "string") return null;
  try {
    const c = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8"));
    const issued = ["https://accounts.google.com", "accounts.google.com"].includes(c.iss);
    return issued && c.aud === clientId && c.exp * 1000 > Date.now() && c.email_verified === true && typeof c.email === "string"
      ? c.email.toLowerCase()
      : null;
  } catch {
    return null;
  }
}
