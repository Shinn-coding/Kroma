export const RESULT_CONTENT_TYPES = ["image/webp", "image/jpeg", "image/png"] as const;
export type ResultContentType = (typeof RESULT_CONTENT_TYPES)[number];

export function isResultContentType(value: unknown): value is ResultContentType {
  return typeof value === "string" && (RESULT_CONTENT_TYPES as readonly string[]).includes(value);
}

export function resultContentTypeOrDefault(value: string | null | undefined): ResultContentType {
  return isResultContentType(value) ? value : "image/jpeg";
}

export function resultExtensionForContentType(value: string | null | undefined): "webp" | "jpg" | "png" {
  switch (value) {
    case "image/webp":
      return "webp";
    case "image/png":
      return "png";
    case "image/jpeg":
    default:
      return "jpg";
  }
}

export function resultFilename(slug: string, contentType: string | null | undefined): string {
  return `kromatik-${slug}.${resultExtensionForContentType(contentType)}`;
}
