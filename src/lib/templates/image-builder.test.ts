import sharp from "sharp";
import { describe, expect, it } from "vitest";
import {
  buildTemplateAssets,
  buildThumbnailBuffer,
  detectPlaceholderComponents,
  normalizeSourceImage,
  type PlaceholderComponent,
} from "@/lib/templates/image-builder";

async function makePlaceholderSource(): Promise<Buffer> {
  const width = 600;
  const height = 900;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
    <rect width="${width}" height="${height}" fill="#222222"/>
    <rect x="80" y="120" width="440" height="280" fill="rgb(205,205,205)"/>
    <rect x="80" y="480" width="440" height="280" fill="rgb(205,205,205)"/>
  </svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

describe("pipeline aset template (sharp)", () => {
  it("mendeteksi placeholder abu-abu dan membangun aset + mask", async () => {
    const source = await makePlaceholderSource();
    const components: PlaceholderComponent[] = await detectPlaceholderComponents(source);
    expect(components).toHaveLength(2);
    expect(components[0].bbox.w).toBeGreaterThan(400);

    const slots = components.map((component, index) => ({
      id: `s${index + 1}`,
      x: 100,
      y: index === 0 ? 200 : 800,
      w: 800,
      h: 500,
      moment: index,
    }));

    const assets = await buildTemplateAssets({
      source,
      nativeWidth: 600,
      nativeHeight: 900,
      canvasWidth: 1080,
      canvasHeight: 1620,
      radius: 2,
      compatibility: "solo",
      slots,
      maskMode: "placeholder",
    });

    expect(assets.placeholderCount).toBe(2);
    expect(Object.keys(assets.masks).sort()).toEqual(["s1", "s2"]);
    const bgMeta = await sharp(assets.background).metadata();
    expect(bgMeta.width).toBe(1080);
    expect(bgMeta.height).toBe(1620);
    const thumbMeta = await sharp(assets.thumbnail).metadata();
    expect(thumbMeta.width).toBe(1080);
    expect(thumbMeta.height).toBe(1620);
    const maskMeta = await sharp(assets.masks.s1).metadata();
    expect(maskMeta.width).toBe(800);
    expect(maskMeta.height).toBe(500);
    expect(maskMeta.channels).toBe(4);
  });

  it("menolak jumlah slot yang tidak cocok dengan placeholder", async () => {
    const source = await makePlaceholderSource();
    await expect(
      buildTemplateAssets({
        source,
        nativeWidth: 600,
        nativeHeight: 900,
        canvasWidth: 1080,
        canvasHeight: 1620,
        radius: 2,
        compatibility: "solo",
        slots: [{ id: "s1", x: 100, y: 200, w: 800, h: 500, moment: 0 }],
        maskMode: "placeholder",
      }),
    ).rejects.toThrow("Jumlah area placeholder abu-abu");
  });


  it("thumbnail solid memutar slot di koordinat kanvas, menjaga foto sampel, dan menerapkan overlay terakhir", async () => {
    const background = await sharp({
      create: { width: 120, height: 120, channels: 3, background: "#000000" },
    })
      .png()
      .toBuffer();
    const overlaySvg = `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120">
      <rect x="4" y="4" width="12" height="12" fill="#ff0000"/>
    </svg>`;
    const overlay = await sharp(Buffer.from(overlaySvg)).png().toBuffer();
    const slot = { id: "s1", x: 30, y: 30, w: 60, h: 60, rotation: 45, moment: 0 };

    const decoded = async (image: Buffer) => {
      const { data, info } = await sharp(image)
        .removeAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });
      return (x: number, y: number) => {
        const offset = (y * info.width + x) * info.channels;
        return [data[offset], data[offset + 1], data[offset + 2]];
      };
    };
    const baseOnly = await buildThumbnailBuffer(background, {
      radius: 0,
      compatibility: "solo",
      slots: [slot],
    });
    const basePx = await decoded(baseOnly);
    expect(basePx(60, 60).every((value) => Math.abs(value - 236) <= 3)).toBe(true);
    expect(basePx(2, 2).every((value) => value <= 4)).toBe(true);

    const withOverlay = await buildThumbnailBuffer(background, {
      radius: 0,
      compatibility: "solo",
      slots: [slot],
      overlay,
    });
    const overlayPx = await decoded(withOverlay);
    expect(overlayPx(60, 60).every((value) => Math.abs(value - 236) <= 3)).toBe(true);
    expect(overlayPx(8, 8)[0]).toBeGreaterThan(220);
    expect(overlayPx(8, 8)[1]).toBeLessThan(30);

    const preserved = await buildThumbnailBuffer(background, {
      radius: 0,
      compatibility: "solo",
      slots: [slot],
      preservePhotos: true,
    });
    const preservedData = await sharp(preserved).removeAlpha().raw().toBuffer();
    const center = (60 * 120 + 60) * 3;
    expect(Math.max(...preservedData.subarray(center, center + 3))).toBeLessThanOrEqual(4);
  });

  it("normalisasi sumber membatasi ukuran maksimal", async () => {
    const source = await makePlaceholderSource();
    const normalized = await normalizeSourceImage(source, "image/png", 300);
    expect(Math.max(normalized.width, normalized.height)).toBeLessThanOrEqual(300);
  });
});
