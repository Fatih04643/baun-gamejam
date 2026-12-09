"use client";

import { useActionState, useState } from "react";
import { FormError, fieldErrors, SubmitButton, useKeepValuesSubmit } from "@/components/form";
import { submitApplicationAction } from "./actions";

interface FieldConfig {
  key: string;
  label: string;
  type: "TEXT" | "TEXTAREA" | "URL" | "NUMBER" | "SELECT" | "MULTISELECT" | "CHECKBOX";
  isRequired: boolean;
  options: { choices?: string[] } | null;
}

interface Faculty {
  id: string;
  name: string;
  departments: { id: string; name: string }[];
}

export interface ApplicationDefaults {
  fullName: string;
  studentNumber: string;
  phone: string;
  facultyId: string;
  departmentId: string;
  classYear: number;
  gpa: string;
  category: "PROGRAMMER" | "DESIGNER";
  githubUrl: string | null;
  portfolioUrl: string | null;
  experience: string | null;
  technologies: string | null;
  motivation: string | null;
  extraAnswers: Record<string, unknown>;
}

const OPTIONAL_CORE = new Set(["githubUrl", "portfolioUrl", "experience", "technologies", "motivation"]);
const inputClass = "w-full rounded-md border border-border bg-surface px-3 py-2 aria-[invalid]:border-danger";

function Label({ htmlFor, children, required }: { htmlFor: string; children: React.ReactNode; required?: boolean }) {
  return (
    <label htmlFor={htmlFor} className="block text-sm font-medium">
      {children}
      {required && <span className="text-danger" aria-hidden> *</span>}
    </label>
  );
}

function ErrorText({ id, messages }: { id: string; messages?: string[] }) {
  return messages?.[0] ? <p id={id} className="text-sm text-danger">{messages[0]}</p> : null;
}

