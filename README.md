# Dormitory Evaluation System

A modern web application designed to streamline dormitory resident evaluations, scoring, bias auditing, and result reporting.

---

## ✨ Key Features

- **Role-Based Admin Protection**: Supabase SSR authentication (`@supabase/ssr`) with Next.js 16 `proxy.ts`, fail-closed admin RBAC (`app_metadata.role === "admin"` or `ADMIN_EMAILS`), and restricted public signup.
- **Dormer Management**:
  - Add, edit, search, filter by room/status, and bulk-manage residents (**Move Room**, **Mark Evicted**, **Restore Active**).
  - **Soft Archiving**: Mark evicted/former dormers as `evicted` so they no longer appear in 2nd-semester evaluations while preserving 1st-semester historical records.
  - **CSV Import**: Upload spreadsheets with automatic header mapping, extra-column ignoring, duplicate detection, and smart splitting of single `Full Name` columns (`Last, First` and `First Last`).
- **Evaluation Session Management**:
  - Configure objective and subjective criteria with weights & max scores.
  - **Pre-Launch Readiness Check**: Blocks activating a session until criteria weights total `100%` and at least 1 evaluator is assigned.
  - **Evaluator Bias & Anomaly Audit**: Flags uniform/low-variance voting, roommate bias, and extreme outlier votes relative to peer medians.
  - **Smarter Invitations**: Sends unique `/evaluator/[evaluatorId]` links to pending/selected evaluators (skipping completed evaluators).
- **Fair Scoring & Results**:
  - **Trimmed Mean ("Olympic Scoring")**: Automatically drops extreme high/low peer votes ($n \ge 3$) to resist "glaze" and "hate" outlier bias.
  - **Automatic Non-Destructive Recalculation**: Results sync automatically whenever objective or subjective scores are saved or a session is closed.
  - **Per-Semester & Full School Year (Combined) Views**: 1st-semester eviction cutoffs, non-evicting 2nd-semester reports, and combined end-of-year rankings with tie-aware competition ranking (`1, 1, 3...`) and cutoff tie warnings.
  - **Qualitative Remarks & Pre-Exit Review**: Evaluators can leave optional anonymous remarks and review all scores before locking their submission.
  - **Customizable Emails & Export**: Edit email subjects, add admin notes, moderate/toggle anonymous peer remarks, track delivery status (skip already-emailed on retry), and export results to **CSV** or **Print / PDF**.
- **Light & Dark Mode**: Powered by `next-themes` and Tailwind CSS v4.

---

## 🛠 Tech Stack

- **Framework**: [Next.js 16](https://nextjs.org/) (App Router, Turbopack, `src/proxy.ts`)
- **Language**: [TypeScript](https://www.typescriptlang.org/)
- **Styling**: [Tailwind CSS v4](https://tailwindcss.com/) (`@theme` in `src/app/globals.css`)
- **UI Components**: [Radix UI](https://www.radix-ui.com/) / [Shadcn UI](https://ui.shadcn.com/) & [Lucide React](https://lucide.dev/)
- **Backend & Auth**: [Supabase](https://supabase.com/) (`@supabase/ssr`, `@supabase/supabase-js`)
- **Email Delivery**: [Nodemailer](https://nodemailer.com/) (SMTP)
- **Notifications**: [Sonner](https://sonner.emilkowal.ski/)

---

## 🚀 Getting Started

### 1. Clone & Install
```bash
git clone https://github.com/Kikypochiki/Dormitory-Evaluation-System.git
cd Dormitory-Evaluation-System
npm install
```

### 2. Environment Setup
Create a `.env.local` file in the project root:

```env
# Supabase (Client & Server)
NEXT_PUBLIC_SUPABASE_URL=your_supabase_project_url
NEXT_PUBLIC_SUPABASE_ANON_KEY=your_supabase_publishable_or_anon_key

# Administrator Access Control (comma-separated admin emails)
# Alternatively, set app_metadata.role = "admin" on users in Supabase Auth.
ADMIN_EMAILS=admin@example.com

# Optional: set to "true" only when you want to allow public /signup
NEXT_PUBLIC_ALLOW_SIGNUP=false

# SMTP Email Configuration (e.g., Gmail with App Password)
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=your-email@gmail.com
SMTP_PASS="your-app-password"
```

### 3. Supabase Schema Additions (SQL Editor)
Run once in your Supabase SQL Editor to enable dormer archiving, session/annual eviction cutoffs, and persistent qualitative remarks:

```sql
ALTER TABLE public.dormers DROP COLUMN IF EXISTS course_year;
ALTER TABLE public.dormers ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'active';

ALTER TABLE public.evaluation_period ADD COLUMN IF NOT EXISTS evicted_count integer NOT NULL DEFAULT 0;
ALTER TABLE public.school_year ADD COLUMN IF NOT EXISTS evicted_count integer NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS public.evaluator_feedback (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  evaluation_period_id uuid NOT NULL REFERENCES public.evaluation_period(id) ON DELETE CASCADE,
  period_evaluator_id uuid NOT NULL REFERENCES public.period_evaluators(id) ON DELETE CASCADE,
  target_dormer_id uuid NOT NULL REFERENCES public.dormers(id) ON DELETE CASCADE,
  comment text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (evaluation_period_id, period_evaluator_id, target_dormer_id)
);
```

### 4. Run Locally
```bash
npm run dev
```
Open [http://localhost:3000](http://localhost:3000) in your browser.

---

## 📂 Project Structure

```text
├── public/                     # Static assets (logo.png, etc.)
├── src/
│   ├── app/
│   │   ├── (auth)/             # login, signup
│   │   ├── (protected)/        # Admin portal (dashboard, dormers, evaluation, results)
│   │   ├── api/send-email/     # Authenticated admin-only SMTP email endpoint
│   │   ├── evaluator/          # External evaluator interface (/evaluator/[evaluatorId])
│   │   ├── globals.css         # Tailwind CSS v4 theme & design tokens
│   │   ├── icon.png            # App favicon
│   │   ├── layout.tsx          # Root layout (ThemeProvider, Toaster)
│   │   └── page.tsx            # Landing page
│   ├── components/             # Shared & Shadcn UI components
│   ├── hooks/                  # Custom hooks (useUser, useIsMobile)
│   ├── lib/                    # Auth, Supabase clients, scoring, ranking, CSV, audit, email
│   ├── types/                  # TypeScript definitions
│   └── proxy.ts                # Next.js 16 request proxy (RBAC & evaluator route guards)
├── eslint.config.mjs           # ESLint 9 flat config (eslint-config-next v16)
├── next.config.ts
└── package.json
```
