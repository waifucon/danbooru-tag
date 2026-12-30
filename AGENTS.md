Danbooru workflow instructions for agents. Follow site guidelines and avoid excessive requests.

## CLI Helper (`danbooru_helper.js`)

Prefer `node danbooru_helper.js` (configured via `.env` from `.env.example`) over manual browser actions. **Never commit `.env` or print secrets/API keys.**

- `check-dups <id1> <id2> ...`: Parallel `pixiv:<id>` duplicate check (`seen_ids.json` cache).
- `verify-tags <tag1> <tag2> ...`: Parallel tag/alias check (`verified_tags.json` cache; flags deprecated/missing tags).
- `iqdb <image_url>`: Reverse-image check via `/iqdb_queries.json` (catches X/Twitter cross-posts).
- `artist <pixiv_user_id>`: Look up Danbooru artist entry by Pixiv profile URL.
- `create-artist --name <name> [--other-names "<names>"] [--urls "<urls>"] [--group-name <group>] [--dry-run]`: Create a new Danbooru artist entry via `POST /artists.json` (requires `artists:create` scope).
- `upload --source <url> --rating <g|s|q|e> --tags "<tags>" [--parent-id <id>] [--mark-seen-id pixiv:<id>]`: Submit via `POST /uploads.json` after visual, rating, and duplicate checks.
- `status`: Active, pending, deleted, and flagged counts.
- `mark-seen <key> <status> [note]`: Cache processed/skipped IDs in `seen_ids.json`.

## Tagging

- Use only verified Danbooru tags (`general`, `artist`, `copyright`, `character`, `meta`); check aliases, implications, wiki definitions, and example posts when ambiguous.
- Always run `verify-tags` and read its output **before** running `upload` (never chain `verify-tags && upload` in one command).
- Auto-swap deprecated or missing tags to the closest verified existing tag (alias > wiki equivalent > parent/general).
- If no accurate substitute exists, drop the tag and note it (plus whether a new tag may be warranted) in the summary.

## Sources & Artists (`x.com` & `pixiv.com`)

- Inspect the actual post page and keep canonical source URLs.
- Cross-check bios, links, pinned posts, and IDs before matching artists; flag missing/outdated Danbooru artist URLs.
- **Prefer/stick to artists who already have artworks uploaded on Danbooru** (verified existing artist tag via `artist <pixiv_user_id>`). Avoid uploading from artists with no Danbooru history unless explicitly requested.
- Prefer the highest-resolution, least-compressed original (e.g., Pixiv/lossless over compressed X/Twitter). If a lower-res version is already on Danbooru, flag it as a quality upgrade.
- Set `parent-id` for minor edits, crops, text/textless variants, or re-exports of existing posts.
- **Skip AI-generated art/accounts** (labels, bios, tags, warnings) and explain why.

## Quality & Style

- Skip rough sketches, flat or unrefined coloring, weak anatomy/proportions, QR-code/watermarked previews, or simple doodles that risk moderator deletion.
- Prioritize polished character rendering (clean linework, intentional lighting/shading, strong composition) over raw resolution alone.
- Avoid batch-uploading many works from the same borderline artist in one run; prefer proven artists with approved Danbooru posts and diversify sources.

## Autonomy & Escalation

- **Auto-submit** uploads, tag edits, artist updates, and wiki edits once source, artist match, non-AI status, and tags (including swaps) are verified. Log every action (target URL, changes, tag swaps) in the summary.
- **Stop for review** on AI suspicion, conflicting/unverifiable artist identity, or destructive/ambiguous actions (deletions, conflicting merges).
- Distinguish verified facts from inference; never fabricate URLs, IDs, or tags.
