import { existsSync } from "node:fs";
import { access, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const configFile = path.join(root, "scripts", "templates.config.json");
const dataFile = path.join(root, "src", "data", "templates.json");
const seedFile = path.join(root, "supabase", "migrations", "0002_seed_templates.sql");
const catalogFile = path.join(root, "supabase", "migrations", "0004_templates_catalog.sql");
const assetDirs = ["solo", "duo", "solo-duo"];
const imageExtensions = new Set([".png", ".jpg", ".jpeg", ".webp"]);

const compatibilityByFolder = {
  solo: "solo",
  duo: "duo",
  "solo-duo": "both",
};

const config = JSON.parse(await readFile(configFile, "utf8"));
const configBySource = new Map((config.templates ?? []).map((item) => [item.source, item]));
const templates = [];
const skipped = [];

function round(value) {
  return Math.round(value * 10) / 10;
}

function normalizeSlots(slots, slug) {
  return (slots ?? []).map((slot, index) => {
    const id = String(slot.id ?? `s${index + 1}`);
    const maskPath = `/templates/${slug}/mask-${id}.png`;
    const hasMask = existsSync(path.join(root, "public", maskPath));
    return {
      id,
      x: round(Number(slot.x)),
      y: round(Number(slot.y)),
      w: round(Number(slot.w)),
      h: round(Number(slot.h)),
      ...(slot.rotation ? { rotation: round(Number(slot.rotation)) } : {}),
      ...(hasMask ? { maskPath } : {}),
      moment: Number.isInteger(slot.moment) ? slot.moment : index,
      ...(slot.owner === "a" || slot.owner === "b" ? { owner: slot.owner } : {}),
    };
  });
}

function hasBaseGeometry(template, slots) {
  if (template.canvasWidth <= 0 || template.canvasHeight <= 0 || slots.length === 0) return false;
  return slots.every(
    (slot) =>
      Number.isFinite(slot.x) &&
      Number.isFinite(slot.y) &&
      Number.isFinite(slot.w) &&
      Number.isFinite(slot.h) &&
      slot.w > 0 &&
      slot.h > 0 &&
      slot.x >= 0 &&
      slot.y >= 0 &&
      slot.x + slot.w <= template.canvasWidth &&
      slot.y + slot.h <= template.canvasHeight &&
      Number.isInteger(slot.moment) &&
      slot.moment >= 0,
  );
}

function isDuoReady(slots) {
  for (const owner of ["a", "b"]) {
    const moments = [...new Set(slots.filter((slot) => slot.owner === owner).map((slot) => slot.moment))].sort(
      (a, b) => a - b,
    );
    if (moments.length === 0) return false;
    if (moments.some((moment, index) => moment !== index)) return false;
  }
  return slots.every((slot) => slot.owner === "a" || slot.owner === "b");
}

for (const folder of assetDirs) {
  const directory = path.join(root, "assets", folder);
  let files;
  try {
    const { readdir } = await import("node:fs/promises");
    files = (await readdir(directory, { withFileTypes: true }))
      .filter((entry) => entry.isFile() && imageExtensions.has(path.extname(entry.name).toLowerCase()))
      .map((entry) => entry.name)
      .sort();
  } catch {
    continue;
  }

  for (const file of files) {
    const source = `assets/${folder}/${file}`;
    const meta = configBySource.get(source);
    if (!meta) {
      skipped.push(`${source} (belum ada entri config)`);
      continue;
    }

    const slug = meta.slug;
    const backgroundPath = `/templates/${slug}/background.jpg`;
    const overlayPath = `/templates/${slug}/overlay.png`;
    const thumbnailPath = `/templates/${slug}/thumbnail.jpg`;

    await access(path.join(root, "public", backgroundPath));
    await access(path.join(root, "public", overlayPath));
    await access(path.join(root, "public", thumbnailPath));

    const compatibility = compatibilityByFolder[folder];
    const mode = compatibility === "duo" ? "duo" : "single";
    const slots = normalizeSlots(meta.slots, slug);
    const template = {
      slug,
      name: meta.name,
      category: meta.category,
      mode,
      compatibility,
      description: meta.description ?? "",
      canvasWidth: meta.canvas.width,
      canvasHeight: meta.canvas.height,
      radius: meta.radius ?? 2,
      sortOrder: meta.sortOrder ?? 999,
      slots,
      backgroundPath,
      overlayPath,
      thumbnailPath,
    };

    const geometryOk = hasBaseGeometry(template, slots);
    const duoReady = isDuoReady(slots);
    const isUsable =
      geometryOk && (compatibility === "solo" ? true : compatibility === "duo" ? duoReady : true);

    if (!isUsable) {
      skipped.push(`${slug} (${compatibility}: slot belum valid${compatibility === "duo" && !duoReady ? ", butuh slot A dan B" : ""})`);
      continue;
    }

    if (compatibility === "both" && !duoReady) {
      console.warn(`WARN ${slug}: folder solo-duo tetapi slot duo belum lengkap; hanya bisa mode solo sampai dikalibrasi.`);
    }

    templates.push(template);
  }
}

templates.sort((a, b) => a.sortOrder - b.sortOrder || a.slug.localeCompare(b.slug));

await mkdir(path.dirname(dataFile), { recursive: true });
await writeFile(dataFile, `${JSON.stringify(templates, null, 2)}\n`);

const sqlValues = templates
  .map((t) => {
    const text = (value) => `'${String(value).replace(/'/g, "''")}'`;
    const slotsJson = JSON.stringify(t.slots).replace(/'/g, "''");
    return `  (${text(t.slug)}, ${text(t.name)}, ${text(t.category)}, ${text(t.mode)}, ${text(
      t.compatibility,
    )}, ${text(t.description)}, ${t.canvasWidth}, ${t.canvasHeight}, ${t.radius}, '${slotsJson}'::jsonb, ${text(
      t.backgroundPath,
    )}, ${text(t.overlayPath)}, ${text(t.thumbnailPath)}, ${t.sortOrder}, true)`;
  })
  .join(",\n");

const seedSql = `-- Auto-generated by scripts/generate-templates.mjs
insert into public.templates
  (slug, name, category, mode, compatibility, description, canvas_width, canvas_height, radius, slots, background_path, overlay_path, thumbnail_path, sort_order, is_active)
values
${sqlValues}
on conflict (slug) do update set
  name = excluded.name,
  category = excluded.category,
  mode = excluded.mode,
  compatibility = excluded.compatibility,
  description = excluded.description,
  canvas_width = excluded.canvas_width,
  canvas_height = excluded.canvas_height,
  radius = excluded.radius,
  slots = excluded.slots,
  background_path = excluded.background_path,
  overlay_path = excluded.overlay_path,
  thumbnail_path = excluded.thumbnail_path,
  sort_order = excluded.sort_order,
  is_active = excluded.is_active;
`;

const slugList = templates.map((t) => `'${String(t.slug).replace(/'/g, "''")}'`).join(", ");
const catalogSql = `${seedSql}
update public.templates
set is_active = false
where slug not in (${slugList});
`;

await mkdir(path.dirname(seedFile), { recursive: true });
await writeFile(seedFile, seedSql);
await writeFile(catalogFile, catalogSql);

console.log(`Generated ${templates.length} active templates.`);
if (skipped.length > 0) console.log(`Skipped ${skipped.length}: ${skipped.join("; ")}`);
