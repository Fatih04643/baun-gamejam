"use server";

import { redirect } from "next/navigation";
import { runAction, type ActionResult } from "@/server/action";
import { verifyApplicantEmail } from "@/server/modules/applications/applicant.service";
import { writeApplicantToken } from "@/server/modules/applications/applicant-cookie";

/**
 * Doğrulama bağlantısı GET ile değil, kullanıcının bastığı düğmeyle (POST) tüketilir:
 * e-posta güvenlik tarayıcılarının bağlantıyı önceden açması token'ı harcamaz.
 */
export async function verifyEmailAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const token = formData.get("token");
    const result = await verifyApplicantEmail(typeof token === "string" ? token : "");
    await writeApplicantToken(result.accessToken, result.maxAgeSeconds);
    redirect(`/etkinlik/${encodeURIComponent(result.eventSlug)}/basvuru`);
  });
}
