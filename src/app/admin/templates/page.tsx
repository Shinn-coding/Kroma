import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AdminHeader } from "@/components/admin/admin-header";
import { AdminTemplatesManager } from "@/components/admin/admin-templates-manager";
import { getAdminUser } from "@/lib/supabase/auth";

export const metadata: Metadata = {
  title: "Kelola template",
};

export const dynamic = "force-dynamic";

export default async function AdminTemplatesPage() {
  const user = await getAdminUser();
  if (!user) redirect("/admin/login?next=/admin/templates");

  return (
    <div className="min-h-dvh bg-background">
      <AdminHeader email={user.email} />
      <AdminTemplatesManager />
    </div>
  );
}
