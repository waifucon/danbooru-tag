#!/usr/bin/env node
/**
 * Lightweight Pixiv ajax helper (Node.js built-ins only, zero npm deps).
 *
 * Optionally reads PIXIV_PHPSESSID from environment or local .env file.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const BASE_DIR = path.dirname(fileURLToPath(import.meta.url));
const ENV_FILE = path.join(BASE_DIR, ".env");
const BASE_URL = "https://www.pixiv.net";
const USER_AGENT =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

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

function makeHeaders() {
  const headers = {
    "User-Agent": USER_AGENT,
    Accept: "application/json",
    Referer: `${BASE_URL}/en/`,
  };
  const sess = (process.env.PIXIV_PHPSESSID || "").trim();
  if (sess) {
    headers.Cookie = `PHPSESSID=${sess}`;
  }
  return headers;
}

async function pixivGet(endpoint, { params = null } = {}) {
  let url = `${BASE_URL}${endpoint}`;
  if (params) {
    const sp = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null && v !== "") sp.append(k, String(v));
    }
    const qs = sp.toString();
    if (qs) url += `?${qs}`;
  }

  const res = await fetch(url, {
    method: "GET",
    headers: makeHeaders(),
  });

  const raw = await res.text();
  if (res.status === 403 || res.status === 429) {
    throw new Error(`HTTP ${res.status} on ${endpoint}: ${raw.slice(0, 300)}`);
  }
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} on ${endpoint}: ${raw.slice(0, 300)}`);
  }

  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    throw new Error(`Non-JSON response on ${endpoint}: ${raw.slice(0, 300)}`);
  }
  if (data.error) {
    throw new Error(`Pixiv API error on ${endpoint}: ${data.message || "unknown error"}`);
  }
  return data;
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
  console.log(`Usage: pixiv_helper.js <command> [options]

Commands:
  illust <id...>
  search <query> [--page 1] [--mode safe|r18|all] [--order date_d|popular_d] [--limit 20] [--min-res 1000]
  user <pixiv_user_id> [--works] [--limit 20]
  ranking [--mode daily|weekly|monthly] [--page 1] [--limit 20]
  download <id...> [--out <dir>] [--regular]
  status`);
}

async function cmdIllust(argv) {
  const { positional: ids } = parseFlags(argv);
  if (ids.length === 0) throw new Error("Provide at least one Pixiv artwork ID");

  const results = {};
  for (let i = 0; i < ids.length; i++) {
    const id = ids[i];
    const data = await pixivGet(`/ajax/illust/${id}`);
    const b = data.body || {};
    results[id] = {
      id: b.id,
      title: b.title,
      userId: b.userId,
      userName: b.userName,
      w: b.width,
      h: b.height,
      pageCount: b.pageCount,
      aiType: b.aiType,
      xRestrict: b.xRestrict,
      bookmarkCount: b.bookmarkCount,
      likeCount: b.likeCount,
      viewCount: b.viewCount,
      tags: (b.tags?.tags || []).map((t) => t.tag),
      description: (b.description || "").replace(/<[^>]+>/g, " ").trim().slice(0, 300),
      original: b.urls?.original || null,
      regular: b.urls?.regular || null,
    };
  }
  console.log(JSON.stringify(ids.length === 1 ? results[ids[0]] : results, null, 2));
}

async function cmdSearch(argv) {
  const { positional, flags } = parseFlags(argv, {
    page: "int",
    mode: "string",
    order: "string",
    limit: "int",
    "min-res": "int",
  });
  const query = positional.join(" ").trim();
  if (!query) throw new Error("Provide a search query");

  const page = flags.page ?? 1;
  const mode = flags.mode ?? "safe";
  const order = flags.order ?? "date_d";
  const limit = flags.limit ?? 20;
  const minRes = flags["min-res"] ?? 1000;

  const data = await pixivGet(`/ajax/search/artworks/${encodeURIComponent(query)}`, {
    params: {
      word: query,
      order,
      mode,
      p: page,
      s_mode: "s_tag",
      type: "illust",
      lang: "en",
    },
  });

  const items = (data.body?.illustManga?.data || [])
    .filter((x) => {
      if (!x.id) return false;
      if (x.aiType === 2) return false;
      if (x.pageCount !== 1) return false;
      if (x.width < minRes && x.height < minRes) return false;
      return true;
    })
    .slice(0, limit)
    .map((x) => ({
      id: String(x.id),
      title: x.title,
      userId: String(x.userId),
      userName: x.userName,
      w: x.width,
      h: x.height,
      aiType: x.aiType,
      tags: (x.tags || []).slice(0, 6),
    }));

  console.log(JSON.stringify({ query, page, mode, order, count: items.length, items }, null, 2));
}

async function cmdUser(argv) {
  const { positional, flags } = parseFlags(argv, {
    works: "boolean",
    limit: "int",
  });
  const uid = positional[0];
  if (!uid) throw new Error("Provide a numeric Pixiv user ID");

  const profileData = await pixivGet(`/ajax/user/${uid}`, { params: { full: 1 } });
  const b = profileData.body || {};
  const out = {
    userId: b.userId,
    name: b.name,
    pixivId: b.pixivId,
    comment: b.comment || "",
    webpage: b.webpage || null,
    social: b.social || {},
  };

  if (flags.works) {
    const all = await pixivGet(`/ajax/user/${uid}/profile/all`);
    const limit = flags.limit ?? 20;
    out.illustIds = Object.keys(all.body?.illusts || {})
      .sort((a, b) => Number(b) - Number(a))
      .slice(0, limit);
  }

  console.log(JSON.stringify(out, null, 2));
}

async function cmdRanking(argv) {
  const { flags } = parseFlags(argv, {
    mode: "string",
    page: "int",
    limit: "int",
  });
  const mode = flags.mode ?? "daily";
  const page = flags.page ?? 1;
  const limit = flags.limit ?? 20;

  const data = await pixivGet("/ranking.php", {
    params: { mode, content: "illust", p: page, format: "json" },
  });

  const items = (data.contents || [])
    .filter(
      (x) =>
        String(x.illust_page_count) === "1" &&
        String(x.illust_type) === "0" &&
        x.width > 100 &&
        x.height > 100 &&
        Boolean(x.title)
    )
    .slice(0, limit)
    .map((x) => ({
      id: String(x.illust_id),
      title: x.title,
      userId: String(x.user_id),
      userName: x.user_name,
      w: x.width,
      h: x.height,
      tags: (x.tags || []).slice(0, 6),
    }));

  console.log(JSON.stringify({ mode, page, count: items.length, items }, null, 2));
}

async function cmdDownload(argv) {
  const { positional: ids, flags } = parseFlags(argv, {
    out: "string",
    regular: "boolean",
  });
  if (ids.length === 0) throw new Error("Provide at least one Pixiv artwork ID");

  const outDir = path.resolve(flags.out || ".");
  fs.mkdirSync(outDir, { recursive: true });

  const results = [];
  for (const id of ids) {
    const data = await pixivGet(`/ajax/illust/${id}`);
    const b = data.body || {};
    const imgUrl = flags.regular ? b.urls?.regular : b.urls?.original || b.urls?.regular;
    if (!imgUrl) throw new Error(`No downloadable image URL found for ${id}`);

    const ext = path.extname(new URL(imgUrl).pathname) || ".jpg";
    const fileName = flags.regular ? `${id}_regular${ext}` : `${id}${ext}`;
    const dest = path.join(outDir, fileName);

    const res = await fetch(imgUrl, {
      method: "GET",
      headers: {
        "User-Agent": USER_AGENT,
        Referer: `${BASE_URL}/`,
      },
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} downloading ${imgUrl}`);
    }
    const buf = Buffer.from(await res.arrayBuffer());
    fs.writeFileSync(dest, buf);
    results.push({ id: String(id), path: dest, bytes: buf.length, url: imgUrl });
  }

  console.log(JSON.stringify(results.length === 1 ? results[0] : results, null, 2));
}

async function cmdStatus() {
  const data = await pixivGet("/touch/ajax/user/self/status");
  const u = data.body?.user_status;
  if (!u || !u.is_logged_in) {
    console.log(
      JSON.stringify({
        is_logged_in: false,
        has_cookie: Boolean((process.env.PIXIV_PHPSESSID || "").trim()),
      }, null, 2)
    );
    return;
  }
  console.log(
    JSON.stringify(
      {
        is_logged_in: true,
        user_id: u.user_id,
        user_name: u.user_name,
        user_account: u.user_account,
        is_premium: Boolean(u.is_premium),
        hide_ai_works: Boolean(u.hide_ai_works),
        is_sensitive_viewable: Boolean(u.is_sensitive_viewable),
      },
      null,
      2
    )
  );
}

const COMMANDS = {
  illust: cmdIllust,
  search: cmdSearch,
  user: cmdUser,
  ranking: cmdRanking,
  download: cmdDownload,
  status: cmdStatus,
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
