#!/usr/bin/env python3
"""Bangun aset template Kromatik dari folder assets/.

Folder menentukan kompatibilitas:
  assets/solo/      -> solo saja
  assets/duo/       -> duo saja
  assets/solo-duo/  -> solo dan duo

Metadata (slug, nama, slot, maskMode) dibaca dari scripts/templates.config.json.
maskMode:
  placeholder -> ekstrak mask tiap slot dari area placeholder abu-abu (RGB 205)
  slot        -> rasterisasi rounded rect dari geometri slot di config
  (kosong)    -> template lama tetap memakai clip rect + rotasi di compose
Butuh Pillow dan numpy (python3 -m pip install pillow numpy).
"""
from __future__ import annotations

import argparse
import json
import math
from collections import deque
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
CONFIG_FILE = ROOT / "scripts" / "templates.config.json"
PUBLIC_DIR = ROOT / "public" / "templates"
ASSET_DIRS = ("solo", "duo", "solo-duo")
IMAGE_EXTENSIONS = {".png", ".jpg", ".jpeg", ".webp"}
PLACEHOLDER_RGB = 205
PLACEHOLDER_TOLERANCE = 8
MIN_PLACEHOLDER_AREA = 20000
MASK_DILATE_PX = 1

PALETTES = {
    "single": ("#ECECEC", "#CFCFCF"),
    "a": ("#F1F1F1", "#D6D6D6"),
    "b": ("#E3E3E3", "#C6C6C6"),
}


def hex_rgb(value: str) -> tuple[int, int, int]:
    value = value.lstrip("#")
    return tuple(int(value[i : i + 2], 16) for i in (0, 2, 4))


def rgb_tuple(value: str) -> tuple[int, int, int]:
    return hex_rgb(value)


def rotated_corners(cx: float, cy: float, w: float, h: float, angle: float) -> list[tuple[float, float]]:
    rad = math.radians(angle)
    ca, sa = math.cos(rad), math.sin(rad)
    points = []
    for dx, dy in ((-w / 2, -h / 2), (w / 2, -h / 2), (w / 2, h / 2), (-w / 2, h / 2)):
        points.append((cx + dx * ca - dy * sa, cy + dx * sa + dy * ca))
    return points


def clean_source(image: Image.Image, template: dict) -> Image.Image:
    clean = template.get("clean") or []
    if not clean:
        return image
    result = image.copy()
    draw = ImageDraw.Draw(result)
    native_w = template["native"]["width"]
    native_h = template["native"]["height"]
    sx = result.width / native_w
    sy = result.height / native_h
    for item in clean:
        cx = item["cx"] * sx
        cy = item["cy"] * sy
        w = item["w"] * sx
        h = item["h"] * sy
        angle = item.get("angle", 0)
        draw.polygon(rotated_corners(cx, cy, w, h, angle), fill=rgb_tuple(item["fill"]))
    return result


def grey_components(rgb: np.ndarray) -> list[np.ndarray]:
    """Cari komponen terhubung area placeholder abu-abu seragam (RGB 205)."""
    mask = np.abs(rgb.astype(np.int16) - PLACEHOLDER_RGB).max(axis=2) <= PLACEHOLDER_TOLERANCE
    height, width = mask.shape
    seen = np.zeros_like(mask, dtype=bool)
    components: list[np.ndarray] = []
    for y in range(height):
        for x in np.flatnonzero(mask[y] & ~seen[y]):
            x = int(x)
            if seen[y, x]:
                continue
            stack = [(y, x)]
            seen[y, x] = True
            points: list[tuple[int, int]] = []
            while stack:
                cy, cx = stack.pop()
                points.append((cx, cy))
                if cy > 0 and mask[cy - 1, cx] and not seen[cy - 1, cx]:
                    seen[cy - 1, cx] = True
                    stack.append((cy - 1, cx))
                if cy + 1 < height and mask[cy + 1, cx] and not seen[cy + 1, cx]:
                    seen[cy + 1, cx] = True
                    stack.append((cy + 1, cx))
                if cx > 0 and mask[cy, cx - 1] and not seen[cy, cx - 1]:
                    seen[cy, cx - 1] = True
                    stack.append((cy, cx - 1))
                if cx + 1 < width and mask[cy, cx + 1] and not seen[cy, cx + 1]:
                    seen[cy, cx + 1] = True
                    stack.append((cy, cx + 1))
            if len(points) >= MIN_PLACEHOLDER_AREA:
                components.append(np.array(points, dtype=np.int32))
    return components


