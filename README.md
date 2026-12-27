# danbooru-tag

A small setup for using a browser-connected AI agent to help upload and tag stuff on Danbooru (mostly from Pixiv and X/Twitter) without doing all the repetitive clicking by hand.

It uses a hybrid approach:
- **Browser (Helium / Chromium via MCP):** for Pixiv/X browsing, checking art quality visually, rating.
- **Local Node.js helper (`danbooru_helper.js`):** talks directly to Danbooru's API for fast duplicate checks, tag/alias verification with local caching, IQDB checks, artist lookups, and uploading. Uses Node built-ins only (no `npm install` needed).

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

2. Start your Chromium browser (I use Helium) with remote debugging on:
   ```bash
   /path/to/helium --remote-debugging-port=9222
   ```

3. Test the helper script:
   ```bash
   node danbooru_helper.js status
   node danbooru_helper.js verify-tags date_a_live 1girl solo
   node danbooru_helper.js check-dups 120433858
   ```

4. Open the folder in your agent and let it follow `AGENTS.md`.
