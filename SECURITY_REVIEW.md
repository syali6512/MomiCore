# MomiCore security review — 2026-12-23

## Status

**Not approved for public launch.** This branch contains an initial containment migration, not a complete security remediation or security certification.

## Changes in this branch

- Removed automatic administrator promotion for the first account created.
- Removed all automatic administrator promotion during signup. The existing owner account must be verified by UUID and granted admin manually through a controlled Supabase dashboard operation; existing admin flags are not bulk-changed by this migration.
- Restricted note creation to rows whose user_id matches auth.uid().
- Restricted inspected shorts-bucket upload paths (TUS, feed posts, studio avatar/cover, studio publishing and messenger image/voice) to a folder named with the authenticated user's UUID. Existing objects are not moved.
- Added per-account server rate limits for media uploads, post creation, messenger messages and room creation.
- Disabled the client-callable award_game_reward RPC until scores and rewards are validated by trusted server-side logic.
- Changed the primary account entry screen, upload-auth modal and shared auth modal to email OTP/link and Google OAuth only; removed password and name fields from those entry points.
- Disabled legacy PIN and passkey verification RPC execution until they are rebuilt to issue real Supabase sessions with server-side verification.
- Restricted pioneer-verification claims to the caller's own account unless the caller is already an administrator.
- Removed the verification-screen write that could overwrite an existing user's wallet balance.
- Protected admin, moderation, verification, confirmation and wallet fields against ordinary client writes on profile INSERT/UPDATE. Added a transaction-local guard used only by validated checkout, creator-tip and pioneer-verification database functions so wallet mutations are not accidentally blocked by the protection trigger.
- Added a Supabase Auth trigger to synchronize successful email OTP/magic-link confirmation into the protected profile flag.
- Disabled paid-room entry while the entry fee is still caller-supplied rather than server-priced.
- Removed email-address, username and browser-local-cache based admin elevation from the main profile service and route gate. Admin status is now read from the database profile row; new profiles are non-admin by default.
- Changed Express owner/admin route authorization to verify the Supabase JWT and read `is_admin` / `is_banned` from the caller's database profile. Removed email-based owner authorization and username-based owner classification; suspended users are rejected from authenticated server routes.
- Removed email/username-based owner checks from the active owner dashboard and protected all admin accounts from deletion in the dashboard UI.
- Ensure new email and Google accounts receive a default Studio record without overwriting existing Studio data.
- Added CI checks for TypeScript validation and a production Vite build.
- Updated the base schema signup trigger as well as the hardening migration so fresh installs do not promote the first account or a matching email automatically.

## Launch blockers still requiring remediation

1. **Profile privacy:** public SELECT on profiles and the members view expose fields that should not be public (including email, wallet balance, moderation and administrative state). Replace this with a least-privilege public profile projection and update every client query before tightening access.
2. **Passkey authentication:** assertion verification is performed in browser code after a public RPC returns the profile and stored public key. Move challenge generation, origin/RP validation, signature verification, counter checks and session issuance to a trusted server/Edge Function. Do not treat a browser-local profile as proof of identity.
3. **Legacy PIN login:** PIN verification RPC execution is disabled in this branch. If PIN login is ever reintroduced, it needs server-side IP/device rate limits, generic responses, monitoring and safe recovery controls.
4. **Wallet and commerce:** game rewards and caller-priced paid-room entry are disabled here. Checkout and creator tips use validated SECURITY DEFINER functions with transaction-local permission to update wallet balances. Still audit every deposit, refund and marketplace purchase path end-to-end. All balance changes must be atomic, server-authorized, idempotent and ledger-consistent. Never trust client-supplied prices, amounts, scores or recipient identifiers.
5. **Messenger authorization:** review invite/member-ID handling, public channel visibility, membership changes, message access and room deletion against the intended privacy model.
6. **Media and uploads:** verify every upload path and bucket, file type/size validation, malware/content moderation, ownership on update/delete, and public/private access expectations. Existing shorts objects outside per-user folders may need a controlled migration.
7. **Secrets and deployment:** scan the complete Git history and deployment variables; rotate any credential ever committed. Confirm production CORS, HTTPS, security headers, logging, backups and database network/access settings.
8. **Dependencies and build:** run lockfile-aware dependency auditing, typecheck, lint, unit/integration tests and a staging DAST/penetration test. GitHub Actions has successfully run dependency installation, TypeScript validation and a production Vite build on the security branch. No unit/integration suite, staging Supabase deployment, live production inspection or penetration test has been performed.

## Deployment warning

Do not apply the migration directly to production without first testing it against a staging database. Before deployment, verify the platform owner's auth.users UUID and preserve/restore the correct admin flag through a controlled dashboard-only operation. The storage path policy will reject uploads whose object names do not begin with the authenticated user's UUID. Existing objects are not automatically moved.

## Acceptance criteria before marketing