def fill_holes_and_dilate(comp: np.ndarray, img_w: int, img_h: int, dilate: int) -> np.ndarray:
    x0, y0 = int(comp[:, 0].min()), int(comp[:, 1].min())
    x1, y1 = int(comp[:, 0].max()), int(comp[:, 1].max())
    left = max(0, x0 - dilate)
    top = max(0, y0 - dilate)
    right = min(img_w - 1, x1 + dilate)
    bottom = min(img_h - 1, y1 + dilate)
    sub = np.zeros((bottom - top + 1, right - left + 1), dtype=bool)
    sub[comp[:, 1] - top, comp[:, 0] - left] = True

    height, width = sub.shape
    outside = np.zeros_like(sub)
    queue: deque[tuple[int, int]] = deque()
    for x in range(width):
        for y in (0, height - 1):
            if not sub[y, x] and not outside[y, x]:
                outside[y, x] = True
                queue.append((y, x))
    for y in range(height):
        for x in (0, width - 1):
            if not sub[y, x] and not outside[y, x]:
                outside[y, x] = True
                queue.append((y, x))
    while queue:
        cy, cx = queue.popleft()
        if cy > 0 and not sub[cy - 1, cx] and not outside[cy - 1, cx]:
            outside[cy - 1, cx] = True
            queue.append((cy - 1, cx))
        if cy + 1 < height and not sub[cy + 1, cx] and not outside[cy + 1, cx]:
            outside[cy + 1, cx] = True
            queue.append((cy + 1, cx))
        if cx > 0 and not sub[cy, cx - 1] and not outside[cy, cx - 1]:
            outside[cy, cx - 1] = True
            queue.append((cy, cx - 1))
        if cx + 1 < width and not sub[cy, cx + 1] and not outside[cy, cx + 1]:
            outside[cy, cx + 1] = True
            queue.append((cy, cx + 1))

    filled = ~outside
    for _ in range(dilate):
        grown = filled.copy()
        grown[1:, :] |= filled[:-1, :]
        grown[:-1, :] |= filled[1:, :]
        grown[:, 1:] |= filled[:, :-1]
        grown[:, :-1] |= filled[:, 1:]
        filled = grown
    return filled


def build_placeholder_masks(native: Image.Image, template: dict) -> dict[str, Image.Image] | None:
    slots = template.get("slots") or []
    components = grey_components(np.asarray(native))
    if len(components) != len(slots):
        print(
            f"WARN {template['slug']}: maskMode=placeholder tetapi komponen abu-abu {len(components)} != slot {len(slots)}"
        )
        return None
    sx = template["canvas"]["width"] / native.width
    sy = template["canvas"]["height"] / native.height
    used: set[int] = set()
    masks: dict[str, Image.Image] = {}
    for slot in slots:
        cx = (float(slot["x"]) + float(slot["w"]) / 2) / sx
        cy = (float(slot["y"]) + float(slot["h"]) / 2) / sy
        candidates = [index for index in range(len(components)) if index not in used]
        best = min(
            candidates,
            key=lambda index: (float(components[index][:, 0].mean()) - cx) ** 2
            + (float(components[index][:, 1].mean()) - cy) ** 2,
        )
        used.add(best)
        filled = fill_holes_and_dilate(components[best], native.width, native.height, MASK_DILATE_PX)
        width = max(1, int(round(float(slot["w"]))))
        height = max(1, int(round(float(slot["h"]))))
        mask = Image.fromarray((filled * 255).astype(np.uint8), mode="L")
        masks[slot["id"]] = mask.resize((width, height), Image.Resampling.LANCZOS)
    return masks


def build_slot_masks(template: dict) -> dict[str, Image.Image]:
    masks: dict[str, Image.Image] = {}
    fallback_radius = float(template.get("radius", 0) or 0)
    for slot in template.get("slots") or []:
        width = max(1, int(round(float(slot["w"]))))
        height = max(1, int(round(float(slot["h"]))))
        raw_radius = slot.get("radius")
        radius = max(0, int(round(float(fallback_radius if raw_radius is None else raw_radius))))
        supersample = 3
        big = Image.new("L", (width * supersample, height * supersample), 0)
        draw = ImageDraw.Draw(big)
        if radius > 0:
            max_radius = min(width * supersample, height * supersample) // 2
            draw.rounded_rectangle(
                (0, 0, width * supersample - 1, height * supersample - 1),
                radius=min(radius * supersample, max_radius),
                fill=255,
            )
        else:
            draw.rectangle((0, 0, width * supersample - 1, height * supersample - 1), fill=255)
        masks[slot["id"]] = big.resize((width, height), Image.Resampling.LANCZOS)
    return masks


