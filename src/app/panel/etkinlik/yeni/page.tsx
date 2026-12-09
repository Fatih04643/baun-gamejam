import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getActor, requirePageSession } from "@/server/auth/guards";
import { hasGlobalPermission } from "@/server/auth/permissions";
import { NewEventForm } from "./new-event-form";

export const metadata: Metadata = { title: "Yeni etkinlik" };

export default async function NewEventPage() {
  const session = await requirePageSession();
  const actor = await getActor(session.user);
  // Sayfa da korunur; asıl kontrol yine createEvent servisindedir.
  if (!hasGlobalPermission(actor, "event.create")) notFound();

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <h1 className="text-2xl font-semibold">Yeni etkinlik</h1>
      <NewEventForm defaultYear={new Date().getFullYear()} />
    </div>
  );
}
