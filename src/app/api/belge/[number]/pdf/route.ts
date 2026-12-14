import { route } from "@/server/http";
import { getActor, requireSession } from "@/server/auth/guards";
import { downloadResponse, MIME } from "@/server/download";
import { getCertificatePdf } from "@/server/modules/certificates/certificates.service";

/** Belge PDF'i: yalnızca belge sahibi veya o etkinliğin belge yöneticisi; iptal edilmiş belge sahibine verilmez. */
export const GET = route<{ params: Promise<{ number: string }> }>(async (_request, { params }) => {
  const actor = await getActor((await requireSession()).user);
  const { buffer, fileName } = await getCertificatePdf(actor, (await params).number);
  return downloadResponse(buffer, MIME.pdf, fileName);
});
