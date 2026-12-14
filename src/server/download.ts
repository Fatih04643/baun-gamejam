import "server-only";

/** İndirme yanıtı: güvenli dosya adı, nosniff, önbelleğe alınmaz, tarayıcıda betik olarak çalışamaz. */
export function downloadResponse(body: Buffer | string, mimeType: string, fileName: string) {
  const asciiName = fileName.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  const data = typeof body === "string" ? new TextEncoder().encode(body) : new Uint8Array(body);
  return new Response(data, {
    headers: {
      "Content-Type": mimeType,
      "Content-Disposition": `attachment; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(fileName)}`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    },
  });
}

export const MIME = {
  csv: "text/csv; charset=utf-8",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pdf: "application/pdf",
} as const;
