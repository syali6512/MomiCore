# MoMi - RedNote Style Social & Gaming Platform

MoMi is a full-featured RedNote-style mobile social, video, e-commerce, and real-time Ludo gaming application with PK Rupees (PKR) wallet integration.

---

## 🚀 Complete Process: From GitHub to Supabase to Android APK & Publish

### 1. GitHub Setup & Code Push
1. Create a new repository on [GitHub](https://github.com/new) called `momi-app`.
2. Push your project to GitHub:
   ```bash
   git init
   git add .
   git commit -m "feat: complete MoMi app with Supabase and Ludo Star"
   git branch -M main
   git remote add origin https://github.com/YOUR_USERNAME/momi-app.git
   git push -u origin main
   ```

---

### 2. Supabase Backend Configuration
1. Go to [Supabase](https://supabase.com) and click **New Project**.
2. Name your project `momi-db` and set your database password and closest region.
3. In **Project Settings > API**, copy:
   - **Project URL**
   - **Project API Anon Key**
4. Add these keys to your local `.env` file (copied from `.env.example`):
   ```env
   VITE_SUPABASE_URL="https://your-project-id.supabase.co"
   VITE_SUPABASE_ANON_KEY="your-anon-key"
   ```
5. In Supabase **SQL Editor**, run the schema:
   ```sql
   create table profiles (
     id text primary key,
     username text unique,
     name text,
     avatar text,
     coins bigint default 500,
     is_admin boolean default false
   );

   create table notes (
     id text primary key,
     user_id text references profiles(id),
     title text,
     content text,
     images text[],
     likes int default 0,
     created_at timestamp with time zone default timezone('utc'::text, now())
   );

   create table deposits (
     id text primary key,
     user_id text references profiles(id),
     amount_pkr int,
     tid text,
     status text default 'pending',
     created_at timestamp with time zone default timezone('utc'::text, now())
   );
   ```

---

### 3. Generate Android APK (Capacitor)
You can build a native Android APK directly from this codebase using Capacitor in 4 steps:

1. **Install Capacitor CLI & Android runtime**:
   ```bash
   npm install @capacitor/core @capacitor/cli @capacitor/android
   ```

2. **Initialize Capacitor project**:
   ```bash
   npx cap init MoMi com.momi.app --web-dir=dist
   ```

3. **Build the production web assets and sync to Android**:
   ```bash
   npm run build
   npx cap add android
   npx cap sync
   ```

4. **Generate the APK file**:
   ```bash
   npx cap open android
   ```
   In Android Studio, click **Build > Build Bundle(s) / APK(s) > Build APK(s)**.
   Your APK will be generated at:
   `android/app/build/outputs/apk/debug/app-debug.apk`

---

### 4. Publishing
1. **Direct APK Distribution**: Upload `app-debug.apk` or signed release APK to your website, Google Drive, or send directly to users via WhatsApp/Telegram to install on any Android phone.
2. **Google Play Store**: Generate a signed Android App Bundle (`.aab`) in Android Studio via **Build > Generate Signed Bundle / APK**, then upload to the [Google Play Console](https://play.google.com/console).
3. **Web / PWA Hosting**: Deploy to [Vercel](https://vercel.com) or [Netlify](https://netlify.com) directly connected to your GitHub repository for instant auto-deployments.
