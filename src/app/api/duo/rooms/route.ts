import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError, AppError } from "@/lib/http";
import { createDuoRoomFromTemplate } from "@/lib/services/duo";

export const runtime = "nodejs";

const fieldsSchema = z.object({
  templateSlug: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .regex(/^[a-z0-9-]+$/, "Slug template tidak valid."),
});

export async function POST(request: Request) {
  try {
    let payload: unknown;
    try {
      const contentType = request.headers.get("content-type") ?? "";
      if (contentType.includes("application/json")) {
        payload = await request.json();
      } else {
        const form = await request.formData();
        payload = { templateSlug: form.get("templateSlug") };
      }
    } catch {
      throw new AppError("Format request tidak valid.", 400, "INVALID_FORM");
    }

    const parsed = fieldsSchema.safeParse(payload);
    if (!parsed.success) throw new AppError("Template tidak valid.", 400, "INVALID_TEMPLATE");

    const room = await createDuoRoomFromTemplate(parsed.data.templateSlug);
    return NextResponse.json(
      {
        code: room.code,
        url: `/duo/${room.code}`,
        hostToken: room.hostToken,
        expiresAt: room.expiresAt,
        hostCaptureCount: room.hostCaptureCount,
        guestCaptureCount: room.guestCaptureCount,
      },
      { status: 201, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return apiError(error);
  }
}