def write_mask_png(mask: Image.Image, target: Path) -> None:
    canvas = Image.new("RGBA", mask.size, (255, 255, 255, 0))
    canvas.putalpha(mask)
    canvas.save(target, optimize=True)


def _erode_alpha(alpha: np.ndarray) -> np.ndarray:
    padded = np.pad(alpha.astype(np.int16), 1, mode="constant", constant_values=0)
    return np.minimum.reduce(
        [
            padded[1:-1, 1:-1],
            padded[:-2, 1:-1],
            padded[2:, 1:-1],
            padded[1:-1, :-2],
            padded[1:-1, 2:],
        ]
    )


def _compose_solid_slot(
    thumb: Image.Image,
    alpha: np.ndarray,
    left: int,
    top: int,
    fill: str,
    border: str,
) -> None:
    canvas_w, canvas_h = thumb.size
    h, w = alpha.shape
    x0 = max(0, left)
    y0 = max(0, top)
    x1 = min(canvas_w, left + w)
    y1 = min(canvas_h, top + h)
    if x1 <= x0 or y1 <= y0:
        return
    region = alpha[y0 - top : y1 - top, x0 - left : x1 - left].astype(np.int16)
    a = region.astype(np.float32) / 255.0
    if not np.any(a):
        return
    dest = np.array(thumb.crop((x0, y0, x1, y1))).astype(np.float32)
    fill_rgb = np.array(rgb_tuple(fill), dtype=np.float32)
    border_rgb = np.array(rgb_tuple(border), dtype=np.float32)
    out = dest.copy()
    out[:, :, :3] = fill_rgb[None, None, :] * a[..., None] + dest[:, :, :3] * (1 - a[..., None])
    out[:, :, 3] = 255.0 * a + dest[:, :, 3] * (1 - a)

    border_alpha = np.clip(region - _erode_alpha(region), 0, 255).astype(np.float32) / 255.0
    b = border_alpha[..., None]
    out[:, :, :3] = border_rgb[None, None, :] * b + out[:, :, :3] * (1 - b)
    thumb.paste(Image.fromarray(np.clip(out, 0, 255).astype(np.uint8), "RGBA"), (x0, y0))


def _masked_shape_alpha(mask: Image.Image, width: int, height: int) -> np.ndarray:
    if mask.size != (width, height):
        mask = mask.resize((width, height), Image.Resampling.LANCZOS)
    return np.array(mask.convert("L"), dtype=np.uint8)


def _rotated_shape_alpha(
    slot: dict,
    canvas_w: int,
    canvas_h: int,
    fallback_radius: float,
) -> tuple[np.ndarray, int, int] | None:
    w_float = float(slot["w"])
    h_float = float(slot["h"])
    width = max(1, int(round(w_float)))
    height = max(1, int(round(h_float)))
    if width <= 0 or height <= 0:
        return None
    raw_radius = slot.get("radius")
    radius = max(0.0, float(fallback_radius if raw_radius is None else raw_radius))
    radius = min(radius, w_float / 2, h_float / 2)
    supersample = 4
    local = Image.new("L", (width * supersample, height * supersample), 0)
    draw = ImageDraw.Draw(local)
    draw.rounded_rectangle(
        (0, 0, width * supersample - 1, height * supersample - 1),
        radius=round(radius * supersample),
        fill=255,
    )
    local = local.resize((width, height), Image.Resampling.LANCZOS)
    angle = float(slot.get("rotation", 0) or 0)
    if abs(angle) > 0.001:
        local = local.rotate(-angle, resample=Image.Resampling.BICUBIC, expand=True)
    cx = float(slot["x"]) + w_float / 2
    cy = float(slot["y"]) + h_float / 2
    left = math.floor(cx - local.width / 2 + 0.5)
    top = math.floor(cy - local.height / 2 + 0.5)
    shape = np.zeros((canvas_h, canvas_w), dtype=np.uint8)
    la = np.array(local, dtype=np.uint8)
    x0 = max(0, left)
    y0 = max(0, top)
    x1 = min(canvas_w, left + local.width)
    y1 = min(canvas_h, top + local.height)
    if x1 <= x0 or y1 <= y0:
        return None
    shape[y0:y1, x0:x1] = la[y0 - top : y1 - top, x0 - left : x1 - left]
    ys, xs = np.where(shape > 0)
    if len(xs) == 0:
        return None
    bx0, by0, bx1, by1 = int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1
    return shape[by0:by1, bx0:bx1], bx0, by0


