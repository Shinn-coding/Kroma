import { NextResponse } from "next/server";
import { apiError } from "@/lib/http";
import { revokeResult } from "@/lib/services/results";

export const runtime = "nodejs";

export async function DELETE(request: Request, context: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await context.params;
    const token = request.headers.get("x-owner-token") ?? "";
    const result = await revokeResult(slug, token);
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return apiError(error);
  }
}
