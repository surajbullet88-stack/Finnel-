// Bridges an incoming web Request to the original MastiBase Express-style app.
import fs from "node:fs";
import path from "node:path";
import app from "./app";
import { db } from "./db";
import { createRes } from "./shims/express";

const CORS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS, PATCH",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, x-api-key, x-user-id, x-user-name, X-Requested-With, Range, Accept, Cache-Control",
  "Access-Control-Expose-Headers": "Content-Range, Accept-Ranges, Content-Length, Content-Type",
};

const LOCAL_UPLOADS_DIR = "/tmp/mastibase-uploads";
const LOCAL_STATE_FILE = "/tmp/mastibase_state.json";
let localHydrated = false;
let writeTail: Promise<void> = Promise.resolve();

function runWithWriteLock<T>(fn: () => Promise<T>): Promise<T> {
  const next = writeTail.then(fn, fn);
  writeTail = next.then(() => undefined, () => undefined);
  return next;
}

function hasSupabaseAdminEnv(): boolean {
  return Boolean(process.env["SUPABASE_URL"] && process.env["SUPABASE_SERVICE_ROLE_KEY"]);
}

function getMimeType(filename: string): string {
  const ext = path.extname(filename).toLowerCase();
  if (ext === ".mp4" || ext === ".m4v") return "video/mp4";
  if (ext === ".webm") return "video/webm";
  if (ext === ".mov") return "video/quicktime";
  if (ext === ".jpg" || ext === ".jpeg") return "image/jpeg";
  if (ext === ".png") return "image/png";
  if (ext === ".webp") return "image/webp";
  if (ext === ".gif") return "image/gif";
  return "application/octet-stream";
}

