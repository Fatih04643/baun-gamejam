import { z } from "zod";
import { passwordSchema } from "@/server/auth/password";

export const loginSchema = z.object({
  email: z.email("Geçerli bir e-posta girin.").trim().toLowerCase().max(254),
  // Girişte uzunluk kuralı uygulanmaz (eski parolalar); yalnızca makul bir üst sınır.
  password: z.string().min(1, "Şifre gerekli.").max(128),
});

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
