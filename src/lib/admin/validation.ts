import { z } from "zod";
import type { TemplateCompatibility, TemplateSlot } from "@/lib/types";
import { AppError } from "@/lib/http";
import { parseLimitedJson } from "@/lib/request-body";

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

export const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export type AllowedImageType = (typeof ALLOWED_IMAGE_TYPES)[number];

function withoutTrailingPeriods(value: string) {
  return value.replace(/\.+$/, "");
}

export const slugSchema = z
  .string()
  .trim()
  .min(3, "Slug minimal 3 karakter")
  .max(48, "Slug maksimal 48 karakter")
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Slug hanya boleh huruf kecil, angka, dan tanda hubung");

const metadataShape = {
  slug: slugSchema,
  name: z.string().trim().min(1, "Nama wajib diisi").max(80, "Nama maksimal 80 karakter"),
  category: z.string().trim().min(1, "Kategori wajib diisi").max(40, "Kategori maksimal 40 karakter"),
  description: z
    .string()
    .trim()
    .max(400, "Deskripsi maksimal 400 karakter")
    .transform(withoutTrailingPeriods)
    .default(""),
  compatibility: z.enum(["solo", "duo", "both"]),
  radius: z.number().int("Radius harus bilangan bulat").min(0).max(100),
  sortOrder: z.number().int().min(-100000).max(100000).optional(),
};

export const uploadInitSchema = z.object({
  ...metadataShape,
  file: z.object({
    name: z.string().min(1).max(255),
    type: z.enum(ALLOWED_IMAGE_TYPES),
    size: z.number().int().positive().max(MAX_UPLOAD_BYTES, "Ukuran gambar maksimal 10 MB"),
  }),
});

export const uploadFinalizeSchema = z
  .object({
    ...metadataShape,
    sourcePath: z
      .string()
      .regex(
        /^sources\/[a-z0-9]+(?:-[a-z0-9]+)*\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$/,
        "Path file sumber tidak valid",
      ),
  })
  .refine((data) => data.sourcePath.startsWith(`sources/${data.slug}/`), {
    message: "Path file sumber tidak sesuai dengan slug",
    path: ["sourcePath"],
  });

export type UploadFinalizeInput = z.infer<typeof uploadFinalizeSchema>;

export const slotSchema = z.object({
  id: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9_-]{1,24}$/, "ID slot tidak valid"),
  x: z.number().finite(),
  y: z.number().finite(),
  w: z.number().finite().positive("Lebar slot harus lebih dari 0"),
  h: z.number().finite().positive("Tinggi slot harus lebih dari 0"),
  rotation: z.number().finite().optional(),
  radius: z.number().finite().min(0).max(500).optional(),
  moment: z.number().int().min(0),
  owner: z.enum(["a", "b"]).optional(),
});

export const calibrationSchema = z.object({
  name: z.string().trim().min(1, "Nama wajib diisi").max(80, "Nama maksimal 80 karakter"),
  category: z.string().trim().min(1, "Kategori wajib diisi").max(40, "Kategori maksimal 40 karakter"),
  description: z.string().trim().max(400, "Deskripsi maksimal 400 karakter").transform(withoutTrailingPeriods),
  radius: z.number().int("Radius harus bilangan bulat").min(0).max(100),
  sortOrder: z.number().int().min(-100000).max(100000),
  slots: z.array(slotSchema).min(1, "Minimal 1 slot").max(32, "Maksimal 32 slot"),
  publish: z.boolean().optional(),
});

export function parseOrThrow<T>(schema: z.ZodType<T>, value: unknown, code: string): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message ?? "Data tidak valid";
    throw new AppError(message, 400, code);
  }
  return parsed.data;
}

export async function parseJsonRequest(request: Request, maxBytes?: number): Promise<unknown> {
  if (maxBytes !== undefined) return parseLimitedJson(request, maxBytes);
  try {
    return await request.json();
  } catch {
    throw new AppError("Format JSON tidak valid", 400, "INVALID_JSON");
  }
}

export function sanityCheckSlots(slug: string, slots: TemplateSlot[], canvasWidth: number, canvasHeight: number): void {
  const ids = new Set<string>();
  for (const slot of slots) {
    if (ids.has(slot.id)) throw new AppError(`${slug}: id slot duplikat`, 400, "INVALID_CONFIG");
    ids.add(slot.id);
    if (
      slot.x < 0 ||
      slot.y < 0 ||
      slot.x + slot.w > canvasWidth ||
      slot.y + slot.h > canvasHeight
    ) {
      throw new AppError(`${slug}: slot ${slot.id} harus berada di dalam kanvas`, 400, "INVALID_CONFIG");
    }
  }
}

export function duoSlotsReady(slots: TemplateSlot[]): boolean {
  for (const owner of ["a", "b"] as const) {
    const moments = [...new Set(slots.filter((slot) => slot.owner === owner).map((slot) => slot.moment))].sort(
      (a, b) => a - b,
    );
    if (moments.length === 0 || moments.some((moment, index) => moment !== index)) return false;
  }
  return slots.every((slot) => slot.owner === "a" || slot.owner === "b");
}

export function assertCompatibilitySlots(
  slug: string,
  compatibility: TemplateCompatibility,
  slots: TemplateSlot[],
  publish: boolean,
): void {
  if (publish && compatibility === "duo" && !duoSlotsReady(slots)) {
    throw new AppError(
      `${slug}: template duo butuh slot owner "a" dengan momen berurutan mulai 0 dan owner "b" dengan momen berurutan mulai 0 sebelum dipublish`,
      400,
      "INVALID_CONFIG",
    );
  }
}

export function extensionForMime(mime: AllowedImageType): "jpg" | "png" | "webp" {
  if (mime === "image/jpeg") return "jpg";
  if (mime === "image/png") return "png";
  return "webp";
}

export function mimeForExtension(ext: string): AllowedImageType | null {
  if (ext === "jpg" || ext === "jpeg") return "image/jpeg";
  if (ext === "png") return "image/png";
  if (ext === "webp") return "image/webp";
  return null;
}
