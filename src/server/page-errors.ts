import "server-only";
import { notFound } from "next/navigation";
import { AppError } from "./errors";

/** Sayfalarda servis çağrısı: yetki/bulunamadı hataları 404 sayfasına dönüşür, diğer hatalar olduğu gibi fırlar. */
export async function orNotFound<T>(promise: Promise<T>): Promise<T> {
  try {
    return await promise;
  } catch (error) {
    if (error instanceof AppError && (error.code === "NOT_FOUND" || error.code === "FORBIDDEN")) notFound();
    throw error;
  }
}
