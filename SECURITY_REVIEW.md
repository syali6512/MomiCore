# MomiCore security review — 2026-12-23

## Status

**Not approved for public launch.** This branch contains an initial containment migration, not a complete security remediation or security certification.

## Changes in this branch

- Removed automatic administrator promotion for the first account created.
- Removed all automatic administrator promotion during signup. The existing owner account must be verified by UUID and granted admin manually through a controlled Supabase dashboard operation; existing admin flags are not bulk-changed by this migration.
- Restricted note creation to rows whose user_id matches auth.uid().
- Restricted new shorts uploads to a storage folder named with the authenticated user's UUID, and changed the resumable uploader to generate that path.
- Disabled the client-callable award_game_reward RPC until scores and rewards are validated by trusted server-side logic.

## Launch blockers still requiring remediation

1. **Profile privacy:** public SELECT on profiles and the members view expose fields that should not be public (including email, wallet balance, moderation and administrative state). Replace this with a least-privilege public profile projection and update every client query before tightening access.
2. **Passkey authentication:** assertion verification is performed in browser code after a public RPC returns the profile and stored public key. Move challenge generation, origin/RP validation, signature verification, counter checks and session issuance to a trusted server/Edge Function. Do not treat a browser-local profile as proof of identity.
3. **PIN login abuse controls:** current per-account lockout is not sufficient against distributed guessing or account-lockout abuse. Add server-side IP/device rate limits, generic responses, monitoring and recovery controls.
4. **Wallet and commerce:** game rewards are disabled here, but audit every other wallet mutation, checkout, deposit, refund and marketplace purchase path. All balance changes must be atomic, server-authorized, idempotent and recorded in an immutable ledger. Never trust client-supplied prices, amounts, scores or recipient identifiers.
5. **Messenger authorization:** review invite/member-ID handling, public channel visibility, membership changes, message access and room deletion against the intended privacy model.
6. **Media and uploads:** verify every upload path and bucket, file type/size validation, malware/content moderation, ownership on update/delete, and public/private access expectations. Existing shorts objects outside per-user folders may need a controlled migration.
7. **Secrets and deployment:** scan the complete Git history and deployment variables; rotate any credential ever committed. Confirm production CORS, HTTPS, security headers, logging, backups and database network/access settings.
8. **Dependencies and build:** run lockfile-aware dependency auditing, typecheck, lint, unit/integration tests and a staging DAST/penetration test. This review did not execute the project or connect to the live Supabase project.

## Deployment warning

Do not apply the migration directly to production without first testing it against a staging database. Before deployment, verify the platform owner's auth.users UUID and preserve/restore the correct admin flag through a controlled dashboard-only operation. The storage path policy will reject uploads whose object names do not begin with the authenticated user's UUID. Existing objects are not automatically moved.

## Acceptance criteria before marketing

- No anonymous or ordinary authenticated caller can grant coins, promote admins, alter another user's data, or read private profile fields.
- All wallet/marketplace transactions are server-validated and ledger-consistent.
- Authentication is verified server-side; no client-only identity trust.
- Storage ownership and access rules pass positive and negative tests.
- Automated dependency/security scans and application tests pass.
- Staging deployment passes authenticated and unauthenticated penetration tests.
- Production configuration, backups, monitoring and incident response are reviewed.
