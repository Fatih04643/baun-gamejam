import { z } from "zod";
import { passwordSchema } from "@/server/auth/password";
import { emailField } from "@/lib/validation";

export const loginSchema = z.object({
  email: emailField(),
  // Girişte uzunluk kuralı uygulanmaz (eski parolalar); yalnızca makul bir üst sınır.
  password: z.string().min(1, "Şifre gerekli.").max(128),
});

/** Aktivasyon ve şifre sıfırlama: token + yeni şifre. */
export const setPasswordSchema = z
  .object({
    token: z.string().min(10).max(100),
    newPassword: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((v) => v.newPassword === v.confirmPassword, {
    path: ["confirmPassword"],
    message: "Şifreler eşleşmiyor.",
  });

export const passwordResetRequestSchema = z.object({ email: emailField() });

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "Mevcut şifre gerekli.").max(128),
    newPassword: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((v) => v.newPassword === v.confirmPassword, {
    path: ["confirmPassword"],
    message: "Şifreler eşleşmiyor.",
  })
  .refine((v) => v.newPassword !== v.currentPassword, {
    path: ["newPassword"],
    message: "Yeni şifre mevcut şifreyle aynı olamaz.",
  });
