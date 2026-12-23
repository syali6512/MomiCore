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
2. Create a server-side integration registry with per-user ownership and encrypted token storage.
3. Implement Instagram Business Login first for @razishah572, then Facebook Page Login separately. Validate OAuth state, exchange codes server-side, encrypt tokens at rest, and support disconnect/revocation.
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
- INTEGRATION_TOKEN_ENCRYPTION_KEY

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
