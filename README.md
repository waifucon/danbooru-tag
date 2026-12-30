# danbooru-tag

A small setup for using a browser-connected AI agent to help upload and tag stuff on Danbooru (mostly from Pixiv and X/Twitter) without doing all the repetitive clicking by hand.

It uses a hybrid approach:
- **Browser (Helium / Chromium via MCP):** for X browsing and visual checks when needed.
- **Local Node.js helpers (`danbooru_helper.js` & `pixiv_helper.js`):** talk directly to Danbooru's API (duplicate checks, tag/alias verification with local caching, IQDB checks, artist lookups/creation, and uploading) and Pixiv's ajax endpoints (artwork metadata, search, ranking, user profiles, and downloads). Uses Node built-ins only (no `npm install` needed).

## Quick setup

1. Copy `.env.example` to `.env` and fill in your Danbooru username and API key.
   You can create a scoped key at https://danbooru.donmai.us/api_keys/new with:
   - `artists:create`
   - `artists:index`
   - `iqdb_queries:show`
   - `posts:create`
   - `posts:index`
   - `tag_aliases:index`
   - `tags:index`
   - `uploads:create`
   - `uploads:show`

   Optionally add `PIXIV_PHPSESSID` from a logged-in browser if you want `pixiv_helper.js` to access logged-in endpoints.

2. Start your Chromium browser (I use Helium) with remote debugging on:
   ```bash
   /path/to/helium --remote-debugging-port=9222
   ```

3. Test the helper scripts:
   ```bash
   node danbooru_helper.js status
   node danbooru_helper.js verify-tags date_a_live 1girl solo
   node danbooru_helper.js check-dups 120433858
   node pixiv_helper.js status
   node pixiv_helper.js ranking --limit 5
   ```

4. Open the folder in your agent and let it follow `AGENTS.md`.