- No anonymous or ordinary authenticated caller can grant coins, promote admins, alter another user's data, or read private profile fields.
- All wallet/marketplace transactions are server-validated and ledger-consistent. Checkout and tips now use trusted database functions, but all wallet paths still require a complete end-to-end audit and staging tests.
- Authentication is verified server-side; no client-only identity trust.
- Storage ownership and access rules pass positive and negative tests.
- Automated dependency/security scans and application tests pass.
- Staging deployment passes authenticated and unauthenticated penetration tests.
- Production configuration, backups, monitoring and incident response are reviewed.


## Authentication decision and implementation

The intended public sign-in/sign-up methods are **email verification (OTP/link)** and **Continue with Google**. The email path uses Supabase `signInWithOtp` with `shouldCreateUser: true`, then verifies using OTP type `email`. Google uses Supabase OAuth. No password is requested on the primary authentication screen. Password-recovery components remain in the repository but are no longer linked from the primary screen; remove or formally retire them after checking all standalone app entry points.

Admin rights must be assigned to the verified platform-owner auth UUID through a controlled database/dashboard operation. Matching an email or username is not proof of ownership. Existing privileged profile rows are not bulk-demoted by the migration. The profile service no longer invents admin status from the email address, username, auth metadata or local cache.

## Additional verification still required

- Confirm Supabase Auth email OTP templates, expiry, resend throttling, allowed redirect URLs, Google provider credentials and OAuth redirect URLs in the actual Supabase project.
- The active `App.tsx` routes use the unified email/Google screen, and the shared modal routes now delegate to the same OTP/Google flow. Legacy `LoginPage` and `SignupPage` modules remain in the tree but are not imported by the active app router; keep them out of future routes or retire them.
- Validate the auth trigger, confirmation-sync trigger and profile RLS together in staging. Verify the server runtime can read the caller's own `profiles.is_admin` and `is_banned` fields; any profile lookup failure intentionally denies admin access. In particular, verify a user cannot set `profiles.is_confirmed` to true and thereby cause `auth.users.email_confirmed_at` to be set.
- The repository's base schema still defines a public profile SELECT policy and a `members` view selecting all profile columns. Write-side privilege escalation is now guarded in the schema/migration; private-field read exposure remains unresolved. Profile privacy remains a launch blocker.
- Inspect the active upload paths listed above against every storage bucket and live policy; this source review cannot confirm the deployed bucket configuration or legacy object ownership.
- Inspect the live database for additional permissive policies not represented in `supabase_schema.sql`. PostgreSQL permissive policies combine with OR; leaving an older broad policy in place can negate a new restrictive policy.


## Profile privacy remediation — implementation added, validation pending

The security branch now defines a least-privilege `public.public_profiles` projection containing only public identity/display fields (UUID, username, display name, avatar, bio, badge, banner, verification state, public counters and creation date). Banned profiles are excluded. The legacy `public.members` compatibility view is also limited to that projection.

The migration revokes direct table access to `profiles` from anon/authenticated, restores authenticated table privileges subject to RLS, removes all existing SELECT policies on `profiles` (including unknown permissive policies), and replaces them with owner-or-admin row access. Anonymous and authenticated discovery reads are granted through the two safe views only.

The current client discovery reads in Home, Explore, Studio Profile and Messenger were redirected to `public_profiles`. The self-profile and admin paths continue to use `profiles`, subject to owner/admin RLS. The compatibility `members` fallback now returns only public fields.

**Not yet validated:** the SQL migration has not been executed against staging; view ownership/privileges and PostgREST behavior must be tested on the actual Supabase version; every remaining repository query and all connected app entry points still need a complete audit; CI for this commit is running. Check for dependent objects before applying the view replacement. Do not deploy to production until staging proves that anonymous users cannot query private columns, ordinary users can read only their own private row, admins retain required access, and public creator discovery/messaging still work.


## Follow-up source audit — 2026-12-25

- Rechecked the Messenger server routes. Group message reads and writes require membership; group membership changes and deletion are creator/admin restricted. Channels are intentionally treated as public broadcast channels: authenticated users can discover/read channel messages, while only channel admins can post. Confirm that this public-channel model matches the product's intended privacy policy before launch.
- Messenger room and message records are stored in a local JSON file under the server data directory. The write path uses a restrictive temporary-file mode, but this is not a substitute for a durable shared database store. Verify deployment persistence, backup/restore, multi-instance consistency, concurrent-write behavior and file permissions; do not treat this as production-ready for private messaging.
- The visitor WebSocket currently broadcasts Messenger room-update notifications (room IDs only) to every connected visitor socket. It does not broadcast message bodies, but the room-ID metadata is globally observable. Consider moving Messenger notifications to authenticated, room-scoped sockets before treating Messenger as private.
- Shorts media uploaded through the Express endpoint is written to a local directory and served publicly by Express static middleware. The URL is therefore public/unlisted rather than authenticated. Confirm that Shorts are meant to be public, and verify persistent-volume, CDN/cache, deletion and retention behavior. The inspected endpoint validates MIME allowlist and size but does not perform malware scanning or content moderation.
- Wallet source review confirms that game-reward and caller-priced paid-room RPCs are disabled. Cart checkout and creator tips perform balance changes and transaction-ledger inserts inside SECURITY DEFINER functions, but no end-to-end deposit/refund/chargeback audit or idempotency test has been completed. Do not enable deposits or refunds on the strength of this source review alone.
- Corrected the remaining malformed anonymous PostgreSQL DO-block delimiters in both `supabase_schema.sql` and `security/migrations/20261223_security_hardening.sql`. These files still require execution and validation against a staging Supabase project; no live database was changed.

