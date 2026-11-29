# NAYORA — Intelligent Opportunity Discovery and Access Platform

> **Every Potential Deserves an Opportunity.**  
> Built for **PS06 — PathBridge: Opportunity Access for Every Student**.

NAYORA helps students discover scholarships, internships, fellowships, competitions, mentorship programs, and skill-development cohorts with transparent deterministic eligibility checking, plain-language guidance, and persistent application checklists.

## Tech Stack

- **Framework:** Next.js 15 (App Router) + React 19 + TypeScript
- **Styling:** Tailwind CSS v4 + bundled `@fontsource/plus-jakarta-sans`, `@fontsource/inter`, `@fontsource/jetbrains-mono`
- **Icons:** `lucide-react`
- **Database:** Built-in Node.js SQLite (`node:sqlite`, `DatabaseSync`) with automatic schema initialization and seeded demonstration records (`./data/nayora.db`)
- **Authentication & Isolation:** `crypto.scryptSync` password hashing, HMAC-SHA256 signed HTTP-only session cookies, and strict per-user SQL ownership scoping
- **AI Opportunity Copilot:** Server-side integration for Gemini (`GEMINI_API_KEY`) or OpenAI (`OPENAI_API_KEY`) with a clearly labeled **Simulated Demo Mode** fallback when credentials are not configured

## Pages & Capabilities

1. **Landing Page** (`/`) — Brand showcase, live interactive Eligibility Engine preview, workflow breakdown, category directory, and trust principles
2. **Student Onboarding** (`/onboarding`) — Guided 3-step validated profile builder with scale-aware GPA normalization (`4.0`, `10.0`, `100%`)
3. **Student Dashboard** (`/dashboard`) — Personalized match metrics, missing profile alerts, top pathways, and checklist progress
4. **Opportunity Discovery** (`/opportunities`) — Full search, category, deadline, remote/hybrid/on-site format, region, eligibility, and sort filtering
5. **Opportunity Details** (`/opportunities/[slug]`) — Full description, benefits, deterministic rule breakdown, plain-language terminology glossary, required documents, and transparent demo source metadata
6. **Eligibility Checker** (`/eligibility`) — Interactive what-if simulator showing `Eligible`, `Not Eligible`, and `Needs More Info` rule-by-rule
7. **Saved Opportunities** (`/saved`) — Persistent bookmarks with personal notes and one-click conversion to tracked applications
8. **Application Tracker** (`/applications`) — Status workflow (`Preparing` → `Submitted` → `Outcome`), auto-generated & custom document checklists, target dates, and notes
9. **AI Opportunity Copilot** (`/copilot`) — Guided requirement explanations, prep timelines, statement drafts, and terminology decoding
10. **Student Profile & Account** (`/profile`) — Sign in, register, upgrade local guest sessions, switch to the Demo Student (`aarav.sharma@nayora.demo`), and edit profile criteria

## Local Setup

1. Copy `.env.example` to `.env.local` (optional — works out of the box in Demo Mode with SQLite):
   ```bash
   cp .env.example .env.local
   ```
2. Install dependencies and run the app:
   ```bash
   npm install
   npm run dev
   ```
3. Verify checks and production build:
   ```bash
   npm run typecheck
   npm test
   npm run build
   ```
