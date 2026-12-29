import { describe, expect, it } from "vitest";
import {
  parseLimitedFormData,
  parseLimitedJson,
  parseLimitedMultipartFormData,
  readLimitedRequestBody,
  ROOM_JSON_BODY_LIMIT,
} from "@/lib/request-body";

function streamingRequest(
  chunks: Uint8Array[],
  headers: Record<string, string> = {},
  onCancel?: () => void,
  close = true,
): Request {
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(chunk);
      if (close) controller.close();
    },
    cancel() {
      onCancel?.();
    },
  });
  return { headers: new Headers(headers), body } as unknown as Request;
}

describe("pembacaan body berbatas", () => {
  it("membaca stream di bawah batas dan melepas reader lock", async () => {
    const request = streamingRequest([new Uint8Array([1, 2]), new Uint8Array([3])]);
    const bytes = await readLimitedRequestBody(request, 10);
    expect([...bytes]).toEqual([1, 2, 3]);
    expect(request.body?.locked).toBe(false);
  });

  it("membatalkan stream dan melempar 413 saat total byte melewati batas", async () => {
    let cancelled = false;
    const request = streamingRequest(
      [new Uint8Array(100), new Uint8Array(100)],
      {},
      () => {
        cancelled = true;
      },
      false,
    );
    await expect(readLimitedRequestBody(request, 150)).rejects.toMatchObject({
      status: 413,
      code: "PAYLOAD_TOO_LARGE",
    });
    expect(cancelled).toBe(true);
    expect(request.body?.locked).toBe(false);
  });

  it("menolak Content-Length besar lebih awal dan membatalkan body", async () => {
    let cancelled = false;
    const request = streamingRequest([new Uint8Array(10)], { "content-length": "100" }, () => {
      cancelled = true;
    });
    await expect(readLimitedRequestBody(request, 10)).rejects.toMatchObject({ status: 413 });
    expect(cancelled).toBe(true);
  });

  it("tidak memercayai Content-Length palsu yang lebih kecil dari isi stream", async () => {
    const request = streamingRequest([new Uint8Array(100), new Uint8Array(100)], {
      "content-length": "1",
    });
    await expect(readLimitedRequestBody(request, 150)).rejects.toMatchObject({ status: 413 });
  });

  it("memvalidasi Content-Type JSON sebelum membaca body", async () => {
    let cancelled = false;
    const request = streamingRequest([new Uint8Array([123, 125])], { "content-type": "text/plain" }, () => {
      cancelled = true;
    });
    await expect(parseLimitedJson(request, 100)).rejects.toMatchObject({
      status: 415,
      code: "UNSUPPORTED_MEDIA_TYPE",
    });
    expect(cancelled).toBe(false);
  });

  it("menolak JSON room di atas 4 KB dengan 413", async () => {
    const payload = JSON.stringify({ templateSlug: "a".repeat(ROOM_JSON_BODY_LIMIT + 100) });
    const request = new Request("http://localhost/api/duo/rooms", {
      method: "POST",
      headers: { "content-type": "application/json; charset=utf-8" },
      body: payload,
    });
    await expect(parseLimitedJson(request, ROOM_JSON_BODY_LIMIT)).rejects.toMatchObject({
      status: 413,
      code: "PAYLOAD_TOO_LARGE",
    });
  });

  it("menolak Content-Type form yang tidak didukung sebelum parsing", async () => {
    const request = new Request("http://localhost/api/test", {
      method: "POST",
      headers: { "content-type": "text/plain" },
      body: "a=b",
    });
    await expect(parseLimitedFormData(request, 1024)).rejects.toMatchObject({
      status: 415,
      code: "UNSUPPORTED_MEDIA_TYPE",
    });
  });

  it("menolak multipart tanpa boundary", async () => {
    const request = new Request("http://localhost/api/test", {
      method: "POST",
      headers: { "content-type": "multipart/form-data" },
      body: "abc",
    });
    await expect(parseLimitedMultipartFormData(request, 1024)).rejects.toMatchObject({
      status: 400,
      code: "INVALID_FORM",
    });
  });

  it("memvalidasi multipart valid dan menolak yang melebihi batas", async () => {
    const form = new FormData();
    form.append("templateSlug", "template-02");
    const valid = new Request("http://localhost/api/test", { method: "POST", body: form });
    await expect(parseLimitedMultipartFormData(valid, 1024)).resolves.toBeInstanceOf(FormData);

    const tooLarge = streamingRequest([new Uint8Array(2048)], {
      "content-type": "multipart/form-data; boundary=batal",
    });
    await expect(parseLimitedMultipartFormData(tooLarge, 512)).rejects.toMatchObject({
      status: 413,
      code: "PAYLOAD_TOO_LARGE",
    });
  });
});
