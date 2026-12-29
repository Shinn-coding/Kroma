import { NextResponse } from "next/server";
import { apiError, AppError } from "@/lib/http";
import { isFileValue } from "@/lib/images";
import { enforceRateLimit } from "@/lib/rate-limit";
import { parseLimitedMultipartFormData, PUBLIC_UPLOAD_BODY_LIMIT } from "@/lib/request-body";
import { submitGuestShots } from "@/lib/services/duo";

export const runtime = "nodejs";

export async function POST(request: Request, context: { params: Promise<{ code: string }> }) {
  try {
    await enforceRateLimit({
      scope: "duo-shots",
      headers: request.headers,
      limit: 10,
      windowSeconds: 60,
    });

    const { code } = await context.params;
    const form = await parseLimitedMultipartFormData(request, PUBLIC_UPLOAD_BODY_LIMIT);

    const rawShots = form.getAll("shots");
    if (rawShots.length < 1 || rawShots.length > 12 || !rawShots.every(isFileValue)) {
      throw new AppError("Foto peserta B tidak valid", 400, "INVALID_SHOTS");
    }

    const result = await submitGuestShots(code.toUpperCase(), rawShots as File[]);
    return NextResponse.json(result, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return apiError(error);
  }
}
