import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AdminHeader } from "@/components/admin/admin-header";
import { CalibrationEditor } from "@/components/calibration/calibration-editor";
import { getAdminUser } from "@/lib/supabase/auth";

export const metadata: Metadata = {
  title: "Kalibrasi template",
};

export const dynamic = "force-dynamic";

export default async function AdminCalibrationPage({
  searchParams,
}: {
  searchParams: Promise<{ slug?: string }>;
}) {
  const user = await getAdminUser();
  if (!user) redirect("/admin/login?next=/admin/kalibrasi");

  const params = await searchParams;
  return (
    <div className="min-h-dvh bg-background">
      <AdminHeader email={user.email} />
      <CalibrationEditor initialSlug={typeof params.slug === "string" ? params.slug : undefined} />
    </div>
  );
}
