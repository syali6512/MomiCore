# MomiCore AI — account integration plan

This document tracks the first-party, permission-based account integrations for the MomiCore AI assistant.

## Non-negotiable security rules

- Never ask a user for a Facebook, Instagram, TikTok, YouTube, or CollabsCafe password.
- Use each provider's official OAuth flow and the narrowest scopes needed.
- Keep client secrets, access tokens, and refresh tokens on the server only. Never expose them through Vite environment variables or browser storage.
- Validate OAuth state, use PKCE where supported, verify callback ownership, and support disconnect/revocation.
- Encrypt provider tokens at rest. Do not persist tokens until encryption and key rotation are implemented.
- Require explicit confirmation for externally visible actions such as publishing, replying, messaging, deleting, or changing profile details.
- Log action type, account, timestamp, and outcome without logging access tokens or private message bodies.

## Provider readiness

| Provider | Official route | First useful capability | Important constraints |
| --- | --- | --- | --- |
| Facebook + Instagram | Meta Instagram Login for Instagram Professional accounts; Facebook Login for Facebook Pages | Start with authorized Instagram Business profile/media metadata; add publishing, comments, and messaging only after separate approval | The founder confirmed @razishah572 is an Instagram Business account. Instagram Login does not require a linked Facebook Page. The Instagram Login API uses graph.instagram.com and scopes such as instagram_business_basic; publishing, comments, and messaging require their corresponding permissions and app review/approval. |
| TikTok | TikTok Login Kit + approved APIs | Authorized profile and video display; later content publishing where approved | App registration, redirect URI, approved products and scopes are required. Some scopes require pre-approval. |
| YouTube | Google Cloud OAuth 2.0 + YouTube Data API v3 | Read channel details and video metadata; later upload/manage videos | Enable API, create OAuth web client, configure consent screen, and request least-privilege scopes. Quota and verification requirements apply. |
| CollabsCafe | No verified public API contract recorded | Assistant-assisted workflow: profile review, creator research, outreach drafts, and tracking | Do not automate private dashboard actions until CollabsCafe confirms an API or authorized automation method. |

## User-supplied profile references

These links are displayed in the assistant's Accounts panel as shortcuts only. They do not grant MomiCore access.

- Facebook: https://www.facebook.com/share/1J2vET8tDT/
- Instagram: https://www.instagram.com/razishah572
- TikTok: https://www.tiktok.com/@momicoreofficial
- CollabsCafe: https://collabscafe.com/dashboard
- YouTube: channel URL not supplied yet.

## Implementation sequence

1. Finish and verify the assistant chat route and CI build.
2. Create the server-side integration registry with per-user ownership and encrypted token storage. (Implemented in `supabase/migrations/20261224000100_integration_connections.sql`.)
3. Implement Instagram Business Login first for @razishah572, then Facebook Page Login separately. The first Instagram OAuth endpoints, state validation, server-side code exchange, AES-256-GCM token encryption, connection status, and disconnect route are implemented; configure deployment secrets and apply the migration before testing.
4. Implement YouTube OAuth and read-only channel/video insights.
5. Implement TikTok Login Kit and only the approved scopes/products available to the MomiCore app.
6. Add approved publishing and moderation actions one at a time, each behind a user confirmation.
7. Keep CollabsCafe assistant-led until its API/automation terms and access method are verified.

## Required deployment secrets (names only; values must be configured privately)

- GEMINI_API_KEY
- META_IG_APP_ID
- META_IG_APP_SECRET
- META_IG_REDIRECT_URI (absolute HTTPS URL ending in /api/integrations/instagram/callback)
- META_APP_ID (for the separate Facebook integration)
- META_APP_SECRET
- META_REDIRECT_URI
- GOOGLE_CLIENT_ID
- GOOGLE_CLIENT_SECRET
- GOOGLE_REDIRECT_URI
- TIKTOK_CLIENT_KEY
- TIKTOK_CLIENT_SECRET
- TIKTOK_REDIRECT_URI
- SUPABASE_SERVICE_ROLE_KEY (server only; never expose as a VITE_ variable)
- SUPABASE_URL (or the existing VITE_SUPABASE_URL)
- INTEGRATION_TOKEN_ENCRYPTION_KEY (base64-encoded 32-byte key; generate with `openssl rand -base64 32`)

Do not commit secret values to GitHub. Provider credentials must be stored in the server deployment's secret manager.

## Confirmed Instagram setup

- Account: @razishah572
- Account type: Business (confirmed by the founder on 2026-12-24)
- Integration route: Meta's Instagram API with Instagram Login
- No Facebook Page is required for this Instagram Login route.
- Start with the least-privilege profile scope: instagram_business_basic.
- Add instagram_business_content_publishing, instagram_business_manage_comments, or instagram_business_manage_messages only when the matching feature is built and Meta grants the required access.
- The Meta app must be configured with the exact redirect URI used by the deployed MomiCore server. Do not guess a production domain or register a localhost callback for production.
- The OAuth callback must never return access tokens to the browser or write them to logs.

Official Meta reference: https://developers.facebook.com/docs/instagram/platform/instagram-api/changelog/


## Instagram OAuth implementation status

Implemented server routes:
- `POST /api/integrations/instagram/connect` — authenticated; returns the Meta authorization URL with a one-time state value.
- `GET /api/integrations/instagram/callback` — validates state, exchanges the authorization code server-side, obtains a long-lived token, verifies the profile, encrypts the token using AES-256-GCM, and stores it.
- `GET /api/integrations/instagram/status` — returns only non-secret account metadata.
- `DELETE /api/integrations/instagram` — disconnects and deletes the stored credential.

Before enabling the connection:
1. Apply the SQL migration above to the existing Supabase project.
2. Add `META_IG_APP_ID`, `META_IG_APP_SECRET`, and the exact registered HTTPS `META_IG_REDIRECT_URI` to the server secret manager.
3. Add `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and a base64-encoded 32-byte `INTEGRATION_TOKEN_ENCRYPTION_KEY` to the server secret manager.
4. In the Meta app dashboard, configure Instagram API with Instagram Login and register the exact redirect URI.
5. Deploy the branch's server code, then use Accounts → Connect Instagram.

The OAuth state is short-lived and single-use in the running server process. Deploy this flow on a single persistent server instance (or move state storage to a shared one-time store before scaling horizontally/serverlessly). Token refresh scheduling and platform webhook subscriptions are not included yet; the stored expiry is exposed to the status endpoint. Do not treat a successful connection as permission to publish or message.