export async function handleLegacy(request: Request): Promise<Response> {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });

  const url = new URL(request.url);
  const useSupabase = hasSupabaseAdminEnv();

  let bucket: any = null;
  let supabaseAdmin: any = null;
  if (useSupabase) {
    const mod = await import("@/integrations/supabase/client.server");
    supabaseAdmin = mod.supabaseAdmin;
    bucket = supabaseAdmin.storage.from("uploads");
  }

  // Media files: serve from Supabase storage if configured, otherwise local /tmp/mastibase-uploads.
  if (url.pathname.startsWith("/uploads/")) {
    const name = decodeURIComponent(url.pathname.slice("/uploads/".length));
    if (useSupabase && bucket) {
      const { data, error } = await bucket.createSignedUrl(name, 60 * 60 * 24 * 7);
      if (error || !data) {
        return Response.json({ success: false, error: "Media file not found" }, { status: 404, headers: CORS });
      }
      return new Response(null, { status: 302, headers: { ...CORS, Location: data.signedUrl, "Cache-Control": "public, max-age=3600" } });
    }
    const safeName = path.basename(name);
    const localPath = path.join(LOCAL_UPLOADS_DIR, safeName);
    if (!fs.existsSync(localPath)) {
      return Response.json({ success: false, error: "Media file not found" }, { status: 404, headers: CORS });
    }
    const buf = fs.readFileSync(localPath);
    return new Response(request.method === "HEAD" ? null : buf, {
      status: 200,
      headers: {
        ...CORS,
        "Content-Type": getMimeType(safeName),
        "Content-Length": String(buf.byteLength),
        "Accept-Ranges": "bytes",
        "Cache-Control": "public, max-age=3600",
      },
    });
  }

  const headers: Record<string, string> = {};
  request.headers.forEach((v, k) => (headers[k.toLowerCase()] = v));
  headers["host"] = headers["x-forwarded-host"] || url.host;
  if (!headers["x-forwarded-proto"]) headers["x-forwarded-proto"] = url.protocol.replace(":", "");

  const query: Record<string, any> = {};
  url.searchParams.forEach((v, k) => {
    if (k in query) query[k] = ([] as any[]).concat(query[k], v);
    else query[k] = v;
  });

  let body: any = {};
  let formData: FormData | undefined;
  const ct = headers["content-type"] || "";
  if (!["GET", "HEAD"].includes(request.method)) {
    try {
      if (ct.includes("application/json")) body = await request.json();
      else if (ct.includes("multipart/form-data") || ct.includes("application/x-www-form-urlencoded")) {
        formData = await request.formData();
        formData.forEach((v, k) => {
          if (typeof v === "string") body[k] = k in body ? ([] as any[]).concat(body[k], v) : v;
        });
      } else {
        const t = await request.text();
        if (t) { try { body = JSON.parse(t); } catch { body = t; } }
      }
    } catch {
      body = {};
    }
  }

  const isReadOnly = request.method === "GET" || request.method === "HEAD";

  const executeWithDb = async (): Promise<Response> => {
    let allowSupabaseWrite = true;

    // Load database state.
    if (useSupabase && supabaseAdmin) {
      const { data: row, error: loadError } = await supabaseAdmin
        .from("app_state")
        .select("data")
        .eq("id", 1)
        .maybeSingle();

      if (loadError) {
        // Never overwrite remote database when reading failed transiently.
        allowSupabaseWrite = false;
        console.error("[MastiBase] Failed to load app_state from Supabase:", loadError.message);
      } else {
        db.__dirty = false;
        if (row?.data) {
          db.__hydrate(row.data);
        }
      }
    } else {
      if (!localHydrated) {
        localHydrated = true;
        if (fs.existsSync(LOCAL_STATE_FILE)) {
          try {
            const parsed = JSON.parse(fs.readFileSync(LOCAL_STATE_FILE, "utf-8"));
            db.__hydrate(parsed);
          } catch {
            // Use default seeded db state
          }
        }
      }
      db.__dirty = false;
    }

    const req: any = {
      method: request.method,
      url: url.pathname + url.search,
      originalUrl: url.pathname + url.search,
      path: url.pathname,
      baseUrl: "",
      query,
      params: {},
      body,
      headers,
      protocol: headers["x-forwarded-proto"],
      hostname: url.hostname,
      ip: headers["cf-connecting-ip"] || headers["x-forwarded-for"] || "",
      _formData: formData,
      get(n: string) { return headers[n.toLowerCase()]; },
      header(n: string) { return headers[n.toLowerCase()]; },
      _saveUpload: async (name: string, file: File, type: string) => {
        if (useSupabase && bucket) {
          const { error } = await bucket.upload(name, file, { contentType: type, upsert: true });
          if (error) throw new Error(`Upload failed: ${error.message}`);
          return;
        }
        fs.mkdirSync(LOCAL_UPLOADS_DIR, { recursive: true });
        const safeName = path.basename(name);
        const ab = await file.arrayBuffer();
        fs.writeFileSync(path.join(LOCAL_UPLOADS_DIR, safeName), Buffer.from(ab));
      },
    };
    const res = createRes();

    const result: any = await (app as any).handle(req, res);
    if (!res.ended) {
      if (result?.err) {
        console.error("[MastiBase] Unhandled error:", result.err);
        res.status(500).json({ success: false, error: result.err?.message || "Server error" });
      } else {
        res.status(404).json({ success: false, error: "Endpoint not found" });
      }
    }

    if (db.__dirty) {
      if (useSupabase && supabaseAdmin) {
        if (allowSupabaseWrite) {
          const { error } = await supabaseAdmin
            .from("app_state")
            .upsert({ id: 1, data: db.__snapshot() as any, updated_at: new Date().toISOString() });
          if (error) console.error("[MastiBase] Failed to save data:", error.message);
        }
      } else {
        try {
          const tmpFile = `${LOCAL_STATE_FILE}.tmp.${Date.now()}`;
          fs.writeFileSync(tmpFile, JSON.stringify(db.__snapshot()));
          fs.renameSync(tmpFile, LOCAL_STATE_FILE);
        } catch (err) {
          console.error("[MastiBase] Failed to persist local state:", err);
        }
      }
      db.__dirty = false;
    }

    const out = new Headers(res.headers);
    Object.entries(CORS).forEach(([k, v]) => { if (!out.has(k)) out.set(k, v); });
    return new Response(request.method === "HEAD" ? null : res.body, { status: res.statusCode, headers: out });
  };

  if (isReadOnly) {
    // Ensure GET waits for any in-flight write commit so latest social/profile data is returned.
    await writeTail;
    return executeWithDb();
  }

  return runWithWriteLock(executeWithDb);
}
