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

## Pixiv Helper (`pixiv_helper.js`)

Prefer `node pixiv_helper.js` for quick Pixiv metadata, search, ranking, profile, and download lookups (optionally uses `PIXIV_PHPSESSID` from `.env`). Always visually inspect artworks before uploading.

- `illust <id1> <id2> ...`: Fetch artwork metadata (`w`, `h`, `aiType`, `xRestrict`, `tags`, `bookmarkCount`, `original`, `regular`).
- `search <query> [--page 1] [--mode safe|r18|all] [--order date_d|popular_d] [--limit 20] [--min-res 1000]`: Search single-page non-AI illustrations.
- `user <pixiv_user_id> [--works] [--limit 20]`: Fetch artist profile, bio, social links, and optional recent artwork IDs.
- `ranking [--mode daily|weekly|monthly] [--page 1] [--limit 20]`: Fetch single-page Pixiv rankings.
- `download <id1> <id2> ... [--out <dir>] [--regular]`: Download original (or `--regular` preview) images for visual inspection.
- `status`: Verify `PIXIV_PHPSESSID` and show logged-in account info.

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

- Skip rough sketches, uneven/shaky or overly loose/sketchy lineart, flat or amateur/dated coloring, stiff poses, weak anatomy/proportions, QR-code/watermarked previews (including prominent centered handle badges/logos), or simple doodles that risk moderator deletion or sitting unapproved.
- Scrutinize faces, proportions, and anatomy closely before uploading: skip pieces with uncanny/off-model faces, oversized/awkward head proportions or tight close-up crops that exaggerate the cranium, awkward expressions, stiff/thin limbs, twisted torso-to-pelvis or awkward hip/leg angles, disconnected joints, or flat/blocky/weird hands and fingers, even if the linework is clean.
- Avoid harsh, flat, chalky, or muddy/inconsistent airbrushed shading, heavy grain/noise overlays, or distracting chromatic aberration paired with minimal, basic geometric/striped, or repetitive backgrounds unless the character rendering itself is clearly standout.
- Skip floating/ungrounded poses on a blank background without shadows or props, oversized head-to-body proportions on an overly thin frame, hidden hands, or stubby/blocky footwear.
- Judge every artwork on its own rendering polish. Even pieces from artists with approved posts can get deleted or stall pending if linework, shading, or anatomy is rough.
- Prioritize polished character rendering (clean linework, intentional lighting/shading, strong composition) over raw resolution alone.
- Avoid batch-uploading many works from the same borderline artist in one run; prefer proven artists with approved Danbooru posts and diversify sources.

## Autonomy & Escalation

- **Auto-submit** uploads, tag edits, artist updates, and wiki edits once source, artist match, non-AI status, and tags (including swaps) are verified. Log every action (target URL, changes, tag swaps) in the summary.
- **Stop for review** on AI suspicion, conflicting/unverifiable artist identity, or destructive/ambiguous actions (deletions, conflicting merges).
- Distinguish verified facts from inference; never fabricate URLs, IDs, or tags.
