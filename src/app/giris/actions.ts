"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { runAction, type ActionResult } from "@/server/action";
import { getClientIp } from "@/server/http";
import { getCurrentSession } from "@/server/auth/session";
import { requireSession } from "@/server/auth/guards";
import { changePassword, login, logout } from "@/server/modules/auth/auth.service";
import { safeRedirectPath } from "@/lib/format";

export async function loginAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const h = await headers();
    const result = await login(
      { email: formData.get("email"), password: formData.get("password") },
      { ipAddress: getClientIp(h), userAgent: h.get("user-agent") ?? undefined },
    );
    redirect(result.mustChangePassword ? "/hesap/sifre?zorunlu=1" : safeRedirectPath(formData.get("next")));
  });
}

export async function logoutAction(): Promise<void> {
  await logout(await getCurrentSession());
  redirect("/");
}

export async function changePasswordAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const session = await requireSession({ allowPendingPasswordChange: true });
    await changePassword(
      session,
      {
        currentPassword: formData.get("currentPassword"),
        newPassword: formData.get("newPassword"),
        confirmPassword: formData.get("confirmPassword"),
      },
      getClientIp(await headers()),
    );
    redirect("/panel");
  });
}
