# MomiCore Creator Referral System

## Scope
A free-first referral MVP for creators and Audience members. Each account can have one permanent invitation code and link. Attribution is captured at account creation and cannot be overwritten by a later URL visit.

## User flow
1. Signed-in user opens the Referral Dashboard.
2. The app creates or retrieves that user's code and displays a shareable link.
3. Visitor opens the link; the referral code is held through signup and included in Supabase Auth user metadata.
4. A database trigger records attribution when the auth account is created.
5. The referral becomes **Verified** only when the invited account confirms its email.
6. A future activation rule can mark a verified referral **Active** after meaningful use.

## Dashboard metrics
- Invitations: count of referred registrations.
- Verified: count of referred accounts with confirmed email.
- Active: count meeting a later agreed activity threshold.
- Referral list: invited account display details should be minimized; never expose email addresses to the referrer.

## Abuse controls
- One referral attribution per new account.
- Self-referrals rejected.
- Unique codes are case-insensitive.
- Attribution is written by a database trigger, not trusted from client-side inserts.
- No cash or coin rewards in the first release. Begin with recognition/badges after review.
- Do not count link clicks as successful referrals.

## Database
See `supabase/migrations/20261229010000_creator_referrals.sql`.
The migration creates RLS-protected `referral_codes` and `referrals` tables and auth-user triggers. The application still needs to:
- create a random code for the signed-in user (retry on unique collision),
- preserve a referral code from the landing URL through email/password and Google signup,
- add the Referral Dashboard route and share/copy actions,
- test verified signup and duplicate/self-referral behavior.

## Deployment safety
This is a feature branch only. Do not apply the migration to the live Supabase project or merge into `main` until the app integration, security review, and tests are complete.
