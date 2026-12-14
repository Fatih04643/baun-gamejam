/**
 * HTML5 oyun oynatıcısı. iframe `sandbox="allow-scripts"` (allow-same-origin YOK) ile ve oyun dosyaları
 * ayrıca sunucudan `CSP: sandbox` başlığıyla gelir → çift katmanlı izolasyon. Oyun, uygulamanın çerezlerine,
 * oturumuna, DOM'una erişemez; üst sayfayı yönlendiremez.
 */
export function GamePlayer({ token, title }: { token: string; title: string }) {
  const src = `/oyun-calistir/${token}/index.html`;
  return (
    <div className="space-y-2">
      <div className="aspect-video w-full overflow-hidden rounded-xl border border-border bg-black">
        <iframe
          src={src}
          title={`${title} — oyun`}
          sandbox="allow-scripts allow-pointer-lock"
          referrerPolicy="no-referrer"
          loading="lazy"
          className="h-full w-full"
        />
      </div>
      <p className="text-xs text-muted">
        Oyun izole bir ortamda çalışır; site hesabınıza ve verilerinize erişemez.{" "}
        <a href={src} target="_blank" rel="noopener noreferrer" className="underline">Tam sayfada aç ↗</a>
      </p>
    </div>
  );
}
