# Security Summary

**Reviewed Files**: 22
**Issues Resolved**: 6

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Unprotected Owner & PII Endpoints | `server.ts` | 495 | Admin mutation routes (`PUT /api/landing/countdown`, showcase CRUD, directory CRUD) and PII endpoints (`/api/landing/waitlist`, `/api/landing/waitlist/export`, `/api/landing/submissions`) accepted unauthenticated requests without checking who called them. | High | Fixed | Added `requireOwner` middleware (`server.ts:495-513`) verifying the caller's Supabase Auth token against `/auth/v1/user` and strictly matching `syali6512@gmail.com`. Client Owner requests now attach signed bearer headers via `ownerFetch` (`src/lib/ownerAuth.ts:22-32`). |
| Client Session Role Tampering | `src/services/supabaseService.ts` | 35, 98, 291 | `isOwnerEmail` accepted generic `admin` prefixes, `mapProfile` elevated username `admin` to owner, and `getCurrentProfile` fell back to `localStorage` even when no active Supabase Auth session existed. | High | Fixed | Restricted owner matching strictly to `syali6512@gmail.com`, cleared stale `localStorage` profiles whenever `isSupabaseConfigured` is enabled without a valid session (`src/services/supabaseService.ts:311-315`), and updated `src/App.tsx:49-50` to sync `null` profiles cleanly. |
| Unsafe External URL & Media Injection | `server.ts`, `src/utils/safeUrl.ts` | 643, 18 | Video submission links and showcase media/avatar URLs accepted unvalidated strings, allowing `javascript:`, SVG data URLs, or internal private network addresses. | High | Fixed | Added `sanitizeSafeHttpUrl` and `sanitizeSafeMediaUrl` (`server.ts:643-675`) plus `sanitizeHttpUrl` and `sanitizeMediaSrc` (`src/utils/safeUrl.ts:3-41`) to permit only public `http(s):` URLs, local `/assets/` / `/media/` paths without `..`, and raster image base64 URLs. |
| Spreadsheet Formula Injection in Exports | `server.ts`, `src/components/OwnerDashboardView.tsx` | 953, 520 | CSV exports wrote user-submitted creator names and links directly into cells, allowing values starting with `=`, `+`, `-`, or `@` to be interpreted as formulas when opened in spreadsheet software. | Medium | Fixed | Added `csvCell` (`server.ts:953-962`) and `sanitizeCsvCell` (`src/utils/safeUrl.ts:43-52`) to prefix risky leading characters (`=`, `+`, `-`, `@`, tab, carriage return) with `'` before CSV quoting. |
| Visitor Email Stored in Browser Storage | `src/components/LandingPageView.tsx` | 250 | Waitlist form submissions cached visitor email addresses in browser `localStorage` (`momicore_waitlist_backup`) on shared devices. | Medium | Fixed | Removed client-side `localStorage` email persistence (`src/components/LandingPageView.tsx:247-255`) so visitor emails are stored only on the protected backend and PII-restricted Supabase table. |
| Missing Database Table Policies & Public Rate Limits | `supabase_schema.sql`, `server.ts` | 1581, 423 | Waitlist and video submission tables lacked explicit row-level security policies in the SQL schema, public write routes lacked per-IP rate limiting, and `.data` JSON stores lacked strict file permissions. | Medium | Fixed | Added RLS policies allowing anonymous `INSERT` only and restricting `SELECT`/`UPDATE`/`DELETE` on `waitlist_emails` and `video_submissions` to `public.is_admin()` (`supabase_schema.sql:1581-1657`), added sliding-window IP rate limiters (`server.ts:423-447`), security response headers (`server.ts:311-317`), and `0o600` file modes (`server.ts:136, 1058`). |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Server & Browser Security Headers | `server.ts` | Sets `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, and disables `X-Powered-By` while preserving iframe preview compatibility. |
| Public API Data Minimization | `server.ts` | Public endpoints (`/api/landing/joined-creators`, `/api/landing/creator-monetization-table`, `/api/landing/showcase-users`, `/api/landing/showcase`) return display metadata only and never expose visitor emails or private submission links. |
| Owner User & Post Bidirectional Management | `server.ts`, `src/components/OwnerDashboardView.tsx` | Full CRUD for Showcase Users, Showcase Posts (including post editing/reassignment and cascade user deletion), Waitlist Users, Video Submissions (including promotion to Showcase User), and the Verify & Monetized Directory, all gated behind `requireOwner`. |
| Dependency Check (`bun audit`) | `package.json` | Ran `bun audit`; zero advisories in runtime server or browser packages. Four moderate build-time advisories exist solely inside `vite-plugin-pwa > workbox-build > glob/minimatch` (`vite-plugin-pwa` is already on the latest `2.0.0` release and does not run in production traffic). |

---

## PoC Verification

### 1. Unauthenticated Access to Owner PII & Admin Mutations

#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Server-Side Owner Authentication |
| Impact | High |
| Affected File | `server.ts:495-513` |
| Test Scenario | Unauthenticated `GET /api/landing/waitlist`, `GET /api/landing/submissions`, and `POST /api/landing/showcase-users` sent without a Bearer token or with a non-owner token. |

#### How It Was Fixed
Added `verifyOwnerToken` (`server.ts:461-493`) and `requireOwner` (`server.ts:495-513`), which validate the Bearer token directly with Supabase Auth (`/auth/v1/user`) and verify that the email exactly matches `syali6512@gmail.com`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Unauthenticated `GET /api/landing/waitlist` arrives at `server.ts:1253` | Invokes `requireOwner` middleware before route logic |
| 2 | `requireOwner` checks `req.headers.authorization` at `server.ts:496-502` | Missing token triggers immediate `401` response |
| 3 | Non-owner token checked via `verifyOwnerToken` at `server.ts:503-511` | `verifiedEmail !== OWNER_EMAIL` triggers `403` response |
| 4 | Final result | **Handled Safely** — PII and admin writes are unreachable without a verified owner session |

#### Conclusion
**Fix Verified** - Neither anonymous visitors nor signed-in non-owner users can read private emails/links or mutate creator/landing records.

---

### 2. Local Storage Role Escalation

#### Summary
| Field | Value |
|---|---|
| Issue Type | Unverified Client Cache Authorization |
| Impact | High |
| Affected File | `src/services/supabaseService.ts:35-39, 98-102, 291-321` |
| Test Scenario | Modifying `localStorage` (`momicore_current_user`) to set `isAdmin: true`, `isOwner: true`, or `username: "admin"` without an active Supabase Auth session. |

#### How It Was Fixed
Tightened `isOwnerEmail` and `mapProfile` to match only `syali6512@gmail.com`, updated `getCurrentProfile()` to purge `localStorage` and return `null` when Supabase Auth has no valid session, and enforced `requireOwner` on all backend APIs.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `App.tsx` runs `handleRefreshProfile()` on load (`src/App.tsx:46-54`) | Calls `supabaseService.getCurrentProfile()` |
| 2 | `supabase.auth.getUser()` / `getSession()` returns no active user (`src/services/supabaseService.ts:294-308`) | `authUser` remains `null` |
| 3 | Guard at `src/services/supabaseService.ts:311-315` runs `this.clearLocallyStoredUser()` | Cleans tampered `localStorage` and returns `null` |
| 4 | Any direct `fetch()` to protected backend routes runs `requireOwner` (`server.ts:495-513`) | Server rejects requests lacking a valid `syali6512@gmail.com` JWT |

#### Conclusion
**Fix Verified** - Client storage tampering is cleared automatically on auth refresh and cannot access any protected backend endpoint.

---

### 3. Unsafe Link & Media Scheme Injection

#### Summary
| Field | Value |
|---|---|
| Issue Type | Unvalidated URL & Data URI Schemes |
| Impact | High |
| Affected File | `server.ts:643-675`, `src/utils/safeUrl.ts:3-41` |
| Test Scenario | Submitting `videoLink: "javascript:alert(1)"`, `videoLink: "http://127.0.0.1:8080/internal"`, or `imageUrl: "data:image/svg+xml,<svg onload=alert(1)>"`. |

#### How It Was Fixed
Added strict allowlist validation in `sanitizeSafeHttpUrl` / `sanitizeSafeMediaUrl` (`server.ts:643-675`) and `sanitizeHttpUrl` / `sanitizeMediaSrc` (`src/utils/safeUrl.ts:3-41`) blocking non-HTTP schemes, local/private network addresses, directory traversal, and non-raster `data:` URIs.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Payload enters `POST /api/landing/submissions` (`server.ts:1191-1208`) | Passes `req.body.videoLink` to `sanitizeSafeHttpUrl` |
| 2 | `new URL(...)` checks protocol (`http:` / `https:`) and `isPrivateOrLocalHostname` (`server.ts:621-656`) | Rejects `javascript:` and `127.0.0.1`, returning `undefined` -> `400` response |
| 3 | Showcase image renders in `LandingPageView.tsx` (`src/components/LandingPageView.tsx:1072`) | `sanitizeMediaSrc` rejects SVG `data:` URIs and swaps in a safe fallback image |

#### Conclusion
**Fix Verified** - Script-bearing URLs, SVG payloads, and local/private hostnames are rejected at both API ingress and browser rendering.

---

### 4. CSV Formula Injection on Waitlist & Submission Exports

#### Summary
| Field | Value |
|---|---|
| Issue Type | Spreadsheet Formula Injection |
| Impact | Medium |
| Affected File | `server.ts:953-962`, `src/utils/safeUrl.ts:43-52` |
| Test Scenario | Submitting a creator name set to `=CMD('calc')` and exporting the Waitlist or Submissions CSV. |

#### How It Was Fixed
Implemented `csvCell` on the server and `sanitizeCsvCell` in `OwnerDashboardView.tsx` so any value beginning with `=`, `+`, `-`, `@`, `\t`, or `\r` is prefixed with a single quote (`'`) before CSV escaping.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Owner triggers `/api/landing/waitlist/export` (`server.ts:1262-1270`) or client CSV download (`OwnerDashboardView.tsx:498-544`) | Each field passes through `csvCell` / `sanitizeCsvCell` |
| 2 | Regex `/^[=+\-@\t\r]/` matches `=CMD('calc')` (`src/utils/safeUrl.ts:45-47`) | Rewrites value to `'=CMD('calc')` |
| 3 | Final CSV cell written | **Handled Safely** — treated as literal plain text when opened in spreadsheet tools |

#### Conclusion
**Fix Verified** - Formula-prefixed inputs are neutralized before leaving either the server export endpoint or browser CSV generator.
