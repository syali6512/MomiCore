# MomiCore WhatsApp signup setup

This branch adds a WhatsApp OTP panel to the existing sign-in/sign-up screen and connects it to the server's Meta Cloud API flow.

## Required server secrets

Configure these in Google AI Studio → Secrets. Never put them in browser variables or share their values in chat.

- `WHATSAPP_ACCESS_TOKEN`: Meta Cloud API access token.
- `WHATSAPP_PHONE_NUMBER_ID`: Meta sender phone-number ID.
- `WHATSAPP_OTP_TEMPLATE_NAME`: approved Meta Authentication template name (default: `momicore_login_otp`).
- `WHATSAPP_OTP_TEMPLATE_LANGUAGE`: approved template language code (default: `en_US`).
- `SUPABASE_SERVICE_ROLE_KEY`: Supabase service-role key for server-only account provisioning and OTP storage.

The Meta sender must have an approved Authentication template configured for a one-time password (OTP) button. The server sends the code using that template; it does not send a free-form text message.

## Supabase database setup

Run the file `supabase_whatsapp_auth.sql` once in the SQL Editor of the MomiCore Supabase project. It creates a private OTP table. The table has no access for anonymous or authenticated clients; the server accesses it with the service-role key.

## Important before production

- The current Meta test sender can message only eligible test recipients configured in Meta.
- A production WhatsApp Business sender and approved authentication template are needed before public launch.
- The app's existing server runtime and Supabase schema must be deployed/applied before testing.
- OTPs expire after 10 minutes and are stored as HMAC hashes, not plain text.
- This implementation has not yet been runtime-tested. Do not merge this branch into `main` until build and end-to-end checks pass.
