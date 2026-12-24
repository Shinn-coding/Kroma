import { NextResponse } from "next/server";
import { apiError } from "@/lib/http";
import { assertRequestBodySize, assertSameOrigin } from "@/lib/admin/origin";
import { initTemplateUpload } from "@/lib/admin/templates";
import { parseJsonRequest } from "@/lib/admin/validation";
import { requireAdminApi } from "@/lib/supabase/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const { supabase } = await requireAdminApi();
    assertRequestBodySize(request, 16 * 1024);
    const payload = await parseJsonRequest(request);
    const result = await initTemplateUpload(supabase, payload);
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return apiError(error);
  }
}
