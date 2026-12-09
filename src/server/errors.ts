import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";

/**
 * Merkezi hata yönetimi.
 * İş katmanı yalnızca AppError fırlatır; HTTP/Server Action katmanı bunu güvenli bir yanıta çevirir.
 * Beklenmeyen hataların ayrıntısı (stack, SQL, dosya yolu) istemciye ASLA gönderilmez.
 */
export type ErrorCode =
  | "VALIDATION"
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "CONFLICT"
  | "RATE_LIMITED"
  | "INTERNAL";

const HTTP_STATUS: Record<ErrorCode, number> = {
  VALIDATION: 400,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  RATE_LIMITED: 429,
  INTERNAL: 500,
};

export type FieldErrors = Record<string, string[] | undefined>;

export class AppError extends Error {
  constructor(
    public readonly code: ErrorCode,
    message: string,
    public readonly fieldErrors?: FieldErrors,
  ) {
    super(message);
    this.name = "AppError";
  }

  get status(): number {
    return HTTP_STATUS[this.code];
  }
}

export const errors = {
  validation: (message = "Gönderilen bilgiler geçersiz.", fieldErrors?: FieldErrors) =>
    new AppError("VALIDATION", message, fieldErrors),
  unauthenticated: (message = "Bu işlem için giriş yapmalısınız.") =>
    new AppError("UNAUTHENTICATED", message),
  forbidden: (message = "Bu işlem için yetkiniz yok.") => new AppError("FORBIDDEN", message),
  notFound: (message = "Kayıt bulunamadı.") => new AppError("NOT_FOUND", message),
  conflict: (message: string) => new AppError("CONFLICT", message),
  rateLimited: (message = "Çok fazla deneme yapıldı. Lütfen daha sonra tekrar deneyin.") =>
    new AppError("RATE_LIMITED", message),
};

/** zod doğrulama hatasını alan bazlı hata mesajlarına çevirir. */
export function fromZodError(error: z.ZodError): AppError {
  const flattened = z.flattenError(error);
  return errors.validation("Formdaki hataları düzeltin.", flattened.fieldErrors as FieldErrors);
}

/** Şema ile doğrular; hata durumunda AppError fırlatır. */
export function parseInput<T extends z.ZodType>(schema: T, input: unknown): z.output<T> {
  const result = schema.safeParse(input);
  if (!result.success) throw fromZodError(result.error);
  return result.data;
}

export interface PublicError {
  code: ErrorCode;
  message: string;
  fieldErrors?: FieldErrors;
  status: number;
}

/** Her türlü hatayı istemciye gösterilebilecek güvenli bir biçime dönüştürür. */
export function toPublicError(error: unknown): PublicError {
  if (error instanceof AppError) {
    return { code: error.code, message: error.message, fieldErrors: error.fieldErrors, status: error.status };
  }
  if (error instanceof z.ZodError) {
    return toPublicError(fromZodError(error));
  }
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    // Benzersizlik kısıtı ihlali: mükerrer kayıt veritabanı seviyesinde yakalandı.
    if (error.code === "P2002") {
      return { code: "CONFLICT", message: "Bu kayıt zaten mevcut.", status: 409 };
    }
    if (error.code === "P2025") {
      return { code: "NOT_FOUND", message: "Kayıt bulunamadı.", status: 404 };
    }
  }
  // Ayrıntı yalnızca sunucu loguna yazılır.
  console.error("[unhandled]", error);
  return { code: "INTERNAL", message: "Beklenmeyen bir hata oluştu.", status: 500 };
}
