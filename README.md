# Trip Expense Manager

**Travel Together. Spend Smarter. Settle Easier.**

Trip Expense Manager is a mobile-first, offline-capable Group Travel Expense Management and Shared Wallet Platform built with **Next.js (App Router)**, **React**, **TypeScript**, **Tailwind CSS**, **Supabase**, **Dexie.js (IndexedDB)**, **Recharts**, **Motion**, **Tesseract.js OCR**, and **jsPDF**.

## Key Features

- **Shared Trip Wallet (Core Differentiator)**: Dedicated pooled wallet per trip where the wallet manager is also an ordinary participant. Tracks confirmed vs pending contributions, refunds, authorized adjustments, and shared wallet expenses in a separate ledger using exact **integer paise** math.
- **Strict Financial Accounting Separation**:
  - Shared wallet expenses deduct from the pooled wallet balance and **never** give the manager personal payment credit or create artificial personal debt.
  - Personal payments and multiple-payer bills credit actual payer(s) and update personal settlement balances.
- **All 7 Split Methods**: Equal, Unequal, Percentage (largest-remainder rounding), Share-based, Custom Amount, Individual Expense, and Multiple Payers — supporting any subset of trip members.
- **Complete Authentication (Supabase Ready)**: Google OAuth (`Continue with Google`), Email & Password Sign-In / Sign-Up, Password visibility toggle, Magic Link, Forgot Password, and OAuth callback handler (`/auth/callback`). Includes an honest configuration status banner and a Local Demo Workspace when live credentials are not yet configured.
- **Multi-Trip Management**: Independent trips (`GOA26X`, `MNL27P` in demo data) with strict data isolation, trip switcher, and 6-character invitation codes.
- **Receipt Scanner & OCR**: Upload JPG, PNG, or PDF receipts with free client-side **Tesseract.js** OCR, review/verify extracted merchant, total, tax & date, and convert directly into an expense.
- **Balances & Debt Simplification**: Greedy minimum-cash-flow repayment plan with Mark as Settled workflow, payment notes, and duplicate prevention.
- **Analytics & Exports**: Interactive Recharts (Spending by Category, Daily Expenses, Contributions vs Share, Wallet Balance Trend), CSV exports (Expenses, Contributions, Wallet Ledger, Settlements), PDF report generation, and shareable text summary.
- **Offline-First PWA**: Installable Web App Manifest, Service Worker app-shell caching, Dexie.js IndexedDB persistence, online/offline/syncing indicator, and idempotent sync queue.
- **Full Light, Dark & System Themes**: Centralized CSS design tokens with glassmorphic travel + fintech aesthetic.

## Local Development

```bash
npm install
npm test        # Run automated Vitest suite for financial engine
npm run dev     # Start dev server on http://localhost:3000
npm run build   # Build production bundle
```

## Firebase Authentication (Google Sign-In)

1. Open [Firebase Console](https://console.firebase.google.com) and create or select a project.
2. Go to **Authentication → Sign-in method → Google** and enable it.
3. Add your domains (e.g. `localhost` and your Vercel domain) under **Authentication → Settings → Authorized domains**.
4. Register a Web App under **Project Settings → General → Your apps** and add the config values to `.env.local` (and Vercel Environment Variables):
   - `NEXT_PUBLIC_FIREBASE_API_KEY`
   - `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN`
   - `NEXT_PUBLIC_FIREBASE_PROJECT_ID`
   - `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET`
   - `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID`
   - `NEXT_PUBLIC_FIREBASE_APP_ID`

The **Continue with Google** button automatically uses Firebase Authentication (`signInWithPopup` with `signInWithRedirect` fallback for popup-blocked mobile browsers).

## Supabase Setup (Optional — PostgreSQL Sync / Email Auth)

1. Create a free project on [Supabase](https://supabase.com).
2. Open **SQL Editor** and execute `supabase/migrations/001_initial_schema.sql`.
3. Copy `.env.example` to `.env.local` and fill in:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `NEXT_PUBLIC_APP_URL`
4. **Google Cloud Console (only if using Supabase OAuth instead of Firebase)**:
   - Create OAuth 2.0 Web Client credentials.
   - Add Authorized Redirect URI:
     `https://<YOUR-PROJECT-REF>.supabase.co/auth/v1/callback`
5. **Supabase Dashboard**:
   - Go to **Authentication → Providers → Google**, enable it, and paste your Google Client ID & Secret (never expose secrets in frontend env variables).
   - Go to **Authentication → URL Configuration** and add:
     - `http://localhost:3000/auth/callback`
     - `https://<YOUR-VERCEL-DOMAIN>/auth/callback`

## Vercel Deployment (Free Hobby Tier)

1. Push this repository to GitHub.
2. Import the repository into [Vercel](https://vercel.com).
3. Add the environment variables from `.env.example`.
4. Deploy. Update `NEXT_PUBLIC_APP_URL` and Supabase Redirect URLs to your production domain.

> **Note on Free-Tier Quotas**: Supabase Free tier includes 500MB PostgreSQL database, 1GB file storage, and pauses inactive projects after 7 days. Vercel Hobby tier is for non-commercial/personal use.
