# MomiCore preview hosting: persistent-data migration plan

Status: planning only. This document is on the `hosting-preview` branch. It does not change the live site, Supabase schema, or production data.

## Why this is required

The Express server writes application state to `.data/*.json`. Render's free service has an ephemeral filesystem, so these files cannot be treated as durable storage across restarts, sleeps, or redeploys. Do not deploy the current branch as a user-facing replacement until this is addressed.

## Local state found in `server.ts`

The current server reads/writes these local JSON stores:

- `daily_visitors.json` — visitor and page-view history
- `landing_store.json` — landing-page state
- `creator_analytics.json` — creator analytics state
- `shorts_store.json` — Shorts-related state
- `messenger_rooms.json` — Messenger room state
- `slides_store.json` — slide/presentation state
- `pioneers.json` — pioneer records

These stores have different shapes and update paths. They must be migrated deliberately; a generic file-system replacement without checking read/write semantics could silently lose data or break features.

## Proposed storage design

Use the existing MomiCore Supabase project (project ref `gwwhdxpjxtjquluemldq`) as the durable store, not a new paid service.

For the first compatibility phase, keep each existing JSON document as a separate JSONB payload keyed by a fixed server-owned namespace. A dedicated table should have:

- `state_key` — primary key, restricted to the seven known keys
- `payload` — JSONB document
- `updated_at` — timestamp maintained by Postgres

Security requirements:

- Enable RLS.
- Revoke all table privileges from `anon` and `authenticated`.
- Grant only the server's `service_role` the operations it needs.
- Keep `SUPABASE_SERVICE_ROLE_KEY` exclusively in the host's server-side environment; never expose it as a `VITE_*` variable or to browser code.
- Do not create a public read/write policy for this table.

The first implementation should preserve the existing in-memory data structures and route behavior, loading durable documents during server startup and persisting updates through a server-only adapter. It must handle Supabase errors explicitly and must not silently reset valid state to empty data.

## Migration and rollout sequence

1. Create a branch-only SQL migration and storage adapter; do not apply the migration to the live Supabase project yet.
2. Add a one-time, repeatable import path for the current `.data/*.json` files if they exist. Preserve a backup before import; never overwrite a non-empty database payload without an explicit migration decision.
3. Convert each store and verify read, write, restart, and concurrent-update behavior.
4. Add automated tests for empty database, existing database, malformed legacy JSON, Supabase unavailable, and successful persistence.
5. Run build and lint checks on `hosting-preview`.
6. Deploy a private preview only after all required secrets are configured in Render. Keep auto-deploy disabled.
7. Compare the preview against the live site, including WebSockets, Auth, uploads, API routes, and all route-specific HTML entry points.
8. Switch the public URL only after explicit approval and a rollback plan.

## Important constraints

- No Supabase migration is applied by this plan.
- No production database rows are changed.
- No secrets are committed to GitHub.
- No paid Render plan, Supabase upgrade, custom domain, or other paid service is authorized.
- Render preview is not production-ready until the persistence and feature tests pass.


## Additional implementation findings (29 December 2026)

Inspection of the current `server.ts` confirms that this is not safe to solve by swapping file writes for remote calls mechanically:

- The visitor store is loaded synchronously at module initialization and written through a debounced synchronous file write.
- Other stores use separate load/write functions and have different validation and cleanup rules (including removal of demo records).
- Messenger room persistence includes synchronous read/write operations.
- Slides, Shorts, and Pioneers each create local media directories and serve those directories as static paths. A persistent JSON database alone does not preserve those uploaded files.
- Additional media paths observed include `.data/shorts_media`, `.data/slides_media`, and `.data/pioneers_media`.

### Required changes before preview deployment

1. Inventory every `.data` file, media directory, upload endpoint, and static media route; identify whether any other routes write files outside the three confirmed media directories.
2. Design a server-side persistence layer that respects the existing synchronous call sites. Do not introduce unawaited asynchronous writes or silently return empty state when remote storage is unavailable.
3. Move user-uploaded media to Supabase Storage (or another approved persistent object store) and preserve existing public/private access rules and URLs. Database JSONB migration alone is insufficient.
4. Implement startup loading, serialized writes/locking, retries, explicit health failures, and a safe legacy import that never overwrites existing remote state.
5. Add integration tests for media upload/read, restart persistence, concurrent updates, and remote-service failure before creating a preview service.