def build_thumbnail(
    background: Image.Image,
    template: dict,
    compatibility: str,
    masks: dict[str, Image.Image] | None = None,
    overlay: Image.Image | None = None,
    preserve_photos: bool = False,
) -> Image.Image:
    thumb = background.convert("RGBA")
    canvas_w, canvas_h = thumb.size
    radius = float(template.get("radius", 0) or 0)
    masks = masks or {}
    if not preserve_photos:
        for slot in template.get("slots") or []:
            width = int(round(float(slot["w"])))
            height = int(round(float(slot["h"])))
            if width <= 0 or height <= 0:
                continue
            if compatibility != "solo" and slot.get("owner") in ("a", "b"):
                variant = slot.get("owner")
            else:
                variant = "single"
            fill, border = PALETTES.get(variant or "single", PALETTES["single"])
            mask = masks.get(slot["id"])
            if mask is not None:
                alpha = _masked_shape_alpha(mask, width, height)
                left = max(0, min(canvas_w - 1, math.floor(float(slot["x"]) + 0.5)))
                top = max(0, min(canvas_h - 1, math.floor(float(slot["y"]) + 0.5)))
                _compose_solid_slot(thumb, alpha, left, top, fill, border)
                continue
            rotated = _rotated_shape_alpha(slot, canvas_w, canvas_h, radius)
            if rotated is None:
                continue
            alpha, left, top = rotated
            _compose_solid_slot(thumb, alpha, left, top, fill, border)
    if overlay is not None:
        over = overlay.convert("RGBA")
        if over.size != thumb.size:
            over = over.resize(thumb.size, Image.Resampling.LANCZOS)
        thumb.alpha_composite(over)
    return thumb.convert("RGB")

def collect_assets(config: dict) -> list[dict]:
    by_source = {t["source"]: t for t in config.get("templates", [])}
    entries: list[dict] = []
    for folder in ASSET_DIRS:
        directory = ROOT / "assets" / folder
        if not directory.is_dir():
            continue
        for path in sorted(p for p in directory.iterdir() if p.is_file() and p.suffix.lower() in IMAGE_EXTENSIONS):
            source = path.relative_to(ROOT).as_posix()
            configured = by_source.get(source)
            if configured:
                entry = dict(configured)
                entry["_folder"] = folder
            else:
                stem = path.stem.replace("template_", "template-")
                slug = stem.lower().replace("_", "-")
                with Image.open(path) as image:
                    width, height = image.size
                canvas_w = 1080
                canvas_h = round(canvas_w * height / width)
                entry = {
                    "slug": slug,
                    "name": stem.replace("-", " ").title(),
                    "category": "Draft",
                    "description": "",
                    "radius": 2,
                    "sortOrder": 999,
                    "source": source,
                    "native": {"width": width, "height": height},
                    "canvas": {"width": canvas_w, "height": canvas_h},
                    "slots": [],
                    "_folder": folder,
                }
            entries.append(entry)
    return entries


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Bangun aset template Kromatik")
    parser.add_argument("--only", help="Daftar slug dipisah koma, mis. template-01,template-16")
    parser.add_argument(
        "--thumbnail-only",
        action="store_true",
        help="Hanya bangun ulang thumbnail.jpg dari background.jpg dan mask yang sudah ada",
    )
    return parser.parse_args()


def load_existing_masks(out_dir: Path, slots: list[dict]) -> dict[str, Image.Image]:
    masks: dict[str, Image.Image] = {}
    for slot in slots:
        path = out_dir / f"mask-{slot['id']}.png"
        if not path.is_file():
            continue
        with Image.open(path) as image:
            mask = image.getchannel("A") if "A" in image.getbands() else image.convert("L")
            masks[slot["id"]] = mask.copy()
    return masks


