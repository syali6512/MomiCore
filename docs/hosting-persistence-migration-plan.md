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
