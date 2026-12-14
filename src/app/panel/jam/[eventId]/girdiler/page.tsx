import type { Metadata } from "next";
import { getActor, requirePageSession } from "@/server/auth/guards";
import { orNotFound } from "@/server/page-errors";
import { getCreativeForm } from "@/server/modules/jam/creative.service";
import { formatDateTime } from "@/lib/format";
import { ActionForm } from "@/components/action-form";
import { saveCreativeAction } from "../../actions";
import { cardClass, inputClass } from "../../labels";

export const metadata: Metadata = { title: "Yaratıcı girdilerim" };

export default async function CreativePage({ params }: { params: Promise<{ eventId: string }> }) {
  const { eventId } = await params;
  const actor = await getActor((await requirePageSession()).user);
  const form = await orNotFound(getCreativeForm(actor, eventId));
  const value = (kind: string, slot: number) => form.inputs.find((i) => i.kind === kind && i.slot === slot)?.value ?? "";
  const filled = form.inputs.length;
  const total = form.config.conceptCount + form.config.colorCount + form.config.sentenceCount;
  const range = (n: number) => Array.from({ length: n }, (_, i) => i);

  return (
    <div className="max-w-2xl space-y-4">
      <div className={cardClass}>
        <p className="text-sm">
          Takımlar oluşturulduktan sonra takım arkadaşlarınızın girdileriyle birlikte Game Jam teması için ilham kaynağı olacak.
          Girdileriniz takım oluşana kadar kimseyle paylaşılmaz; sonra yalnızca kendi takımınız görür.
        </p>
        <p className="mt-2 text-sm">
          Doldurulan: <strong>{filled}/{total}</strong>
          {form.deadline && <> · Son tarih: <strong>{formatDateTime(form.deadline)}</strong></>}
        </p>
        {!form.editable && (
          <p className="mt-2 text-sm text-danger">
            {form.teamsFormed ? "Takımlar oluşturuldu; girdiler kilitlendi." : "Son tarih geçti; girdiler artık değiştirilemez."}
          </p>
        )}
      </div>

      <ActionForm action={saveCreativeAction} hidden={{ eventId }} submitLabel="Girdilerimi kaydet" successText="Kaydedildi." className={cardClass}>
        <fieldset disabled={!form.editable} className="space-y-4">
          <div className="space-y-2">
            <legend className="font-medium">Kavramlar</legend>
            {range(form.config.conceptCount).map((i) => (
              <label key={i} className="block text-sm">
                {i + 1}. kavram
                <input name="concept" defaultValue={value("CONCEPT", i)} maxLength={60} className={inputClass} placeholder="ör. yerçekimi" />
              </label>
            ))}
          </div>
          <div className="space-y-2">
            <p className="font-medium">Renkler</p>
            <div className="flex flex-wrap gap-4">
              {range(form.config.colorCount).map((i) => (
                <label key={i} className="flex items-center gap-2 text-sm">
                  {i + 1}. renk
                  <input type="color" name="color" defaultValue={value("COLOR", i) || "#000000"} className="h-10 w-16 cursor-pointer rounded border border-border bg-surface" />
                </label>
              ))}
            </div>
          </div>
          <div className="space-y-2">
            <p className="font-medium">Cümle</p>
            {range(form.config.sentenceCount).map((i) => (
              <label key={i} className="block text-sm">
                {i + 1}. cümle
                <textarea name="sentence" defaultValue={value("SENTENCE", i)} maxLength={300} rows={2} className={inputClass} />
              </label>
            ))}
          </div>
        </fieldset>
      </ActionForm>
    </div>
  );
}