def main() -> None:
    args = parse_args()
    config = json.loads(CONFIG_FILE.read_text(encoding="utf-8"))
    PUBLIC_DIR.mkdir(parents=True, exist_ok=True)
    entries = collect_assets(config)
    only = {slug.strip() for slug in (args.only or "").split(",") if slug.strip()}
    if only:
        entries = [entry for entry in entries if entry["slug"] in only]
        found = {entry["slug"] for entry in entries}
        for missing in sorted(only - found):
            print(f"WARN slug tidak ditemukan: {missing}")

    for template in entries:
        slug = template["slug"]
        out_dir = PUBLIC_DIR / slug
        slots = template.get("slots") or []
        canvas_w = template["canvas"]["width"]
        canvas_h = template["canvas"]["height"]

        if args.thumbnail_only:
            background_path = out_dir / "background.jpg"
            if not background_path.is_file():
                print(f"WARN {slug}: background.jpg tidak ditemukan, lewati")
                continue
            with Image.open(background_path) as existing_background:
                background = existing_background.convert("RGB")
            masks = load_existing_masks(out_dir, slots)
            overlay = None
            overlay_path = out_dir / "overlay.png"
            if overlay_path.is_file():
                with Image.open(overlay_path) as existing_overlay:
                    overlay = existing_overlay.convert("RGBA").copy()
            thumbnail = build_thumbnail(
                background,
                template,
                template["_folder"],
                masks,
                overlay=overlay,
                preserve_photos=template.get("maskMode") == "slot",
            )
            thumbnail.save(out_dir / "thumbnail.jpg", quality=90, optimize=True, progressive=True)
            print(f"OK {slug}: thumbnail saja ({len(slots)} slot{', ' + str(len(masks)) + ' mask' if masks else ''})")
            continue

        source_path = ROOT / template["source"]
        native = Image.open(source_path).convert("RGB")
        actual_w, actual_h = native.size
        configured_native = (
            template.get("native", {}).get("width"),
            template.get("native", {}).get("height"),
        )
        if configured_native != (actual_w, actual_h):
            print(f"WARN {slug}: native config {configured_native} != aktual {(actual_w, actual_h)}; pakai aktual")
            template["native"] = {"width": actual_w, "height": actual_h}

        out_dir.mkdir(parents=True, exist_ok=True)
        for stale in out_dir.glob("mask-*.png"):
            stale.unlink()

        masks: dict[str, Image.Image] = {}
        mask_mode = template.get("maskMode")
        if slots and mask_mode == "placeholder":
            extracted = build_placeholder_masks(native, template)
            if extracted is not None:
                masks = extracted
        elif slots and mask_mode == "slot":
            masks = build_slot_masks(template)
        elif mask_mode:
            print(f"WARN {slug}: maskMode tidak dikenal: {mask_mode}")

        for slot in slots:
            mask = masks.get(slot["id"])
            if mask is not None:
                write_mask_png(mask, out_dir / f"mask-{slot['id']}.png")

        cleaned = clean_source(native, template)
        background = cleaned.resize((canvas_w, canvas_h), Image.Resampling.LANCZOS)
        overlay = Image.new("RGBA", (1, 1), (0, 0, 0, 0))
        thumbnail = build_thumbnail(
            background,
            template,
            template["_folder"],
            masks,
            overlay=overlay,
            preserve_photos=mask_mode == "slot",
        )

        background.save(out_dir / "background.jpg", quality=90, optimize=True, progressive=True)
        thumbnail.save(out_dir / "thumbnail.jpg", quality=90, optimize=True, progressive=True)
        overlay.save(out_dir / "overlay.png")

        if not slots:
            print(f"DRAFT {slug}: belum ada slot ({canvas_w}x{canvas_h})")
            continue

        for slot in slots:
            angle = float(slot.get("rotation", 0) or 0)
            cx = slot["x"] + slot["w"] / 2
            cy = slot["y"] + slot["h"] / 2
            for px, py in rotated_corners(cx, cy, slot["w"], slot["h"], angle):
                if px < -1 or py < -1 or px > canvas_w + 1 or py > canvas_h + 1:
                    print(f"WARN {slug}:{slot['id']} keluar kanvas ({px:.1f}, {py:.1f})")
                    break
        print(
            f"OK {slug}: {canvas_w}x{canvas_h}, {len(slots)} slot"
            f"{', ' + str(len(masks)) + ' mask' if masks else ''} [{template['_folder']}]"
        )

    if not only:
        configured_sources = {t["source"] for t in config.get("templates", [])}
        scanned_sources = {t["source"] for t in entries}
        for missing in sorted(configured_sources - scanned_sources):
            print(f"WARN config source tidak ditemukan di folder assets: {missing}")


if __name__ == "__main__":
    main()
