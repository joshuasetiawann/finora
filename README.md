<div align="center">

# 💰 Finora

**See where your money goes, across accounts and currencies.**

![React 19](https://img.shields.io/badge/React-19-149ECA?style=flat&logo=react&logoColor=white)
![TypeScript 6](https://img.shields.io/badge/TypeScript-6-3178C6?style=flat&logo=typescript&logoColor=white)
![Capacitor 8](https://img.shields.io/badge/Capacitor-8-119EFF?style=flat&logo=capacitor&logoColor=white)
![Supabase Backend](https://img.shields.io/badge/Supabase-Backend-208B5C?style=flat&logo=supabase&logoColor=white)

</div>

---

Finora is a personal finance app for the web and Android. Record income, expenses, and transfers; organize accounts and categories; set spending budgets; and review cash flow from one dashboard. The interface is in Indonesian.

![Finora dashboard with sample accounts, cash flow, and budgets](docs/screenshots/overview.png)

*Local web demo captured from this repository on December 6, 2026. All balances and transactions shown are sample data.*

## What you can do

- Track cash, bank, e-wallet, and savings accounts.
- Record transactions and transfers with categories, dates, and notes.
- Review income, expenses, net cash flow, and category breakdowns.
- Set category budgets and see remaining amounts and overspending warnings.
- Work with multiple currencies using configured exchange rates.
- Export reports and back up or restore workspace data.
- Use a responsive web interface or build the Capacitor Android app.

## Try the web app locally

Requires **Node.js 24+** and npm.

```bash
git clone https://github.com/joshuasetiawann/finora.git
cd finora
npm ci
npm run dev
```

Open **http://localhost:4173**. Without cloud configuration, the web app provides a local demo backed by SQLite in the ignored `data/` directory.

## Local and cloud modes

| Mode | Storage | Setup |
| --- | --- | --- |
| Local web demo | SQLite on the development machine | Run the commands above |
| Supabase workspace | Your configured Supabase project | Configure Auth and the workspace table separately |
| Android | Bundled interface with Supabase access | Configure cloud values before building |

Copy [.env.example](.env.example) to `.env.local` for cloud configuration. Use your Supabase URL and **publishable key**. The personal sign-in screen expects an existing Finora Auth account and a `finora_workspaces` table.

**This repository does not include the database contents, database schema or migrations, credentials, or a prebuilt APK.** Cloud setup is therefore not a one-command fresh installation. A Supabase service-role or secret key must never be included in the app.

Exchange-rate conversion uses the rates configured in the workspace; do not assume live market rates.

## Build for Android

In addition to Node.js, install **Java 21** and **Android SDK platform 36**. The APK helper uses PowerShell:

```powershell
Copy-Item .env.example .env.local
# Set your Supabase URL and publishable key in .env.local.
npm run android:apk
```

Output: `artifacts/Finora-debug.apk`. This is a debug-signed build for testing; store distribution needs release signing.

## Development commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the local web app and API |
| `npm run build` | Type-check and build the web interface |
| `npm start` | Serve the production build with the local server |
| `npm test` | Run the Node test suite |
| `npm run lint` | Run Oxlint |
| `npm run android:sync` | Build and synchronize the Android project |

## Inside the project

| Path | Responsibility |
| --- | --- |
| `src/` | React screens, forms, cloud access, and native integration |
| `shared/` | Finance calculations and workspace operations |
| `server.mjs` | Local HTTP API and SQLite-backed demo |
| `tests/` | Automated checks |
| `android/` | Capacitor Android project |
| `scripts/` | Build helpers |

Built with React, TypeScript, Vite, Capacitor, Supabase, and Node.js.
