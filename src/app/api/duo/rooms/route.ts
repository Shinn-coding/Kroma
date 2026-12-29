import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError, AppError } from "@/lib/http";
import { enforceRateLimit } from "@/lib/rate-limit";
import {
  parseLimitedFormData,
  parseLimitedJson,
  ROOM_FORM_BODY_LIMIT,
  ROOM_JSON_BODY_LIMIT,
} from "@/lib/request-body";
import { createDuoRoomFromTemplate } from "@/lib/services/duo";

export const runtime = "nodejs";

const fieldsSchema = z.object({
  templateSlug: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .regex(/^[a-z0-9-]+$/, "Slug template tidak valid"),
});

export async function POST(request: Request) {
  try {
    await enforceRateLimit({
      scope: "duo-room-create",
      headers: request.headers,
      limit: 20,
      windowSeconds: 3600,
    });

    const contentType = (request.headers.get("content-type") ?? "").toLowerCase();
    let payload: unknown;
    if (contentType.split(";")[0].trim() === "application/json") {
      payload = await parseLimitedJson(request, ROOM_JSON_BODY_LIMIT);
    } else {
      const form = await parseLimitedFormData(request, ROOM_FORM_BODY_LIMIT);
      payload = { templateSlug: form.get("templateSlug") };
    }

    const parsed = fieldsSchema.safeParse(payload);
    if (!parsed.success) throw new AppError("Template tidak valid", 400, "INVALID_TEMPLATE");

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
