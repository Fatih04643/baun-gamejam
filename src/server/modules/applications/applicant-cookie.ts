import "server-only";
import { cookies } from "next/headers";
import { isProduction } from "@/server/env";

/** Başvuru sahibinin (hesapsız) erişim token'ını taşıyan çerez. */
const NAME = "applicant_access";

export async function readApplicantToken(): Promise<string | undefined> {
  return (await cookies()).get(NAME)?.value;
}

export async function writeApplicantToken(token: string, maxAgeSeconds: number): Promise<void> {
  (await cookies()).set(NAME, token, {
    httpOnly: true,
    secure: isProduction(),
    sameSite: "lax",
    path: "/",
    maxAge: maxAgeSeconds,
  });
}

export async function clearApplicantToken(): Promise<void> {
  (await cookies()).delete(NAME);
}
