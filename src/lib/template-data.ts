import rawTemplates from "@/data/templates.json";
import type { Template, TemplateRow } from "@/lib/types";

export const BUILTIN_TEMPLATES = (rawTemplates as Template[]).slice().sort((a, b) => a.sortOrder - b.sortOrder);

export function getBuiltinTemplate(slug: string): Template | undefined {
  return BUILTIN_TEMPLATES.find((template) => template.slug === slug);
}

export function rowToTemplate(row: TemplateRow): Template {
  return {
    slug: row.slug,
    name: row.name,
    category: row.category,
    mode: row.mode,
    compatibility: row.compatibility ?? (row.mode === "duo" ? "duo" : "solo"),
    description: row.description,
    canvasWidth: row.canvas_width,
    canvasHeight: row.canvas_height,
    radius: row.radius,
    slots: Array.isArray(row.slots) ? row.slots : [],
    backgroundPath: row.background_path,
    overlayPath: row.overlay_path,
    thumbnailPath: row.thumbnail_path,
    sortOrder: row.sort_order,
  };
}
