"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { runAction, type ActionResult } from "@/server/action";
import { getClientIp } from "@/server/http";
import { db } from "@/server/db";
import { revokeToken } from "@/server/auth/one-time-tokens";
import {
  requestEmailVerification,
  submitApplication,
  withdrawApplication,
} from "@/server/modules/applications/applicant.service";
import { clearApplicantToken, readApplicantToken } from "@/server/modules/applications/applicant-cookie";
import { OPTIONAL_CORE_FIELDS } from "@/server/modules/applications/applications.schemas";

const str = (fd: FormData, key: string) => {
  const v = fd.get(key);
  return typeof v === "string" ? v : "";
};

export async function requestVerificationAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const ip = getClientIp(await headers());
    await requestEmailVerification(str(formData, "slug"), { email: formData.get("email") }, ip);
  });
}

const CORE_FIELDS = ["fullName", "studentNumber", "phone", "facultyId", "departmentId", "classYear", "gpa", "category"] as const;

/** FormData → düz nesne. Ek alanlar "extra.<anahtar>" adıyla gelir; çoklu seçimler dizi olarak toplanır. */
function collectApplication(formData: FormData): Record<string, unknown> {
  const input: Record<string, unknown> = {};
  for (const key of [...CORE_FIELDS, ...OPTIONAL_CORE_FIELDS]) input[key] = str(formData, key);
  const extra: Record<string, unknown> = {};
  for (const key of new Set([...formData.keys()].filter((k) => k.startsWith("extra.")))) {
    const values = formData.getAll(key).filter((v): v is string => typeof v === "string");
    extra[key.slice(6)] = values.length > 1 ? values : (values[0] ?? "");
  }
  input.extra = extra;
  return input;
}

export async function submitApplicationAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const slug = str(formData, "slug");
  return runAction(async () => {
    const ip = getClientIp(await headers());
    const transcript = formData.get("transcript");
    await submitApplication(
      slug,
      await readApplicantToken(),
      collectApplication(formData),
      transcript instanceof File ? transcript : null,
      ip,
    );
    revalidatePath(`/etkinlik/${slug}/basvuru`);
    redirect(`/etkinlik/${encodeURIComponent(slug)}/basvuru?durum=kaydedildi`);
  });
}

export async function withdrawApplicationAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const slug = str(formData, "slug");
  return runAction(async () => {
    await withdrawApplication(slug, await readApplicantToken(), getClientIp(await headers()));
    revalidatePath(`/etkinlik/${slug}/basvuru`);
  });
}

/** Başvuru erişim oturumunu kapatır (ortak bilgisayarlar için). */
export async function applicantLogoutAction(formData: FormData): Promise<void> {
  const token = await readApplicantToken();
  if (token) await revokeToken(db, token);
  await clearApplicantToken();
  redirect(`/etkinlik/${encodeURIComponent(str(formData, "slug"))}`);
}
