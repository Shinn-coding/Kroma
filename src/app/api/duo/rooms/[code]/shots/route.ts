import { NextResponse } from "next/server";
import { apiError, AppError } from "@/lib/http";
import { isFileValue } from "@/lib/images";
import { submitGuestShots } from "@/lib/services/duo";

export const runtime = "nodejs";

export async function POST(request: Request, context: { params: Promise<{ code: string }> }) {
  try {
    const { code } = await context.params;
    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      throw new AppError("Format request tidak valid.", 400, "INVALID_FORM");
    }

    const rawShots = form.getAll("shots");
    if (rawShots.length < 1 || rawShots.length > 12 || !rawShots.every(isFileValue)) {
      throw new AppError("Foto peserta B tidak valid.", 400, "INVALID_SHOTS");
    }

    const result = await submitGuestShots(code.toUpperCase(), rawShots as File[]);
    return NextResponse.json(result, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return apiError(error);
  }
}
