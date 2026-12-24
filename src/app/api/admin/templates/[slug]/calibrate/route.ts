import { NextResponse } from "next/server";
import { apiError } from "@/lib/http";
import { assertRequestBodySize, assertSameOrigin } from "@/lib/admin/origin";
import { updateTemplateCalibration } from "@/lib/admin/templates";
import { parseJsonRequest } from "@/lib/admin/validation";
import { requireAdminApi } from "@/lib/supabase/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function PUT(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  try {
    assertSameOrigin(request);
    const { supabase } = await requireAdminApi();
    assertRequestBodySize(request, 128 * 1024);
    const { slug } = await params;
    const payload = await parseJsonRequest(request);
    const template = await updateTemplateCalibration(supabase, slug, payload, new URL(request.url).origin);
    return NextResponse.json({ template }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return apiError(error);
  }
}
