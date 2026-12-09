import type { Metadata } from "next";
import { ResetRequestForm } from "./reset-request-form";

export const metadata: Metadata = { title: "Şifremi unuttum" };

export default function ForgotPasswordPage() {
  return (
    <div className="mx-auto max-w-sm space-y-6 rounded-xl border border-border bg-surface p-6">
      <div>
        <h1 className="text-xl font-semibold">Şifremi unuttum</h1>
        <p className="text-sm text-muted">Hesabınızın e-postasını girin; 30 dakika geçerli bir sıfırlama bağlantısı göndereceğiz.</p>
      </div>
      <ResetRequestForm />
    </div>
  );
}