export function ApplicationForm({
  slug,
  faculties,
  fieldConfigs,
  transcriptMaxMb,
  defaults,
}: {
  slug: string;
  faculties: Faculty[];
  fieldConfigs: FieldConfig[];
  transcriptMaxMb: number;
  defaults: ApplicationDefaults | null;
}) {
  const [state, formAction, pending] = useActionState(submitApplicationAction, null);
  const onSubmit = useKeepValuesSubmit(formAction);
  const [facultyId, setFacultyId] = useState(defaults?.facultyId ?? "");
  const departments = faculties.find((f) => f.id === facultyId)?.departments ?? [];
  const isUpdate = defaults !== null;

  const err = (name: string) => fieldErrors(state, name);
  const a11y = (name: string) => ({
    id: name,
    name,
    "aria-invalid": err(name) ? true : undefined,
    "aria-describedby": err(name) ? `${name}-hata` : undefined,
  });

  const optionalCore = fieldConfigs.filter((f) => OPTIONAL_CORE.has(f.key));
  const extras = fieldConfigs.filter((f) => !OPTIONAL_CORE.has(f.key));

  return (
    <form onSubmit={onSubmit} className="space-y-8" noValidate encType="multipart/form-data">
      <FormError state={state} />
      <input type="hidden" name="slug" value={slug} />

      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-2 text-lg font-semibold">Kişisel ve akademik bilgiler</legend>

        <div className="space-y-1 sm:col-span-2">
          <Label htmlFor="fullName" required>Ad soyad</Label>
          <input {...a11y("fullName")} autoComplete="name" defaultValue={defaults?.fullName} className={inputClass} />
          <ErrorText id="fullName-hata" messages={err("fullName")} />
        </div>

        <div className="space-y-1">
          <Label htmlFor="studentNumber" required>Öğrenci numarası</Label>
          <input {...a11y("studentNumber")} inputMode="numeric" defaultValue={defaults?.studentNumber} className={inputClass} />
          <ErrorText id="studentNumber-hata" messages={err("studentNumber")} />
        </div>

        <div className="space-y-1">
          <Label htmlFor="phone" required>Cep telefonu</Label>
          <input {...a11y("phone")} type="tel" autoComplete="tel" placeholder="05XX XXX XX XX" defaultValue={defaults?.phone} className={inputClass} />
          <ErrorText id="phone-hata" messages={err("phone")} />
        </div>

        <div className="space-y-1">
          <Label htmlFor="facultyId" required>Fakülte / yüksekokul</Label>
          <select {...a11y("facultyId")} value={facultyId} onChange={(e) => setFacultyId(e.target.value)} className={inputClass}>
            <option value="">Seçin</option>
            {faculties.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
          </select>
          <ErrorText id="facultyId-hata" messages={err("facultyId")} />
        </div>

        <div className="space-y-1">
          <Label htmlFor="departmentId" required>Bölüm</Label>
          <select
            key={facultyId}
            {...a11y("departmentId")}
            defaultValue={facultyId === defaults?.facultyId ? defaults.departmentId : ""}
            disabled={!facultyId}
            className={inputClass}
          >
            <option value="">{facultyId ? "Seçin" : "Önce fakülte seçin"}</option>
            {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
          <ErrorText id="departmentId-hata" messages={err("departmentId")} />
        </div>

        <div className="space-y-1">
          <Label htmlFor="classYear" required>Sınıf</Label>
          <select {...a11y("classYear")} defaultValue={defaults?.classYear?.toString() ?? ""} className={inputClass}>
            <option value="">Seçin</option>
            {[1, 2, 3, 4, 5, 6].map((y) => <option key={y} value={y}>{y}. sınıf</option>)}
          </select>
          <ErrorText id="classYear-hata" messages={err("classYear")} />
        </div>

        <div className="space-y-1">
          <Label htmlFor="gpa" required>Genel not ortalaması (4&apos;lük)</Label>
          <input {...a11y("gpa")} inputMode="decimal" placeholder="3,25" defaultValue={defaults?.gpa} className={inputClass} />
          <ErrorText id="gpa-hata" messages={err("gpa")} />
        </div>

        <div className="space-y-2 sm:col-span-2" role="radiogroup" aria-labelledby="category-label">
          <p id="category-label" className="text-sm font-medium">Kategori<span className="text-danger" aria-hidden> *</span></p>
          <div className="flex flex-wrap gap-3">
            {[
              { value: "PROGRAMMER", label: "Programcı" },
              { value: "DESIGNER", label: "Tasarımcı" },
            ].map((c) => (
              <label key={c.value} className="flex cursor-pointer items-center gap-2 rounded-md border border-border px-4 py-2 has-[:checked]:border-brand">
                <input type="radio" name="category" value={c.value} defaultChecked={defaults?.category === c.value} />
                {c.label}
              </label>
            ))}
          </div>
          <ErrorText id="category-hata" messages={err("category")} />
        </div>

        <div className="space-y-1 sm:col-span-2">
          <Label htmlFor="transcript" required={!isUpdate}>Transkript (PDF, en fazla {transcriptMaxMb} MB)</Label>
          <input {...a11y("transcript")} type="file" accept="application/pdf,.pdf" className="block w-full text-sm" />
          {isUpdate && <p className="text-xs text-muted">Yeni dosya seçmezseniz mevcut transkriptiniz korunur.</p>}
          <ErrorText id="transcript-hata" messages={err("transcript")} />
        </div>
      </fieldset>

      {(optionalCore.length > 0 || extras.length > 0) && (
        <fieldset className="grid gap-4">
          <legend className="mb-2 text-lg font-semibold">Deneyim ve motivasyon</legend>
          {optionalCore.map((f) => {
            const value = (defaults?.[f.key as keyof ApplicationDefaults] as string | null | undefined) ?? "";
            return (
              <div key={f.key} className="space-y-1">
                <Label htmlFor={f.key} required={f.isRequired}>{f.label}</Label>
                {f.type === "TEXTAREA" ? (
                  <textarea {...a11y(f.key)} rows={4} defaultValue={value} className={inputClass} maxLength={2000} />
                ) : (
                  <input {...a11y(f.key)} type="url" placeholder={f.key === "githubUrl" ? "https://github.com/kullanici-adi" : "https://"} defaultValue={value} className={inputClass} />
                )}
                <ErrorText id={`${f.key}-hata`} messages={err(f.key)} />
              </div>
            );
          })}
          {extras.map((f) => {
            const name = `extra.${f.key}`;
            const value = defaults?.extraAnswers?.[f.key];
            const choices = f.options?.choices ?? [];
            return (
              <div key={f.key} className="space-y-1">
                <Label htmlFor={name} required={f.isRequired}>{f.label}</Label>
                {f.type === "TEXTAREA" && <textarea id={name} name={name} rows={3} defaultValue={String(value ?? "")} className={inputClass} />}
                {(f.type === "TEXT" || f.type === "URL" || f.type === "NUMBER") && (
                  <input id={name} name={name} type={f.type === "URL" ? "url" : f.type === "NUMBER" ? "number" : "text"} defaultValue={String(value ?? "")} className={inputClass} />
                )}
                {f.type === "SELECT" && (
                  <select id={name} name={name} defaultValue={String(value ?? "")} className={inputClass}>
                    <option value="">Seçin</option>
                    {choices.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                )}
                {f.type === "MULTISELECT" && (
                  <div className="flex flex-wrap gap-3">
                    {choices.map((c) => (
                      <label key={c} className="flex items-center gap-2 text-sm">
                        <input type="checkbox" name={name} value={c} defaultChecked={Array.isArray(value) && value.includes(c)} /> {c}
                      </label>
                    ))}
                  </div>
                )}
                {f.type === "CHECKBOX" && <input id={name} name={name} type="checkbox" defaultChecked={value === true} />}
                <ErrorText id={`${name}-hata`} messages={err(`extra.${f.key}`) ?? err(f.key)} />
              </div>
            );
          })}
        </fieldset>
      )}

      <div className="max-w-xs">
        <SubmitButton pending={pending} pendingText="Kaydediliyor…">{isUpdate ? "Başvurumu güncelle" : "Başvuruyu gönder"}</SubmitButton>
      </div>
    </form>
  );
}
