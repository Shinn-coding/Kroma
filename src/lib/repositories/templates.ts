import { BUILTIN_TEMPLATES, getBuiltinTemplate, rowToTemplate } from "@/lib/template-data";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import type { Template, TemplateRow } from "@/lib/types";

export async function findActiveTemplates(): Promise<Template[]> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return BUILTIN_TEMPLATES;

  const { data, error } = await supabase
    .from("templates")
    .select("*")
    .eq("is_active", true)
    .order("sort_order", { ascending: true });

  if (error) {
    console.error("Gagal membaca templates dari Supabase:", error.message);
    return BUILTIN_TEMPLATES;
  }
  if (!data || data.length === 0) return BUILTIN_TEMPLATES;

  return (data as TemplateRow[]).map(rowToTemplate);
}

export async function findActiveTemplate(slug: string): Promise<Template | null> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return getBuiltinTemplate(slug) ?? null;

  const { data, error } = await supabase
    .from("templates")
    .select("*")
    .eq("slug", slug)
    .eq("is_active", true)
    .maybeSingle();

  if (error) {
    console.error("Gagal membaca template dari Supabase:", error.message);
    return getBuiltinTemplate(slug) ?? null;
  }

  return data ? rowToTemplate(data as TemplateRow) : null;
}
