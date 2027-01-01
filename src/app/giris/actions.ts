"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { runAction, type ActionResult } from "@/server/action";
import { getClientIp } from "@/server/http";
import { getCurrentSession } from "@/server/auth/session";
import { requireSession } from "@/server/auth/guards";
import {
  activateAccount,
  changePassword,
  login,
  logout,
  requestPasswordReset,
  resetPassword,
} from "@/server/modules/auth/auth.service";
import { demoLogin } from "@/server/modules/auth/demo-login";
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

export async function demoLoginAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const h = await headers();
    await demoLogin(formData.get("role"), { ipAddress: getClientIp(h), userAgent: h.get("user-agent") ?? undefined });
    redirect("/panel");
  });
}

export async function logoutAction(): Promise<void> {
  await logout(await getCurrentSession());
  redirect("/");
}

const passwordFields = (formData: FormData) => ({
  token: formData.get("token"),
  newPassword: formData.get("newPassword"),
  confirmPassword: formData.get("confirmPassword"),
});

export async function activateAccountAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const h = await headers();
    await activateAccount(passwordFields(formData), {
      ipAddress: getClientIp(h),
      userAgent: h.get("user-agent") ?? undefined,
    });
    redirect("/panel");
  });
}

export async function requestPasswordResetAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  return runAction(async () => {
    await requestPasswordReset({ email: formData.get("email") }, getClientIp(await headers()));
  });
}

export async function resetPasswordAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  return runAction(async () => {
    await resetPassword(passwordFields(formData), getClientIp(await headers()));
    redirect("/giris?sifre=yenilendi");
  });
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
