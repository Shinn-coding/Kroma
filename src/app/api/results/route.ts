import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError, AppError } from "@/lib/http";
import { isFileValue } from "@/lib/images";
import { enforceRateLimit } from "@/lib/rate-limit";
import { parseLimitedMultipartFormData, PUBLIC_UPLOAD_BODY_LIMIT } from "@/lib/request-body";
import { createResultFromFile } from "@/lib/services/results";

export const runtime = "nodejs";

const fieldsSchema = z.object({
  templateSlug: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .regex(/^[a-z0-9-]+$/, "Slug template tidak valid"),
  mode: z.enum(["single", "duo"]).optional(),
});

export async function POST(request: Request) {
  try {
    await enforceRateLimit({
      scope: "results",
      headers: request.headers,
      limit: 10,
      windowSeconds: 60,
    });

    const form = await parseLimitedMultipartFormData(request, PUBLIC_UPLOAD_BODY_LIMIT);

    const parsed = fieldsSchema.safeParse({
      templateSlug: form.get("templateSlug"),
      mode: form.get("mode") ?? undefined,
    });
    if (!parsed.success) throw new AppError("Template tidak valid", 400, "INVALID_TEMPLATE");

    const image = form.get("image");
    if (!isFileValue(image)) throw new AppError("File gambar wajib dikirim", 400, "MISSING_IMAGE");

    const result = await createResultFromFile(parsed.data.templateSlug, image, parsed.data.mode ?? "single");
    return NextResponse.json(
      {
        slug: result.slug,
        url: `/r/${result.slug}`,
        deleteToken: result.deleteToken,
        expiresAt: result.expiresAt,
      },
      { status: 201, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return apiError(error);
  }
}
