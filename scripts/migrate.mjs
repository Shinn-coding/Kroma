import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import pg from "pg";

const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  console.error(
    "DATABASE_URL belum diset. Salin .env.example ke .env.local lalu isi connection string direct dari Supabase.",
  );
  process.exit(1);
}

const migrationsDir = path.join(process.cwd(), "supabase", "migrations");
const files = (await readdir(migrationsDir)).filter((file) => file.endsWith(".sql")).sort();

const client = new pg.Client({
  connectionString: databaseUrl,
  ssl: databaseUrl.includes("localhost") ? false : { rejectUnauthorized: false },
});

await client.connect();

try {
  await client.query(`
    create table if not exists public.schema_migrations (
      filename text primary key,
      applied_at timestamptz not null default now()
    );
    alter table public.schema_migrations enable row level security;
  `);

  const applied = await client.query("select filename from public.schema_migrations");
  const appliedSet = new Set(applied.rows.map((row) => row.filename));

  for (const file of files) {
    if (appliedSet.has(file)) {
      console.log(`skip  ${file} (sudah diterapkan)`);
      continue;
    }

    const sql = await readFile(path.join(migrationsDir, file), "utf8");
    console.log(`apply ${file}`);

    await client.query("begin");
    try {
      await client.query(sql);
      await client.query("insert into public.schema_migrations (filename) values ($1)", [file]);
      await client.query("commit");
    } catch (error) {
      await client.query("rollback");
      throw error;
    }
  }

  const tables = await client.query(`
    select table_name
    from information_schema.tables
    where table_schema = 'public'
      and table_name in ('templates', 'photo_results', 'duo_rooms', 'duo_shots', 'rate_limits')
    order by table_name
  `);
  const tableNames = tables.rows.map((row) => row.table_name);
  const expectedTables = ["duo_rooms", "duo_shots", "photo_results", "rate_limits", "templates"];
  if (expectedTables.some((table) => !tableNames.includes(table))) {
    throw new Error(`Tabel tidak lengkap: ${expectedTables.filter((table) => !tableNames.includes(table)).join(", ")}`);
  }

  const columnResult = await client.query(`
    select table_name, column_name
    from information_schema.columns
    where table_schema = 'public'
      and (
        (table_name = 'templates' and column_name in ('compatibility', 'mode', 'slots', 'is_active', 'source_path', 'mask_mode', 'native_width', 'native_height', 'asset_version'))
        or (table_name = 'photo_results' and column_name in ('owner_token_hash', 'expires_at', 'content_type'))
        or (table_name = 'duo_rooms' and column_name in ('status', 'host_token_hash', 'guest_submitted_at', 'guest_submission_id'))
        or (table_name = 'duo_shots' and column_name in ('submission_id'))
      )
  `);
  const foundColumns = new Set(columnResult.rows.map((row) => `${row.table_name}.${row.column_name}`));
  const expectedColumns = [
    "templates.compatibility",
    "templates.mode",
    "templates.slots",
    "templates.is_active",
    "templates.source_path",
    "templates.mask_mode",
    "templates.native_width",
    "templates.native_height",
    "templates.asset_version",
    "photo_results.owner_token_hash",
    "photo_results.expires_at",
    "photo_results.content_type",
    "duo_rooms.status",
    "duo_rooms.host_token_hash",
    "duo_rooms.guest_submitted_at",
    "duo_rooms.guest_submission_id",
    "duo_shots.submission_id",
  ];
  const missingColumns = expectedColumns.filter((column) => !foundColumns.has(column));
  if (missingColumns.length > 0) {
    throw new Error(`Kolom belum lengkap: ${missingColumns.join(", ")}`);
  }

  const buckets = await client.query(
    "select id, public from storage.buckets where id in ('results', 'duo-raw', 'template-assets', 'template-sources') order by id",
  );
  const bucketById = new Map(buckets.rows.map((row) => [row.id, row.public]));
  for (const id of ["results", "duo-raw", "template-sources"]) {
    if (!bucketById.has(id)) throw new Error(`Bucket storage "${id}" belum ada.`);
    if (bucketById.get(id) !== false) throw new Error(`Bucket storage "${id}" harus privat (public = false).`);
  }
  if (!bucketById.has("template-assets")) throw new Error('Bucket storage "template-assets" belum ada.');
  if (bucketById.get("template-assets") !== true) {
    throw new Error('Bucket storage "template-assets" harus publik (public = true) untuk aset template.');
  }

  const templateAssetsPolicy = await client.query(`
    select count(*)::int as count
    from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and policyname = 'Public read template assets'
  `);
  if (templateAssetsPolicy.rows[0]?.count < 1) {
    throw new Error('Policy baca publik bucket template-assets belum ada.');
  }

  const publicResultsPolicy = await client.query(`
    select count(*)::int as count
    from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and policyname = 'Public read results'
  `);
  if (publicResultsPolicy.rows[0]?.count > 0) {
    throw new Error('Policy publik "Public read results" masih ada; bucket results harus diakses lewat signed URL.');
  }

  const serviceRoleGrants = await client.query(`
    select t.table_name,
           has_table_privilege('service_role', 'public.' || t.table_name, 'SELECT') as can_select,
           has_table_privilege('service_role', 'public.' || t.table_name, 'INSERT') as can_insert,
           has_table_privilege('service_role', 'public.' || t.table_name, 'UPDATE') as can_update,
           has_table_privilege('service_role', 'public.' || t.table_name, 'DELETE') as can_delete
    from unnest(array['templates', 'photo_results', 'duo_rooms', 'duo_shots', 'rate_limits']) as t(table_name)
  `);
  for (const row of serviceRoleGrants.rows) {
    if (!row.can_select || !row.can_insert || !row.can_update || !row.can_delete) {
      throw new Error(`Role service_role belum punya izin lengkap pada public.${row.table_name} (jalankan migration 0006-0008).`);
    }
  }

  const rpcGrants = await client.query(`
    select p.proname,
           has_function_privilege('service_role', p.oid, 'EXECUTE') as service_exec,
           has_function_privilege('anon', p.oid, 'EXECUTE') as anon_exec,
           has_function_privilege('authenticated', p.oid, 'EXECUTE') as auth_exec
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in ('check_rate_limit', 'submit_duo_shots')
  `);
  for (const name of ["check_rate_limit", "submit_duo_shots"]) {
    const row = rpcGrants.rows.find((item) => item.proname === name);
    if (!row) throw new Error(`Fungsi public.${name} belum ada (jalankan migration 0008-0009).`);
    if (!row.service_exec || row.anon_exec || row.auth_exec) {
      throw new Error(`Grant fungsi public.${name} tidak aman; hanya service_role yang boleh EXECUTE.`);
    }
  }

  const templateSummary = await client.query(`
    select compatibility, count(*)::int as count
    from public.templates
    where is_active = true
    group by compatibility
    order by compatibility
  `);
  const templateCount = templateSummary.rows.reduce((total, row) => total + row.count, 0);
  if (templateCount < 1) {
    throw new Error("Belum ada template aktif di tabel templates (jalankan seed katalog).");
  }

  console.log("verified tables:", tableNames.join(", "));
  console.log("verified columns:", expectedColumns.join(", "));
  console.log(
    "verified buckets:",
    buckets.rows.map((row) => `${row.id} (${row.id === "template-assets" ? "publik baca" : "privat"})`).join(", "),
  );
  console.log(
    "active templates:",
    templateCount,
    `(${templateSummary.rows.map((row) => `${row.compatibility}:${row.count}`).join(", ")})`,
  );
} finally {
  await client.end();
}