No application code or database schema was changed by this inspection. The current preview configuration remains manual-deploy only.


## Storage audit from `server.ts` (29 December 2026)

### JSON documents and behavior

| Key / file | Current behavior | Migration concern |
|---|---|---|
| `daily_visitors.json` | Loaded before server startup; debounced writes; in-memory sessions and visitor history | Must be loaded before accepting traffic; concurrent instances need atomic updates or a single-writer design. |
| `landing_store.json` | Loaded during server startup; sanitizes demo entries and may rewrite migrated data | Preserve its filtering/migration rules and seeded fallback values. |
| `creator_analytics.json` | Loaded during server startup; debounced writes; filters demo records | Preserve filters and avoid losing rapid analytics events during async writes. |
| `shorts_store.json` | Loaded during server startup; filters demo profiles/posts; writes on mutations | Preserve filtering and coordinate updates with media object storage. |
| `messenger_rooms.json` | Read and written synchronously by room operations | Convert every caller to awaited operations or provide a deliberate single-process persistence boundary; do not use fire-and-forget remote writes. |
| `slides_store.json` | Loaded during startup; writes on admin slide changes | Preserve slide ordering/validation and ensure image objects exist before publishing references. |
| `pioneers.json` | Loaded during startup; private visibility is the default; owner controls visibility | Preserve private-by-default behavior and owner-only writes. |

### Local media and routes confirmed

- Shorts uploads: `POST /api/shorts/upload-media`; up to 75 MB; currently written under `.data/shorts_media` and served at `/shorts-media/*`.
- Slide image uploads: `POST /api/admin/slides/upload`; owner-only; up to 20 MB; currently written under `.data/slides_media` and served at `/slides-media/*`.
- Pioneer portrait uploads: `POST /api/admin/pioneers/upload`; owner-only; up to 20 MB; currently written under `.data/pioneers_media` and served at `/pioneers-media/*`.
- These routes return relative URLs which are saved into the JSON documents. A migration must either preserve those paths through server proxy routes or update stored URLs and clients in a backwards-compatible way.

### Architecture decision required

The current stores are synchronous and are initialized inside `startServer()` before the listener starts. Supabase network calls are asynchronous. A safe migration therefore requires an explicit async startup phase that loads all seven documents before `server.listen`, followed by converting every write call site to await a serialized persistence queue (or another concurrency-safe repository layer). It is unsafe to insert Supabase calls into the existing synchronous functions, or to keep swallowing persistence failures as the current local-file fallback does.

The three media routes also require Supabase Storage bucket design, upload/download authorization, object naming, content-type and size enforcement, cache behavior, and compatibility for existing relative URLs. Existing media files on the current live host are not automatically available to a new host; they must be backed up and imported from a source the owner can access before cutover.

### Audit boundary

This audit covers all file-system data paths found in the current `server.ts` (seven JSON documents and three media directories). Static build assets and the three HTML entrypoint reads are deployment artifacts, not user data stores. No runtime code was changed and no migration was applied.


## Preview configuration gaps

The current `render.yaml` lists the browser-safe Supabase URL and publishable key, Gemini key, and app URL. It does not yet define the server-only credential needed for the proposed persistence adapter. Before any preview deploy, configure `SUPABASE_SERVICE_ROLE_KEY` as a private Render environment secret (never a `VITE_*` variable); do not commit its value to GitHub. The server must fail closed if this secret is missing rather than start with empty stores.

The existing `render.yaml` remains `autoDeploy: false`. No Render service has been created or connected, and no credentials have been requested or stored.

## Next implementation sequence

1. Refactor server startup to asynchronously load all remote JSON documents and validate them before opening the HTTP listener.
2. Introduce a server-only repository with per-key serialized writes, explicit error propagation, and no automatic empty-state fallback on remote failure.
3. Add Supabase Storage integration for the three upload classes, retaining the existing relative URL endpoints as compatibility proxies.
4. Add a non-destructive import command that reads a verified backup, reports counts and hashes, and refuses to overwrite any populated remote key or object path.
5. Add tests and run the production build/type check on the preview branch.
6. Only after review, configure Render secrets and create a private preview service. No public URL cutover is part of this step.

The repository currently has no verified copy of the live host's `.data` folder or uploaded media. A deployment cannot safely preserve the current live data until an owner-accessible backup/export is obtained.
