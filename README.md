# Finora

Source code for the Finora personal finance app on Android and the web.

## Database and account

This repository contains **no database contents, Supabase schema or migration, credentials, or APK**. The Android app connects to a Supabase project configured locally at build time. Copy `.env.example` to `.env.local`, then enter your Supabase project URL and **publishable** key. `.env.local` is ignored by Git. Never place a service-role or secret key in the app.

The app's personal sign-in screen uses the existing Finora Auth account. Set up that account and its `finora_workspaces` table in your own Supabase project before using the cloud build. The table setup and live data are intentionally outside this repository.

## Build the Android app

Requirements: Node.js 24+, Java 21, and Android SDK platform 36.

```powershell
npm ci
Copy-Item .env.example .env.local
# Edit .env.local with your Supabase URL and publishable key.
npm run android:apk
```

The APK is generated at `artifacts/Finora-debug.apk` and is ignored by Git. It uses a debug signing key for direct installation. A store release requires a separate release signing key.

## Develop and verify

```powershell
npm ci
npm run dev
npm test
npm run lint
npm run build
```

Open `http://localhost:4173`. The development server creates a local SQLite file under the ignored `data/` folder for its demo mode. This file is never part of the repository. The Android app bundles its interface and does not need the development server.
