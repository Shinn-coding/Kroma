import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PhotoboothStudio } from "@/components/studio/photobooth-studio";
import { findActiveTemplate } from "@/lib/repositories/templates";
import { isTemplateAvailable } from "@/lib/template-logic";
import type { TemplateMode } from "@/lib/types";

export const dynamic = "force-dynamic";

type PageProps = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ mode?: string | string[] }>;
};

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const template = await findActiveTemplate(slug);
  return {
    title: template ? `Studio ${template.name}` : "Studio",
    description: template?.description ?? "Ambil foto langsung dari kamera di browser.",
  };
}

export default async function StudioPage({ params, searchParams }: PageProps) {
  const { slug } = await params;
  const query = await searchParams;
  const template = await findActiveTemplate(slug);
  if (!template || (!isTemplateAvailable(template, "single") && !isTemplateAvailable(template, "duo"))) {
    notFound();
  }

  const requestedMode = typeof query.mode === "string" ? query.mode : undefined;
  const initialMode: TemplateMode | undefined =
    requestedMode === "duo" && isTemplateAvailable(template, "duo")
      ? "duo"
      : requestedMode === "single" && isTemplateAvailable(template, "single")
        ? "single"
        : undefined;

  return <PhotoboothStudio key={template.slug} template={template} initialMode={initialMode} />;
}
