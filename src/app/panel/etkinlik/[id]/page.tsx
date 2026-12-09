import { redirect } from "next/navigation";

export default async function EventManageIndex({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  redirect(`/panel/etkinlik/${id}/basvurular`);
}
