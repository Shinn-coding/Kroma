import { AppError } from "@/lib/http";
import { generateOwnerToken, generateResultSlug, hashToken } from "@/lib/ids";
import { ImageValidationError, validateImageFile } from "@/lib/images";
import { safeEqual } from "@/lib/secure-compare";
import { getResultDailyCap, getResultTtlHours, startOfUtcDay } from "@/lib/result-config";
import { reencodeResultImage } from "@/lib/result-image";
import {
  countPhotoResultsSince,
  createPhotoResult,
  deletePhotoResultRow,
  expirePhotoResult,
  findExpiredResults,
  findPhotoResultBySlug,
  findPublicResultView,
  removeResultObject,
} from "@/lib/repositories/results";
import { findActiveTemplate } from "@/lib/repositories/templates";
import { isTemplateAvailable } from "@/lib/template-logic";
import type { TemplateMode } from "@/lib/types";

export async function createResultFromFile(templateSlug: string, file: File, mode: TemplateMode = "single") {
  const template = await findActiveTemplate(templateSlug);
  if (!template) throw new AppError("Template tidak ditemukan", 404, "TEMPLATE_NOT_FOUND");
  if (!isTemplateAvailable(template, mode)) {
    throw new AppError("Template ini tidak mendukung mode yang dipilih", 400, "WRONG_TEMPLATE_MODE");
  }

  let image;
  try {
    image = await validateImageFile(file);
  } catch (error) {
    if (error instanceof ImageValidationError) throw new AppError(error.message, 400, "INVALID_IMAGE");
    throw error;
  }

  const now = new Date();
  const todayCount = await countPhotoResultsSince(startOfUtcDay(now).toISOString());
  if (todayCount >= getResultDailyCap()) {
    throw new AppError("Batas harian berbagi hasil sudah tercapai. Coba lagi besok", 429, "RESULT_DAILY_CAP_REACHED");
  }

  const processed = await reencodeResultImage(image.bytes);
  const slug = generateResultSlug();
  const deleteToken = generateOwnerToken();
  const ttlHours = getResultTtlHours();
  const expiresAt = new Date(now.getTime() + ttlHours * 60 * 60 * 1000).toISOString();
  await createPhotoResult({
    slug,
    templateSlug: template.slug,
    image: new Blob([new Uint8Array(processed.bytes)], { type: processed.contentType }),
    contentType: processed.contentType,
    width: template.canvasWidth,
    height: template.canvasHeight,
    ownerTokenHash: hashToken(deleteToken),
    expiresAt,
  });

  return {
    slug,
    template,
    templateSlug: template.slug,
    deleteToken,
    expiresAt,
    contentType: processed.contentType,
  };
}

export async function revokeResult(slug: string, ownerToken: string) {
  if (!/^[A-Za-z0-9_-]{8,32}$/.test(slug) || !ownerToken) {
    throw new AppError("Hasil atau token tidak valid", 400, "INVALID_REVOKE");
  }
  const row = await findPhotoResultBySlug(slug);
  if (!row || !row.owner_token_hash || !safeEqual(row.owner_token_hash, hashToken(ownerToken))) {
    throw new AppError("Hasil tidak ditemukan atau token tidak valid", 404, "RESULT_NOT_FOUND");
  }

  const removed = await removeResultObject(row.image_path);
  if (!removed) {
    // Link langsung mati; cron akan mencoba menghapus Storage dan metadata lagi.
    await expirePhotoResult(slug);
    return { slug };
  }
  await deletePhotoResultRow(slug);
  return { slug };
}

export async function getResultPageData(slug: string) {
  if (!/^[A-Za-z0-9_-]{8,32}$/.test(slug)) return null;
  const view = await findPublicResultView(slug);
  if (!view) return null;
  const template = await findActiveTemplate(view.templateSlug);
  return { ...view, templateName: template?.name ?? "Kromatik", templateMode: template?.mode ?? "single" };
}

export async function cleanupExpiredResults() {
  const rows = await findExpiredResults();
  let cleaned = 0;
  for (const row of rows) {
    const removed = await removeResultObject(row.image_path);
    if (!removed) continue;
    await deletePhotoResultRow(row.slug);
    cleaned += 1;
  }
  return { checked: rows.length, cleaned };
}
