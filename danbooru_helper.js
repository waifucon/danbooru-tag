#!/usr/bin/env node
/**
 * Fast Danbooru API helper with local tag/seen caching.
 *
 * Uses Node.js built-ins only (native fetch with HTTP keep-alive, zero npm deps).
 * Reads DANBOORU_USERNAME and DANBOORU_API_KEY from environment or local .env file.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const BASE_DIR = path.dirname(fileURLToPath(import.meta.url));
const ENV_FILE = path.join(BASE_DIR, ".env");
const TAG_CACHE_FILE = path.join(BASE_DIR, "verified_tags.json");
const SEEN_FILE = path.join(BASE_DIR, "seen_ids.json");
const DEFAULT_BASE_URL = "https://danbooru.donmai.us";
const USER_AGENT = "danbooru-tag-helper/1.0 (local personal script)";
const VALID_RATINGS = new Set(["g", "s", "q", "e"]);

function loadEnv(filePath = ENV_FILE) {
  if (!fs.existsSync(filePath)) return;
  const content = fs.readFileSync(filePath, "utf8");
  for (const raw of content.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (!(key in process.env)) {
      process.env[key] = val;
    }
  }
}

function loadJson(filePath, fallback) {
  if (!fs.existsSync(filePath)) return fallback;
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch {
    return fallback;
  }
}

function sortKeysDeep(value) {
  if (Array.isArray(value)) return value.map(sortKeysDeep);
  if (value && typeof value === "object") {
    const out = {};
    for (const k of Object.keys(value).sort()) {
      out[k] = sortKeysDeep(value[k]);
    }
    return out;
  }
  return value;
}

function saveJson(filePath, data) {
  fs.writeFileSync(
    filePath,
    `${JSON.stringify(sortKeysDeep(data), null, 2)}\n`,
    "utf8"
  );
}

function getBaseUrl() {
  return (process.env.DANBOORU_BASE_URL || DEFAULT_BASE_URL).replace(/\/+$/, "");
}

function makeHeaders({ authRequired = false, contentType = null, skipAuth = false } = {}) {
  const headers = {
    "User-Agent": USER_AGENT,
    Accept: "application/json",
  };
  if (contentType) headers["Content-Type"] = contentType;

  if (!skipAuth) {
    const user = (process.env.DANBOORU_USERNAME || "").trim();
    const key = (process.env.DANBOORU_API_KEY || "").trim();
    if (user && key) {
      const token = Buffer.from(`${user}:${key}`, "utf8").toString("base64");
      headers.Authorization = `Basic ${token}`;
    } else if (authRequired) {
      throw new Error(
        `Missing DANBOORU_USERNAME or DANBOORU_API_KEY. Create ${ENV_FILE} from .env.example or export them in your shell.`
      );
    }
  }
  return headers;
}

async function apiRequest(
  method,
  endpoint,
  { params = null, body = null, authRequired = false, skipAuth = false, timeoutMs = 20000 } = {}
) {
  let url = `${getBaseUrl()}${endpoint}`;
  if (params) {
    const sp = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (Array.isArray(v)) {
        for (const item of v) sp.append(k, String(item));
      } else if (v !== undefined && v !== null) {
        sp.append(k, String(v));
      }
    }
    const qs = sp.toString();
    if (qs) url += `?${qs}`;
  }

  const hasBody = body !== null && body !== undefined;
  const res = await fetch(url, {
    method,
    headers: makeHeaders({
      authRequired,
      skipAuth,
      contentType: hasBody ? "application/json" : null,
    }),
    body: hasBody ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(timeoutMs),
  });

  const raw = await res.text();
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} on ${method} ${endpoint}: ${raw.slice(0, 500)}`);
  }
  return raw.trim() ? JSON.parse(raw) : {};
}

async function mapWithConcurrency(items, workers, fn) {
  const results = new Array(items.length);
  const limit = Math.max(1, Math.min(workers, items.length));
  let idx = 0;

  async function worker() {
    while (idx < items.length) {
      const current = idx++;
      results[current] = await fn(items[current], current);
    }
  }

  await Promise.all(Array.from({ length: limit }, worker));
  return results;
}

function parseFlags(argv, spec = {}) {
  const positional = [];
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--") {
      positional.push(...argv.slice(i + 1));
      break;
    }
    if (arg.startsWith("--")) {
      const eq = arg.indexOf("=");
      let name;
      let inlineVal;
      if (eq !== -1) {
        name = arg.slice(2, eq);
        inlineVal = arg.slice(eq + 1);
      } else {
        name = arg.slice(2);
      }
      const type = spec[name];
      if (!type) throw new Error(`Unknown option: --${name}`);
      if (type === "boolean") {
        flags[name] = inlineVal === undefined ? true : inlineVal !== "false";
      } else {
        const val = inlineVal !== undefined ? inlineVal : argv[++i];
        if (val === undefined) throw new Error(`Missing value for --${name}`);
        flags[name] = type === "int" ? Number.parseInt(val, 10) : val;
        if (type === "int" && Number.isNaN(flags[name])) {
          throw new Error(`Invalid integer for --${name}: ${val}`);
        }
      }
    } else {
      positional.push(arg);
    }
  }
  return { positional, flags };
}

function printUsage() {
  console.log(`Usage: danbooru_helper.js <command> [options]

Commands:
  check-dups <id...> [--workers 8] [--ignore-cache]
  verify-tags <tag...> [--workers 8] [--refresh]
  iqdb <image_url>
  artist <pixiv_user_id>
  create-artist --name <name> [--other-names "<names>"] [--urls "<urls>"] [--group-name <group>] [--dry-run]
  status [--username <name>]
  upload --source <url> --rating <g|s|q|e> --tags "<tags>" [--parent-id <id>] [--mark-seen-id <key>] [--dry-run]
  mark-seen <key> <status> [note]`);
}

async function cmdCheckDups(argv) {
  const { positional: ids, flags } = parseFlags(argv, {
    workers: "int",
    "ignore-cache": "boolean",
  });
  if (ids.length === 0) throw new Error("Provide at least one Pixiv artwork ID");

  const seen = loadJson(SEEN_FILE, {});
  const results = {};
  const toQuery = [];

  for (const pid of ids) {
    const key = `pixiv:${pid}`;
    if (!flags["ignore-cache"] && Object.hasOwn(seen, key)) {
      results[pid] = { cached: true, ...seen[key] };
    } else {
      toQuery.push(pid);
    }
  }

  if (toQuery.length > 0) {
    const fetched = await mapWithConcurrency(
      toQuery,
      flags.workers ?? 8,
      async (pid) => {
        const posts = await apiRequest("GET", "/posts.json", {
          params: { tags: `pixiv:${pid}` },
        });
        const matches = (Array.isArray(posts) ? posts : []).map((p) => ({
          id: p.id,
          rating: p.rating,
          w: p.image_width,
          h: p.image_height,
          file_size: p.file_size,
          ext: p.file_ext,
          parent_id: p.parent_id,
        }));
        return [pid, { cached: false, exists: matches.length > 0, matches }];
      }
    );
    for (const [pid, info] of fetched) results[pid] = info;
  }

  console.log(JSON.stringify(results, null, 2));
}

async function cmdVerifyTags(argv) {
  const { positional: rawArgs, flags } = parseFlags(argv, {
    workers: "int",
    refresh: "boolean",
  });
  const uniqueTags = [
    ...new Set(rawArgs.flatMap((t) => t.split(/\s+/)).filter(Boolean)),
  ];
  if (uniqueTags.length === 0) throw new Error("Provide at least one tag");

  const cache = loadJson(TAG_CACHE_FILE, {});
  const results = {};
  const toQuery = [];

  for (const tag of uniqueTags) {
    if (!flags.refresh && Object.hasOwn(cache, tag)) {
      results[tag] = cache[tag];
    } else {
      toQuery.push(tag);
    }
  }

  if (toQuery.length > 0) {
    const fetched = await mapWithConcurrency(
      toQuery,
      flags.workers ?? 8,
      async (tag) => {
        const found = await apiRequest("GET", "/tags.json", {
          params: { "search[name]": tag, limit: 1 },
        });
        if (Array.isArray(found) && found.length > 0 && (found[0].post_count ?? 0) > 0) {
          return [
            tag,
            {
              exists: true,
              cat: found[0].category,
              count: found[0].post_count,
              deprecated: Boolean(found[0].is_deprecated),
            },
          ];
        }
        const aliases = await apiRequest("GET", "/tag_aliases.json", {
          params: {
            "search[antecedent_name]": tag,
            "search[status]": "active",
            limit: 1,
          },
        });
        const aliasTo =
          Array.isArray(aliases) && aliases.length > 0
            ? aliases[0].consequent_name
            : null;
        return [tag, { exists: false, aliasTo }];
      }
    );

    for (const [tag, entry] of fetched) {
      cache[tag] = entry;
      results[tag] = entry;
    }
    saveJson(TAG_CACHE_FILE, cache);
  }

  const valid = [];
  const deprecated = [];
  const aliases = {};
  const missing = [];
  for (const [t, v] of Object.entries(results)) {
    if (v.deprecated) deprecated.push(t);
    else if (v.exists) valid.push(t);
    else if (v.aliasTo) aliases[t] = v.aliasTo;
    else missing.push(t);
  }

  console.log(
    JSON.stringify({ valid, deprecated, aliases, missing, details: results }, null, 2)
  );
}

async function cmdIqdb(argv) {
  const { positional } = parseFlags(argv);
  const url = positional[0];
  if (!url) throw new Error("Provide an image URL for IQDB check");

  const data = await apiRequest("GET", "/iqdb_queries.json", {
    params: { url },
    timeoutMs: 30000,
  });
  const matches = (Array.isArray(data) ? data : []).map((item) => {
    const post = item.post || {};
    return {
      score: item.score,
      post_id: post.id,
      rating: post.rating,
      source: post.source,
      w: post.image_width,
      h: post.image_height,
      file_size: post.file_size,
      ext: post.file_ext,
    };
  });
  console.log(JSON.stringify({ url, matches }, null, 2));
}

async function cmdArtist(argv) {
  const { positional } = parseFlags(argv);
  const pixivUserId = positional[0];
  if (!pixivUserId) throw new Error("Provide a numeric Pixiv user ID");

  const found = await apiRequest("GET", "/artists.json", {
    params: { "search[url_matches]": `*pixiv.net*users/${pixivUserId}*`, limit: 5 },
  });
  const out = (Array.isArray(found) ? found : []).map((a) => ({
    id: a.id,
    name: a.name,
    other_names: a.other_names || [],
    is_deleted: Boolean(a.is_deleted),
    is_banned: Boolean(a.is_banned),
    urls: (a.urls || [])
      .filter((u) => u.is_active !== false)
      .map((u) => u.url),
  }));
  console.log(JSON.stringify(out, null, 2));
}

async function cmdCreateArtist(argv) {
  const { flags } = parseFlags(argv, {
    name: "string",
    "other-names": "string",
    urls: "string",
    "group-name": "string",
    "dry-run": "boolean",
  });
  if (!flags.name) throw new Error("Missing required --name");

  const artist = { name: flags.name.trim() };
  if (flags["other-names"]) artist.other_names_string = flags["other-names"].trim();
  if (flags.urls) artist.url_string = flags.urls.trim().split(/[\s,]+/).join("\n");
  if (flags["group-name"]) artist.group_name = flags["group-name"].trim();

  const payload = { artist };
  if (flags["dry-run"]) {
    console.log(JSON.stringify({ dry_run: true, payload }, null, 2));
    return;
  }

  const res = await apiRequest("POST", "/artists.json", {
    body: payload,
    authRequired: true,
    timeoutMs: 30000,
  });
  console.log(JSON.stringify(res, null, 2));
}

async function cmdStatus(argv) {
  const { flags } = parseFlags(argv, {
    username: "string",
  });
  const user = (flags.username || process.env.DANBOORU_USERNAME || "").trim();
  if (!user) {
    throw new Error("Provide --username or set DANBOORU_USERNAME in .env");
  }

  const statuses = ["active", "pending", "deleted", "flagged"];
  const counts = await Promise.all(
    statuses.map(async (st) => {
      const res = await apiRequest("GET", "/counts/posts.json", {
        params: { tags: `user:${user} status:${st}` },
        skipAuth: true,
      });
      return [st, res?.counts?.posts ?? 0];
    })
  );
  const stats = { total: 0 };
  for (const [st, count] of counts) {
    stats[st] = count;
    stats.total += count;
  }
  console.log(JSON.stringify({ username: user, stats }, null, 2));
}

async function cmdUpload(argv) {
  const { flags } = parseFlags(argv, {
    source: "string",
    rating: "string",
    tags: "string",
    "parent-id": "int",
    "upload-id": "int",
    "mark-seen-id": "string",
    "dry-run": "boolean",
  });
  if (!flags.source && !flags["upload-id"]) {
    throw new Error("Missing required --source (or --upload-id to resume)");
  }
  if (!flags.rating || !VALID_RATINGS.has(flags.rating)) {
    throw new Error("Missing or invalid --rating (expected g, s, q, or e)");
  }
  if (!flags.tags) throw new Error("Missing required --tags");

  const uploadPayload = flags["upload-id"]
    ? null
    : {
        upload: {
          source: flags.source,
        },
      };
  const postDraft = {
    post: {
      rating: flags.rating,
      tag_string: flags.tags.trim(),
    },
  };
  if (flags.source) postDraft.post.source = flags.source;
  if (flags["parent-id"]) postDraft.post.parent_id = flags["parent-id"];

  if (flags["dry-run"]) {
    console.log(
      JSON.stringify({ dry_run: true, uploadPayload, postDraft }, null, 2)
    );
    return;
  }

  let upload;
  if (flags["upload-id"]) {
    upload = await apiRequest("GET", `/uploads/${flags["upload-id"]}.json`, {
      authRequired: true,
      timeoutMs: 30000,
    });
  } else {
    upload = await apiRequest("POST", "/uploads.json", {
      body: uploadPayload,
      authRequired: true,
      timeoutMs: 60000,
    });
  }

  const maxPolls = 30;
  for (let i = 0; i < maxPolls && upload.status !== "completed"; i++) {
    if (upload.status === "error") {
      throw new Error(`Upload #${upload.id} failed: ${upload.error || "unknown error"}`);
    }
    await new Promise((r) => setTimeout(r, 1000));
    upload = await apiRequest("GET", `/uploads/${upload.id}.json`, {
      authRequired: true,
      timeoutMs: 30000,
    });
  }

  if (upload.status !== "completed") {
    throw new Error(`Upload #${upload.id} timed out with status: ${upload.status}`);
  }

  const assets = upload.upload_media_assets || [];
  if (assets.length === 0) {
    throw new Error(`Upload #${upload.id} completed with no media assets`);
  }
  const asset = assets[0];
  if (asset.media_asset?.post?.id) {
    console.log(
      JSON.stringify(
        {
          duplicate: true,
          upload_id: upload.id,
          post_id: asset.media_asset.post.id,
        },
        null,
        2
      )
    );
    return;
  }

  if (asset.canonical_url) postDraft.post.source = asset.canonical_url;

  const postBody = {
    upload_media_asset_id: asset.id,
    post: postDraft.post,
  };

  const post = await apiRequest("POST", "/posts.json", {
    body: postBody,
    authRequired: true,
    timeoutMs: 60000,
  });

  console.log(
    JSON.stringify({ upload_id: upload.id, post_id: post.id, post }, null, 2)
  );

  if (flags["mark-seen-id"]) {
    const seen = loadJson(SEEN_FILE, {});
    seen[flags["mark-seen-id"]] = {
      status: "uploaded",
      upload_id: upload.id,
      post_id: post.id ?? null,
      rating: flags.rating,
    };
    saveJson(SEEN_FILE, seen);
  }
}

async function cmdMarkSeen(argv) {
  const { positional } = parseFlags(argv);
  const [key, status, ...noteParts] = positional;
  if (!key || !status) {
    throw new Error("Usage: mark-seen <key> <status> [note]");
  }
  const seen = loadJson(SEEN_FILE, {});
  const entry = { status };
  const note = noteParts.join(" ").trim();
  if (note) entry.note = note;
  seen[key] = entry;
  saveJson(SEEN_FILE, seen);
  console.log(JSON.stringify({ [key]: entry }, null, 2));
}

const COMMANDS = {
  "check-dups": cmdCheckDups,
  "verify-tags": cmdVerifyTags,
  iqdb: cmdIqdb,
  artist: cmdArtist,
  "create-artist": cmdCreateArtist,
  status: cmdStatus,
  upload: cmdUpload,
  "mark-seen": cmdMarkSeen,
};

async function main() {
  loadEnv();
  const [cmd, ...rest] = process.argv.slice(2);
  if (!cmd || cmd === "-h" || cmd === "--help") {
    printUsage();
    return;
  }
  const handler = COMMANDS[cmd];
  if (!handler) {
    printUsage();
    throw new Error(`Unknown command: ${cmd}`);
  }
  await handler(rest);
}

main().catch((err) => {
  console.error(JSON.stringify({ error: err.message }, null, 2));
  process.exit(1);
});