**Current conclusion:** this work reduces several known risks but does not complete security sign-off. Production deployment remains blocked pending staging SQL/RLS tests, payment and wallet flow review, Messenger privacy/storage redesign or explicit acceptance, live storage-policy verification, and automated security testing.

## Live project inspection — 2026-12-25

A read-only inspection of the connected Supabase project (project ref `gwwhdxpjxtjquluemldq`) confirmed these production blockers:

- `public.profiles` still has a SELECT policy named `profiles_read` with predicate `true` and role `public`.
- Neither `public.public_profiles` nor `public.members` currently exists in the live public schema.
- The connected database migration inventory lists seven prior migrations, but the Supabase main branch reports `MIGRATIONS_FAILED`; the preview project reports healthy but is not a provisioned staging database with data.
- The Supabase security advisor currently flags leaked-password protection as disabled and five callable SECURITY DEFINER functions: `is_admin()`, `is_verified_active()`, `set_pin(text)`, `toggle_post_like(uuid,text)`, and `verify_pin(text)`. These require usage review before changing grants.
- The profile table grants returned DELETE, REFERENCES, TRIGGER and TRUNCATE for anon/authenticated, but did not return SELECT in that grant query; the public SELECT exposure is currently through the permissive RLS policy. Review all effective privileges before rollout.

No production DDL or Auth settings were changed during this inspection. The migration was deliberately not applied: it has not passed staging, the safe public views are absent in production, and applying it now could break the currently deployed client or auth flows. A paid Supabase development branch was not created. Resolve the branch migration failure and establish a no-cost staging validation path before applying the privacy migration.

## Messenger identity hardening and latest CI — 2026-12-25

- Messenger room creation now derives creator name and username from the verified Supabase Auth user object, not caller-supplied request fields.
- Messenger message creation now derives sender name, username and avatar from the verified Auth user object, preventing a caller from impersonating another display identity in message records.
- The server's `VerifiedSupabaseUser` type explicitly defines these fields; source inspection confirms the updated routes use declared properties.
- GitHub Actions run #160 passed on latest branch head `6084ae5c5874b4db35389037d2f52a547a34c105`: dependency installation, TypeScript type-check and production build.
- This does not resolve the separate Messenger local-JSON durability and global WebSocket room-ID metadata concerns described above. The PR remains draft and production deployment remains blocked.

## Additional Messenger authorization cleanup — 2026-12-25

- Removed the Messenger room-update broadcaster from the public visitor WebSocket endpoint and removed its route call sites. This prevents global disclosure of private room IDs. A source search found no client listener for the removed event, so no existing client subscription was identified as dependent on it.
- Added a group-membership check to message deletion. A user who has left a group cannot delete messages from that group merely because they originally authored them.
- These changes are on the PR branch at commit `1b1acbc0e05bc653323f7f74ea3ff4cc6d44032b`. CI for this exact commit has not yet been confirmed. The earlier CI run #160 passed on the preceding commit.
- The local JSON file persistence remains a production concern; it still needs durable shared storage, backup/recovery, concurrency and multi-instance validation. No database migration was attempted.

## Messenger filesystem permission hardening — 2026-12-25

- Messenger store writes now create/tighten the application data directory to mode `0700`, the temporary JSON file to `0600`, and the final store file to `0600`. This also corrects permissions on paths that already existed; the `mode` option alone would only apply on first creation.
- Change committed as `da0b49cd9db9a42fee55ed8b52384e4deb2cd8cb`. CI for this exact commit is pending/not yet visible.
- This protects local filesystem access on supported POSIX deployments but does not solve ephemeral disk, backup, concurrent multi-instance, or database durability concerns. Messenger is still not cleared for production private-chat use.

## CI confirmation for Messenger hardening — 2026-12-25

- GitHub Actions run #166 passed on code commit `da0b49cd9db9a42fee55ed8b52384e4deb2cd8cb`: dependency installation, TypeScript type-check and production build.
- GitHub Actions run #163 passed on `1b1acbc0e05bc653323f7f74ea3ff4cc6d44032b` with the same checks.
- The branch documentation head `3cfe1ec9cb7134cdc6399d72cc08f234647a42ff` is undergoing its own workflow run; this is documentation-only after the code commit.


## Final CI confirmation for current security branch head — 2026-12-25

- GitHub Actions run #167 (run ID `51683589405`) completed successfully on branch head `e4a548baa2d05483a5052b93db093122b8d358a7`.
- The workflow completed dependency installation, TypeScript type-check (`bun run lint`) and the Vite production build (`bun run build`).
- This confirms code compilation and bundling only; it is not a substitute for database staging, integration/security tests, or production deployment validation.
