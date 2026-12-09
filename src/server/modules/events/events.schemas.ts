import { z } from "zod";
import { eventSettingsSchema } from "./event-settings";

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : undefined));

const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Renk #RRGGBB biçiminde olmalı.");

export const quotasSchema = z.object({
  PROGRAMMER: z.object({ seats: z.int().min(0).max(1000), waitlistSize: z.int().min(0).max(1000).default(0) }),
  DESIGNER: z.object({ seats: z.int().min(0).max(1000), waitlistSize: z.int().min(0).max(1000).default(0) }),
});

export const phaseSchema = z
  .object({
    type: z.enum(["APPLICATION", "TRAINING", "COMPETITION", "RESULTS"]),
    startsAt: z.coerce.date(),
    endsAt: z.coerce.date(),
    isVisible: z.boolean().default(true),
  })
  .refine((p) => p.endsAt > p.startsAt, { path: ["endsAt"], message: "Bitiş başlangıçtan sonra olmalı." });

export const createEventSchema = z.object({
  name: z.string().trim().min(3, "Etkinlik adı en az 3 karakter olmalı.").max(120),
  year: z.coerce.number().int().min(2000).max(2100),
  slug: z
    .string()
    .trim()
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Yalnızca küçük harf, rakam ve tire kullanılabilir.")
    .max(80)
    .optional(),
  description: z.string().trim().min(10, "Açıklama en az 10 karakter olmalı.").max(5000),
  location: optionalText(200),
  contactEmail: z.email().optional().or(z.literal("").transform(() => undefined)),
  contactPhone: optionalText(30),
  rules: optionalText(10000),
  quotas: quotasSchema.default({
    PROGRAMMER: { seats: 16, waitlistSize: 8 },
    DESIGNER: { seats: 8, waitlistSize: 4 },
  }),
  phases: z.array(phaseSchema).max(4).default([]),
});
export type CreateEventInput = z.input<typeof createEventSchema>;

export const updateEventSchema = createEventSchema
  .omit({ slug: true, quotas: true, phases: true })
  .partial()
  .extend({
    quotas: quotasSchema.optional(),
    phases: z.array(phaseSchema).max(4).optional(),
    settings: eventSettingsSchema.optional(),
  });

export const copyEventSchema = z.object({
  sourceEventId: z.uuid(),
  name: createEventSchema.shape.name,
  year: createEventSchema.shape.year,
});

export const themeSchema = z.object({
  primaryColor: hexColor,
  secondaryColor: hexColor,
  backgroundColor: hexColor,
  fontFamily: z.enum(["Inter", "Poppins", "Space Grotesk", "Nunito", "Roboto Slab"]),
  layout: z
    .object({
      sections: z
        .array(z.enum(["hero", "countdown", "about", "program", "instructors", "organizers", "sponsors", "faq"]))
        .default(["hero", "countdown", "about", "program", "faq"]),
    })
    .prefault({}),
});
export type ThemeInput = z.input<typeof themeSchema>;

export const statusChangeSchema = z.object({
  status: z.enum(["DRAFT", "PUBLISHED", "ARCHIVED"]),
});
