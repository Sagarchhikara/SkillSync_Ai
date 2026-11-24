# SkillSync AI — Complete Project Context

> **Purpose of this file.** This is a single, self-contained briefing on the SkillSync AI project. It is written so that
> (a) an LLM can read it and generate college project deliverables (synopsis, SRS, design document, final report, PPT content,
> viva Q&A, test report, etc.) without needing the source code, and
> (b) a new teammate can understand the whole system in one sitting.
>
> **Accuracy note.** This file was written from the actual code (as of the last commit, Aug 2026), *not* from the old README.
> The old `README.md` and `summary.md` are partly outdated (they mention MongoDB, Firebase and email/password signup, which are no longer used).
> Where the older docs and the code disagree, **this file follows the code**. Section 21 lists these discrepancies.

---

## 1. Project at a glance

| Item | Value |
|---|---|
| **Name** | SkillSync AI |
| **Tagline** | AI-powered resume screening and smart job recommendation platform |
| **One-line description** | A web app where a candidate uploads a PDF/DOCX resume, the system extracts skills, and ranks job postings by how well the candidate's skills *semantically* match each job's requirements, with matched/missing-skill breakdowns and LLM-generated resume improvement advice. |
| **Type** | Full-stack web application (SPA + REST API) |
| **Repository** | `github.com/Sagarchhikara/SkillSync_Ai` (branch `main`, ~37 commits, first commit 2026-02-28) |
| **Team (per README)** | Sagar Chhikara, Anirudh Sharma, Bhuvnesh, Chirag |
| **Licence** | MIT (README badge) / ISC (package.json) |
| **Frontend** | React 18 + TypeScript + Vite + Tailwind CSS + shadcn/ui |
| **Backend** | Node.js + Express 5 (CommonJS) |
| **Database** | PostgreSQL via Prisma ORM (hosted on Supabase/Neon-style managed Postgres) |
| **AI / ML** | Sentence-Transformer embeddings (`Xenova/all-MiniLM-L6-v2`) + cosine similarity; LLM (Groq Llama 3.3 70B by default) for suggestions |
| **Auth** | Google Sign-In (OAuth ID token) → app-issued JWT |
| **Deployment** | Vercel (multi-service: frontend + backend) and/or Render (backend blueprint) |

---

## 2. Problem statement and motivation

**Problem.** Traditional Applicant Tracking Systems (ATS) and job portals match resumes to jobs by *exact keyword overlap*.
This fails in common ways:
- "NodeJS", "Node.js" and "node" are treated as different skills.
- "React" vs "ReactJS" vs "React.js" are missed.
- Related skills ("PostgreSQL" vs "MySQL", "Docker" vs "Kubernetes") get no partial credit even though they indicate similar ability.
- Candidates get no feedback on *why* they didn't match or *what to fix*.
- Recruiters waste time manually screening.

**Solution.** SkillSync AI:
1. Parses the resume and extracts a normalized skill list (dictionary-based NLP + alias normalization).
2. Converts every skill to a 384-dimensional vector using a transformer model, so the system understands *meaning*, not spelling.
3. For each job's required skill, finds the closest resume skill by cosine similarity; if similarity ≥ 0.70 the skill counts as matched.
4. Produces a match percentage, the list of matched skills (with *which resume skill matched* and the similarity), and the list of missing skills.
5. Optionally calls an LLM to produce a structured resume-improvement report for a specific resume+job pair.

**Objectives.**
- Accurate, explainable resume↔job matching.
- Reduce candidate/recruiter screening effort.
- Give actionable skill-gap and resume-improvement feedback.
- Be secure (auth, ownership checks, safe uploads, rate limiting) and deployable to the cloud.

**Target users.** (1) *Applicants / job seekers* — main persona. (2) *Recruiters* — can post jobs and import jobs. (3) *Admins* — role exists with elevated bypass rights.

---

## 3. Feature list (what is actually implemented)

### 3.1 Applicant features
- **Google Sign-In** (one click; account auto-created on first login).
- **Resume upload** (PDF or DOCX, ≤ 5 MB) with drag-and-drop UI.
- **Automatic skill extraction** + **years-of-experience extraction** from resume text.
- **Job matching dashboard**: all active jobs ranked by match %, circular score ring, "You have" (green) vs "Missing" (red) skill pills.
- **Filters**: experience level (`entry` 0–2 yrs, `mid` 3–5 yrs, `senior` 6+ yrs) and "eligible only" (jobs whose min experience ≤ the resume's detected experience).
- **Save / unsave jobs** (bookmarks) and a Saved Jobs page.
- **AI resume suggestions** for a resume+job pair (modal): overall assessment, strengths, weaknesses, missing-skill explanations, resume improvements, ready-to-use bullet points, project ideas, ATS tips. Results cached in DB.
- **Dashboard stats**: resumes uploaded, jobs matched, average match score.

### 3.2 Recruiter / admin features
- **Create a job posting** (title, company, required skills, min experience, description).
- **Seed 5 dummy jobs** (testing).
- **Import live jobs from the Jooble API** (keywords + location); skills are auto-extracted from each job snippet with the same skill extractor.
- Recruiter dashboard shows number of active jobs. *(The "Candidates Matched: 24" and "Avg Match Score: 88%" tiles on the recruiter overview are hard-coded placeholders.)*

### 3.3 Platform / non-functional features
- JWT auth, role-based access control (RBAC), per-resource ownership checks.
- Upload hardening: extension allow-list, double-extension block, magic-number (file signature) check, size limit, per-IP upload rate limit.
- Helmet security headers, strict CORS allow-list, global rate limit (300 req / 15 min / IP), AI rate limit (20 req / hour / IP).
- Audit logging of signup/login events.
- Embedding model preloaded + warmed up at startup; in-memory embedding cache with a size bound.
- Graceful fallback to exact-match scoring if the embedding model fails.
- Pluggable AI provider (Groq / Gemini / OpenAI / Anthropic) chosen by environment variable.
- Demo mode for AI suggestions (`resumeId === "demo_resume_id"`) so the UI can be shown without real data.

---

## 4. System architecture

### 4.1 High-level diagram

```
┌──────────────────────────┐        HTTPS / JSON (Bearer JWT)        ┌─────────────────────────────────────────┐
│  FRONTEND (React SPA)    │ ─────────────────────────────────────▶ │  BACKEND (Node.js + Express 5)          │
│  Vite, TS, Tailwind,     │                                         │                                         │
│  shadcn/ui, Axios,       │ ◀───────────────────────────────────── │  Routes → Middlewares → Controllers →   │
│  React Router, RQ        │                                         │  Services → Repositories → Prisma       │
└────────────┬─────────────┘                                         └───────┬───────────┬───────────┬────────┘
             │ Google Identity Services (ID token)                           │           │           │
             ▼                                                               ▼           ▼           ▼
     ┌───────────────┐                                              ┌──────────────┐ ┌─────────┐ ┌─────────────┐
     │ Google OAuth  │ ◀──── verifyIdToken (google-auth-library) ── │ PostgreSQL   │ │ Local   │ │ External    │
     └───────────────┘                                              │ (Prisma ORM) │ │ uploads │ │ APIs:       │
                                                                    └──────────────┘ │ folder  │ │ Groq/Gemini │
                                                                                     └─────────┘ │ /OpenAI/    │
                                                  In-process: @xenova/transformers   (temp)      │ Anthropic,  │
                                                  all-MiniLM-L6-v2 embeddings                    │ Jooble      │
                                                                                                 └─────────────┘
```

### 4.2 Backend layering (clean, layered architecture)

```
HTTP request
   │
   ▼
routes/            URL + HTTP verb → middleware chain → controller
   │
middlewares/       verifyToken, requireRole, requireEmailVerified, requireSelf, requireResumeOwnership,
   │               uploadRateLimiter, validateResumeUpload, request validators, audit, error handler
   ▼
controllers/       HTTP-level logic: read req, call services/repos, shape JSON response
   │
services/          Business logic: file parsing, skill extraction, experience extraction, matching (embeddings),
   │               AI provider orchestration, Jooble client, cache wrapper
   ▼
repositories/      ONLY layer that touches Prisma/DB (user, resume, job, savedJob, match, aiSuggestion)
   │
   ▼
Prisma Client → PostgreSQL
```

Design benefits to mention in a report: separation of concerns, testability (repositories are mocked in unit tests), swap-ability (AI providers, DB), and the "pure function" services (skill extraction, experience extraction) that are easy to unit test.

### 4.3 Deployment topology
- **Vercel multi-service** (`vercel.json`): service `frontend` (root `frontend`, framework `vite`) and service `backend` (root `backend`, entrypoint `server.js`). Rewrites: `/api(/.*)?` → backend; everything else → frontend. This gives a single domain, so the frontend can call relative `/api`.
- **Render** (`render.yaml`): web service `skillsync-backend`, free plan, build = `npm install && prisma generate && prisma migrate deploy`, start = `npm start`, health check `/api/health`.
- **Database**: managed PostgreSQL. History: Neon (pooled `DATABASE_URL` + direct `DIRECT_URL`) → Render native DB (had an SSL/TLS hostname-mismatch issue, fixed by appending `sslmode=disable` for internal Render hosts in `config/database.js`) → **Supabase** (latest commits).
- **Env var for frontend**: `VITE_API_URL` (defaults to `http://localhost:5000/api`), `VITE_GOOGLE_CLIENT_ID`.

---

## 5. Technology stack (with *why*)

### Frontend
| Tech | Role |
|---|---|
| React 18 + TypeScript | Component UI with static typing |
| Vite 5 (+ SWC plugin) | Fast dev server / bundler |
| Tailwind CSS 3 + `tailwindcss-animate` | Utility-first styling; custom "glass" cards |
| shadcn/ui + Radix UI primitives | Accessible prebuilt components (`components/ui/*`) |
| React Router v6 | Client-side routing |
| TanStack React Query v5 | Provider configured (data fetching is mostly via Axios directly) |
| Axios | HTTP client with JWT interceptor |
| framer-motion | Animations |
| lucide-react | Icons |
| sonner + shadcn toast | Notifications |
| react-hook-form + zod | Installed (form/validation libs) |
| recharts | Installed (charting) |
| Vitest + Testing Library + jsdom | Frontend tests |
| Google Identity Services script | Renders the "Continue with Google" button |

### Backend
| Tech | Role |
|---|---|
| Node.js + Express 5 | REST API server |
| Prisma 5 + PostgreSQL | ORM + relational DB (UUID PKs, arrays, JSONB) |
| `@xenova/transformers` | Runs `Xenova/all-MiniLM-L6-v2` (quantized) **in Node, no Python, no external API** |
| `pdf-parse` | PDF → text |
| `mammoth` | DOCX → text |
| `canvas` | Optional peer dependency for pdf-parse on complex PDFs (see bugfix spec) |
| `multer` | multipart file upload (disk storage) |
| `jsonwebtoken` | Issue/verify JWT |
| `google-auth-library` | Verify Google ID tokens |
| `bcryptjs` | Installed (used in earlier password-based auth; auth is now Google-only) |
| `helmet`, `cors`, `express-rate-limit` | Security headers, CORS, throttling |
| `groq-sdk`, Gemini/OpenAI/Anthropic providers | LLM suggestions |
| `axios` | Calls Jooble API |
| `resend` | Installed (email; email auth flow was removed) |
| Jest + Supertest | Backend tests |
| k6 script, custom perf scripts | Load/performance testing |

---

## 6. Repository structure

```
SkillSync_Ai/
├── package.json              Root scripts (start, dev, test, prisma:*, vercel-build) — Render/Vercel run from root
├── vercel.json               Multi-service Vercel config (frontend + backend + rewrites)
├── render.yaml               Render blueprint for the backend
├── README.md / summary.md    Older docs (partly outdated)
├── codebase_audit.md         Security audit (AUD-01…AUD-08) and fixes
├── cloud_storage_design.md   Design proposal: move uploads to S3/GCS with signed URLs (NOT implemented)
├── DEPLOYMENT.md / DEPLOYMENT_GUIDE.md   Deployment instructions
├── .kiro/specs/pdf-parsing-failure-fix/  Spec-driven bugfix docs (bugfix.md, design.md, tasks.md)
├── backend/
│   ├── server.js             Entry: connect DB → evict expired AI cache → preload model → listen
│   ├── prisma/
│   │   ├── schema.prisma     Data model (see §8)
│   │   └── migrations/       5 migrations (init → experience → email verification → password reset → remove email auth)
│   ├── scripts/              migrateFirestoreToPostgres.js, performanceTest.js, gen_docx.js, get_jobs.js
│   ├── src/
│   │   ├── app.js            Express app: helmet, CORS, JSON, rate limit, routes, health, error handler
│   │   ├── config/           database.js (Prisma singleton), firebase.js (legacy), testUtils.js
│   │   ├── routes/           auth, resume, jobs, match, users, ai
│   │   ├── controllers/      auth, resume, job, match, user, ai
│   │   ├── middlewares/      auth, owner, uploadValidator, requestValidator, audit, errorHandler
│   │   ├── services/         fileParser, skillExtraction, experience, match, jooble, cache, ai/*
│   │   ├── repositories/     user, resume, job, savedJob, match, aiSuggestion
│   │   ├── data/skillDictionary.js   ~100 curated lowercase skill keywords
│   │   ├── models/           Legacy Mongoose/Firestore-style models (unused)
│   │   ├── utils/            asyncHandler, textCleaner, tokenGenerator, transaction
│   │   ├── scripts/seedJobs.js
│   │   └── tests/            integration, unit, setup, k6 load test, systemTestRunner + report
│   └── tests/                Extra Jest tests (AI service, file parser, skill extraction, bug exploration)
└── frontend/
    ├── index.html, app.html, vite/tailwind/eslint configs
    └── src/
        ├── main.tsx, App.tsx, index.css
        ├── pages/            Landing, Login, Dashboard (nested routes), NotFound, Index
        ├── components/       ResumeUploader, MatchResults, ScoreCard, JobUploader, SavedJobs,
        │                     ResumeSuggestionsModal, DashboardSidebar, Navbar, LoadingSpinner, NavLink, ui/* (shadcn)
        ├── context/AuthContext.tsx   user + token state, localStorage persistence
        ├── services/         api.ts (axios instance), aiService.ts (suggestions call)
        ├── hooks/            useResumeSuggestions, use-toast, use-mobile
        └── test/, **/__tests__/      Vitest tests
```

---

## 7. End-to-end user flow

1. **Landing page** (`/`) — marketing page: hero, 3 feature cards, 3-step "how it works", stats strip.
   *(The "95% accuracy / 50K+ resumes / <2s" numbers are marketing copy, not measured values.)*
2. **Login** (`/login`) — Google button rendered by Google Identity Services. On success the frontend POSTs the Google `credential` to `/api/auth/google`; the backend verifies it, creates or finds the user, and returns `{ token, user }`. The frontend stores both in `localStorage` and navigates to `/dashboard`.
3. **Dashboard** (`/dashboard/*`, protected route) with sidebar. Sections: Overview, Resume upload, Match results, Jobs (recruiter tools), Saved jobs.
4. **Upload resume** → backend parses, extracts skills + experience, stores resume row, deletes nothing yet (see §17 note on file retention), returns the resume and the parsed skills are shown.
5. **View matches** → `GET /api/match/auto/:userId` ranks all active jobs; UI shows score ring + matched/missing pills; user can filter by experience and bookmark jobs.
6. **Get AI suggestions** for a job → `POST /api/ai/resume-suggestions`; modal shows 8 structured sections; cached for repeat views.
7. **Saved jobs** → bookmark list (add/remove).
8. **Logout** → token and user removed from `localStorage`.

Any API response of **401** (outside `/auth/*`) makes the Axios interceptor clear storage and redirect to `/login`.

---

## 8. Database design (PostgreSQL + Prisma)

All primary keys are UUIDs. Column names are snake_case in the DB (`@map`), camelCase in code.

### 8.1 Enums
- `Role`: `applicant | recruiter | admin`
- `ApplicationStatus`: `applied | screening | interview | offer | rejected | withdrawn` *(defined for the future ATS; not used by any table yet)*

### 8.2 Tables

**`users`**
| Column | Type | Notes |
|---|---|---|
| id | UUID PK | |
| name | text | |
| email | text, **unique** | lower-cased |
| password_hash | text, nullable | Nullable since Google-only auth (migration 5); random password is generated for Google users |
| role | Role, default `applicant` | |
| email_verified | bool, default false | set true for Google users |
| is_active | bool, default true | deactivated users get 403 |
| is_deleted | bool, default false | soft delete |
| created_at, updated_at | timestamp | |
Indexes: email, is_deleted.

**`resumes`**
| Column | Type | Notes |
|---|---|---|
| id | UUID PK | |
| user_id | UUID FK → users, **cascade delete** | |
| filename, filepath | text | sanitized original name; path on disk |
| raw_text | text | full extracted text (used for AI prompt) |
| skills | text[] | extracted, lower-cased, normalized |
| education | text[] | currently always `[]` (not extracted) |
| experience | int, default 0 | years, regex-extracted |
| uploaded_at, created_at, updated_at | timestamp | |
Indexes: user_id, created_at DESC.

**`jobs`**
| Column | Type | Notes |
|---|---|---|
| id | UUID PK | |
| title, company | text | |
| required_skills | text[] | |
| min_experience | int, default 0 | |
| description | text | |
| is_active | bool, default true | only active jobs are listed |
| created_at, updated_at | timestamp | |

**`saved_jobs`** — join table user↔job; `UNIQUE(user_id, job_id)` prevents duplicates; both FKs cascade.

**`match_results`** — persisted scores: `resume_id`, `job_id`, `score` (0–100), `matched_skills` JSONB (`[{job_skill, matched_with, similarity}]`), `missing_skills` JSONB (`string[]`); `UNIQUE(resume_id, job_id)`; indexed by score DESC. Upserted on every match computation.

**`ai_suggestions`** — cache of LLM output: `resume_id`, `job_id`, `suggestions` JSONB, `expires_at`; `UNIQUE(resume_id, job_id)`; expired rows are purged on server start.

**`sessions`** — scaffolded for refresh tokens (`refresh_token` unique, `expires_at`); **not used yet**.

**`audit_logs`** — `user_id` (nullable, SET NULL on user delete), `action` (e.g. `USER_SIGNUP`, `USER_LOGIN`), `resource`, `metadata` JSONB, `ip_address`, `created_at`. Indexed on user, action, time.

### 8.3 Relationships (ER summary)
```
User 1───* Resume 1───* MatchResult *───1 Job
User 1───* SavedJob *───1 Job
Resume 1───* AiSuggestion *───1 Job
User 1───* Session
User 1───* AuditLog   (SET NULL)
```
- A **Resume–Job** pair has at most one MatchResult and one AiSuggestion.
- Deleting a user cascades to resumes, saved jobs, sessions; deleting a resume/job cascades to its matches & suggestions.

### 8.4 Future (commented-out in schema, "Task 18 – ATS architecture")
`Company`, `Recruiter`, `Application` (with `ApplicationStatus`), `Interview`, `Notification`, `SkillAnalytics`. Mention these in a "Future scope" section.

### 8.5 Migration history
1. `20260706071032_init` — core tables
2. `20260714045057_add_experience_to_resume` — `resumes.experience`
3. `20260714090752_add_email_verification` — email verification tokens
4. `20260714091436_add_password_reset_tokens` — password reset tokens
5. `20260722100000_remove_email_auth` — dropped both token tables; `password_hash` made nullable (switch to Google-only login)

Earlier history: the project originally used a JSON/Mongo-style design, then Firebase/Firestore (March 2026), then migrated to PostgreSQL + Prisma (script: `scripts/migrateFirestoreToPostgres.js`, idempotent with checkpoint file and `--dry-run`).

---

## 9. The AI / NLP pipeline in detail (core of the project)

### 9.1 Stage 1 — Text extraction (`fileParserService.js`)
- Checks file exists; picks parser by extension.
- `.pdf` → `pdf-parse` on the file buffer. If no text results → error "No readable text found in PDF (might be an image-based scanned PDF without OCR)". **No OCR is implemented.**
- `.docx` (and `.doc`) → `mammoth.extractRawText`. (Only true `.docx` passes the upload validator; legacy binary `.doc` is rejected earlier.)
- Errors are wrapped with clear messages and returned as HTTP 400.

### 9.2 Stage 2 — Skill extraction (`skillExtractionService.js`, `data/skillDictionary.js`)
A **dictionary-based NLP approach** (deterministic, fast, explainable):
1. **Normalize text**: lowercase, collapse newlines/tabs/multiple spaces.
2. **Build keyword list** = skill dictionary (~100 curated skills: languages, frontend, backend, databases, cloud/DevOps, ML/AI, tools…) + the keys of the alias map. Sort **longest first** so "node.js"/"spring boot" win over "node"/"js".
3. For each keyword, run a regex with **custom boundaries** (lookbehind/lookahead on whitespace and `, . / ; : - " ' \` ( ) !`) so "c" doesn't match inside "react" but "react," still matches; special regex characters (e.g. in "c++") are escaped.
4. On a hit, **strip the matched text** from the working string (replace with space) so shorter keywords don't re-match the remnants.
5. **Alias normalization map** converts variants to a canonical form: `nodejs/node → node.js`, `js → javascript`, `py → python`, `ts → typescript`, `reactjs/react.js → react`, `vuejs/vue.js → vue`, `nextjs → next.js`, `expressjs → express.js`, `amazon web services → aws`, `google cloud (platform) → gcp`, `k8s → kubernetes`, `golang → go`, `natural language processing → nlp`, `artificial intelligence → ai`, `ml → machine learning`, `dl → deep learning`.
6. Returns a unique array of canonical skills.
If zero skills are found the upload is rejected ("No skills extracted from resume").

### 9.3 Stage 3 — Experience extraction (`experienceService.js`)
Regex cascade over lower-cased text:
1. Four "primary" patterns (e.g. "5 years of professional experience", "X years in software/development…", "experience: 3 years", "worked for 2 years"); accepted if 0–30.
2. Fallback: scan for any "N years/yrs", take the **maximum** value in 1–25.
3. Default 0. (Known limitation: a heuristic; may mis-read e.g. "2 years of Python" in a student resume.)

### 9.4 Stage 4 — Semantic matching (`matchService.js`)
- **Model**: `Xenova/all-MiniLM-L6-v2`, quantized, run locally via `@xenova/transformers` (ONNX runtime in Node). Produces **384-dimensional** normalized sentence embeddings (feature-extraction pipeline, mean pooling, `normalize: true`).
- **Per-skill embedding with cache**: `EmbeddingService.getEmbeddings(skills[])` checks a static `Map` cache; missing skills are embedded in **one batch**; vectors are cached. Cache is bounded to **2000** entries — when exceeded, the cache is cleared (simple eviction; fixes memory-leak audit finding AUD-07).
- **Preload & warm-up** at server start (`preloadModel`) to avoid first-request cold-start latency (AUD-06).
- **Algorithm** (`calculateMatch(resumeSkills, requiredSkills, threshold = 0.70)`):
  1. Normalize both lists (lowercase, trim, dedupe).
  2. If the job has no required skills → score 0. If resume has no skills → score 0 and all required skills are missing.
  3. Embed all resume skills and all job skills.
  4. For **each required job skill**, compute cosine similarity against **every resume skill** and keep the best (`bestScore`, `bestMatch`).
  5. If `bestScore ≥ 0.70` → **matched** (record `{job_skill, matched_with, similarity}`); else → **missing**.
  6. `matchPercentage = round( matched_count / required_count × 100 )`.
- **Cosine similarity**: `cos(A,B) = (A·B)/(‖A‖‖B‖)`; since vectors are normalized, it equals the dot product. Range −1…1; ≥0.70 chosen as the "same/closely-related skill" threshold.
- **Return shape** (both legacy camelCase and new snake_case kept for compatibility):
  `{ matchPercentage, matchedSkills[], missingSkills[], match_percentage, matched_skills:[{job_skill, matched_with, similarity}], missing_skills[] }`
- **Fallback**: if the embedding model throws (or the test flag `global.FORCE_MATCH_FALLBACK` is set), `fallbackStrictMatch` does exact set-membership matching (similarity = 1.0), so the app keeps working.

**Worked example.** Resume skills: `[react, node.js, mongodb]`. Job requires `[reactjs, express, postgresql, docker]`.
`reactjs ↔ react` ≈ high similarity → matched; `postgresql` may match `mongodb` weakly (below/near threshold depending on the model) → likely missing; `docker` → missing; `express` → possibly matched with `node.js`. Score = matched/4 × 100.

> Note for reports: the original `summary.md` describes the earliest version (Set intersection, `matched / required × 100`). The current system keeps the same percentage formula but replaces exact intersection with **semantic best-match with a 0.70 threshold**.

### 9.5 Stage 5 — LLM resume suggestions (`services/ai/*`)
- **Provider abstraction**: `AIService` singleton picks a provider from `AI_PROVIDER` (`groq` default | `gemini` | `openai` | `anthropic`). Each provider class exposes `generateSuggestions(prompt)`.
- **Groq provider**: model `llama-3.3-70b-versatile` (override `GROQ_MODEL`), `temperature 0.2`, `response_format: json_object`, 30 s timeout, retry wrapper. Returns **mock data** if the key is missing/placeholder or `NODE_ENV=test`.
- **Prompt builder**: persona "Senior Technical Recruiter and ATS expert"; injects resume text, job description, match %, matched skills, missing skills; demands **JSON-only** output in a fixed schema.
- **Output schema** (8 fields): `overallAssessment` (string), `strengths[]`, `weaknesses[]`, `missingSkillsExplanation[]`, `resumeImprovements[]`, `suggestedBulletPoints[]`, `projectRecommendations[]`, `atsOptimizationTips[]`.
- **Response parser**: strips Markdown code fences, `JSON.parse`, validates each key (defaults to empty arrays), and on failure returns a structured **fallback response** instead of crashing.
- **Controller flow** (`aiController.getResumeSuggestions`): validate ids → load resume & job (404s) → ownership check (403 unless admin) → **check DB cache** → compute match → call LLM → **upsert cache** → respond with `cached: true|false`.
- **Rate limit**: 20 requests/hour/IP on this endpoint.

### 9.6 Why this design (viva-ready justifications)
- **Why dictionary + embeddings rather than one big LLM?** Deterministic, cheap, fast, explainable, no per-request API cost, works offline; LLM is only used where generative text is needed.
- **Why embed *skills* rather than whole documents?** Skill-level comparison gives explainable matched/missing results; whole-document embeddings would yield one opaque number.
- **Why MiniLM?** Small (~23M params; quantized), 384-dim, good semantic quality, runs in Node on CPU.
- **Why a threshold of 0.70?** Empirically separates synonyms/close variants from unrelated skills; configurable via the function argument.
- **Why cache?** Embedding the same skill repeatedly is wasteful; DB cache for LLM output avoids repeated paid API calls.

---

## 10. REST API reference

Base URL: `/api`. All responses are JSON with `success: boolean`. Auth = header `Authorization: Bearer <JWT>`.

| Method | Path | Auth / guards | Purpose | Body / params |
|---|---|---|---|---|
| GET | `/health` | none | Liveness check → `{status:"OK"}` | — |
| POST | `/auth/google` | none; validates body | Verify Google ID token; create or fetch user; return JWT | `{ credential }` |
| GET | `/auth/config` | none | Returns configured Google client id | — |
| POST | `/resume/upload` | JWT + email verified + upload rate limit (10/15 min) + `requireSelf` + file validation | Upload & parse resume | multipart: `resume` (file), `userId` |
| GET | `/jobs` | **public** | List active jobs (filter by query, e.g. experience) | query |
| POST | `/jobs` | JWT + role `recruiter`/`admin` + email verified + validation | Create job | `{title, company, requiredSkills[], minExperience?, description?}` |
| POST | `/jobs/seed` | JWT + recruiter/admin + email verified | Seed 5 dummy jobs | — |
| POST | `/jobs/import-jooble` | JWT + recruiter/admin + email verified | Import jobs from Jooble | `{keywords, location}` |
| GET | `/match/auto/:userId` | JWT + email verified + `requireSelf` | Rank all jobs vs user's latest resume | query: `experienceLevel=entry|mid|senior`, `eligibleOnly=true` |
| GET | `/match/:resumeId/:jobId` | JWT + email verified + `requireResumeOwnership` | Match one resume vs one job | — |
| POST | `/users/:userId/jobs/:jobId` | JWT + email verified + `requireSelf` | Save/bookmark job | — |
| GET | `/users/:userId/jobs` | JWT + `requireSelf` | List saved jobs | — |
| DELETE | `/users/:userId/jobs/:jobId` | JWT + email verified + `requireSelf` | Remove saved job | — |
| GET | `/users/:userId/profile` | JWT + `requireSelf` | Profile + skills + stats + latest resume | — |
| POST | `/ai/resume-suggestions` | JWT + body validation + AI rate limit (20/hr) | LLM resume advice (cached) | `{resumeId, jobId}` |

**Typical responses**
- Upload: `200 { success, data:{ _id, userId, filename, skills[], education[], experience, rawText… } }`; errors 400 (no file, bad type, no text, no skills), 429 (rate limit), 500.
- Auto-match: `200 { success, resumeUsed, data:[ { job:{_id,title,company,minExperience,description,requiredSkills}, matchDetails:{matchPercentage, matchedSkills, missingSkills, matched_skills[], missing_skills[]} } ] }` sorted by `matchPercentage` desc; `404` if the user has no resume.
- Save job: 400 "Job already saved", 404 "User/Job not found".
- Middleware error responses: 401 (missing/invalid/expired token), 403 (wrong role, not owner, email not verified with `code: "EMAIL_NOT_VERIFIED"`).

---

## 11. Authentication and authorization

### 11.1 Flow (Google OAuth → JWT)
1. Browser loads Google Identity Services; `VITE_GOOGLE_CLIENT_ID` initializes the button.
2. User signs in → Google returns an **ID token (`credential`)** to the frontend callback.
3. Frontend → `POST /api/auth/google { credential }`.
4. Backend `OAuth2Client.verifyIdToken({ idToken, audience: GOOGLE_CLIENT_ID })`. (In `NODE_ENV=test`, `credential === "mock-google-token"` short-circuits to a fake payload.)
5. If email not in DB → create user (`role = applicant`, `emailVerified = true`, random 32-byte password hash placeholder) and write `USER_SIGNUP` audit log → HTTP **201**.
   If exists → reject if `isActive = false` (403), mark verified if needed, write `USER_LOGIN` audit log → HTTP **200**.
6. Backend signs **JWT** `{ _id, email, role }` with `JWT_SECRET`, expiry `JWT_EXPIRES_IN` (default 24 h) and returns `{ token, user }`.
7. Frontend stores `token` and `user` in `localStorage`; Axios interceptor attaches `Authorization: Bearer …` to every request.

### 11.2 Middleware chain summary
| Middleware | Responsibility |
|---|---|
| `verifyToken` | Parse bearer token, verify signature/expiry, attach `req.user`; 401 on failure |
| `requireRole(...roles)` | Allow only listed roles (403 otherwise) |
| `requireEmailVerified` | Re-reads `emailVerified` from DB (not from JWT) |
| `requireSelf` | `params.userId` / `body.userId` must equal JWT `_id` (admin bypass) — prevents horizontal privilege escalation (IDOR) |
| `requireResumeOwnership` | Resume must belong to caller (recruiter/admin bypass) |
| `uploadRateLimiter` | 10 uploads / 15 min / IP |
| `validateResumeUpload` | Extension allow-list (.pdf/.docx), double-extension block, ≤5 MB, magic-number check |
| `requestValidator` | Validates job payload, suggestion payload (`resumeId`, `jobId`), Google login payload |
| `auditMiddleware.logEvent` | Writes security events to `audit_logs` (user, action, IP, metadata) |
| `errorHandler` | Central last-in-chain error → JSON |

### 11.3 Roles
- **applicant** (default): upload resume, view matches, save jobs, AI suggestions.
- **recruiter**: all of the above plus create/seed/import jobs. *Note: new Google users are always `applicant`; recruiter/admin must currently be set directly in the database.*
- **admin**: bypasses ownership checks.

---

## 12. Security measures (use for the "Security" chapter)

Derived from `codebase_audit.md` plus later code. Status as in the audit.

| ID | Finding | Severity | Resolution |
|---|---|---|---|
| AUD-01 | Plaintext password storage | Critical | Fixed with bcrypt (salt rounds 10) — later made moot by Google-only auth |
| AUD-02 | Routes without JWT validation | High | `verifyToken` on all protected routes |
| AUD-03 | No resource-ownership check (IDOR) | High | `requireSelf` / `requireResumeOwnership` |
| AUD-04 | Vulnerable file upload (renamed executables, double extensions) | High | Magic-number validation (`%PDF`, `PK\x03\x04`), double-extension rejection, delete rejected files immediately |
| AUD-05 | Serial DB queries in a loop (N+1-style) | High | Refactored to concurrent `Promise.all` / single queries (commit "refactor serial database queries to run concurrently") |
| AUD-06 | Model cold-start latency | Medium | `preloadModel()` + warm-up inference at boot |
| AUD-07 | Unbounded embedding cache (memory exhaustion) | Medium | `MAX_CACHE_SIZE = 2000` with clear-on-overflow |
| AUD-08 | No global rate limiting / abuse | Medium | Helmet + `express-rate-limit` (300/15 min global; 10/15 min uploads; 20/hr AI) |

Additional controls: strict CORS allow-list (`localhost:5173`, `localhost:8080`, `FRONTEND_URL`); JSON body parsing; Prisma parameterized queries (SQL-injection safe); soft-delete & deactivation flags; audit logs; `.env` ignored in git with `.env.example` provided; tests skip rate limiting via `NODE_ENV=test`.

**Known security gaps / honest limitations** (good for a "Limitations" section):
- JWT secret falls back to `'fallback_secret_for_dev'` if `JWT_SECRET` is unset — must always be set in production.
- Tokens are stored in `localStorage` (XSS-exposed) and there is no refresh-token flow (`sessions` table is only scaffolded).
- `GET /api/jobs` is public by design.
- Uploaded resumes are stored on the local server disk (ephemeral on Render/Vercel); a cloud-storage design exists (`cloud_storage_design.md`) but is not implemented.
- `errorHandler` / some controllers return `error.message` to clients in 500 cases.
- The upload route reads `userId` from the form body and verifies it equals the JWT user (`requireSelf`), but anonymous upload code path (`userId` null) still exists in the controller.

---

## 13. Frontend in detail

### 13.1 Routing (`App.tsx`)
- Providers: `QueryClientProvider` → `AuthProvider` → `TooltipProvider` → Toasters → `BrowserRouter`.
- Routes: `/` Landing, `/login` Login, `/dashboard/*` (wrapped in `ProtectedRoute` → redirect to `/login` if no token), `*` NotFound.

### 13.2 State management
- `AuthContext`: `{ user, token, login(), logout(), refreshUser(), isAuthenticated }`; hydrates from `localStorage`; on mount with a token it calls `GET /users/:id/profile` to refresh stats.
- Local component state (`useState`) elsewhere; React Query provider present for future use.
- `useResumeSuggestions` hook wraps the AI-suggestions call (loading/error/data).

### 13.3 Key components
| Component | What it does |
|---|---|
| `Navbar`, `Landing` | Marketing site; framer-motion animated hero, features, steps, stats |
| `Login` | Loads Google script, renders the Google button, posts credential, stores session, toasts |
| `Dashboard` | Layout with `DashboardSidebar` and nested routes; `DashboardHome` shows 3 stat cards (applicant vs recruiter variants) + resume summary |
| `ResumeUploader` | Drag-and-drop/file picker (`POST /resume/upload` multipart), shows parsed skills and progress |
| `MatchResults` | Calls `/match/auto/:userId` with filters; renders ranked jobs via `ScoreCard`; save-job button; opens suggestions modal |
| `ScoreCard` | Circular match-percentage ring + green matched / red missing skill pills |
| `ResumeSuggestionsModal` | Displays the 8-section AI report with loading/error states |
| `JobUploader` | Recruiter tools: create job form, "seed dummy jobs", "import from Jooble", list jobs |
| `SavedJobs` | List + remove bookmarked jobs |
| `ui/*` | ~50 shadcn/ui primitives (button, card, dialog, tabs, toast, …) |

### 13.4 UI/UX notes
Dark/glass-morphism styling with Tailwind tokens (`glass` utility), responsive grid layouts, framer-motion transitions, toasts (sonner) for feedback, skeleton/spinner loading states.

### 13.5 Frontend ↔ backend contract
Axios instance `baseURL = VITE_API_URL || http://localhost:5000/api`; request interceptor adds JWT; response interceptor handles 401 by logging out and redirecting.

---

## 14. Jooble job import (live jobs)
`joobleService.fetchJobsFromJooble(keywords, location)` → `POST https://jooble.org/api/<JOB_API key>` (10 s timeout) → for each job: strip HTML from `snippet`, run `extractSkills(description + title)` (falls back to the search keyword or `javascript` if nothing is found), `parseMinExperience` (regexes like "3+ years experience"; default 1; valid 1–19), store with description + "Apply here: link". Requires env var `JOB_API`. Recruiter/admin only.

---

## 15. Testing and quality assurance

### 15.1 Backend (Jest 30 + Supertest)
- Config: `backend/jest.config.js`; roots `src/tests`; global setup/teardown for DB; `@xenova/transformers` mocked via `transformersMock.js` so tests don't download the model; 30 s timeout; run with `npm test` at repo root (`--runInBand`).
- Test files (approx. 100+ test cases across ~20 files): controller tests (resume, job, match), service tests (match service, skill extraction, file parser, AI service/integration), repository unit tests (user, job, savedJob), integration tests (auth/Google login with mock token, jobs, Jooble), a "bug condition exploration" test for the PDF-parsing bug.
- **System test runner** (`src/tests/systemTestRunner.js`) generates `system_test_report.json`. Latest recorded result: **all categories PASS** — auth (signup/login/invalid), resume upload (valid PDF, valid DOCX, unsupported type, empty, large), skill-extraction accuracy, DB (document creation, graceful delete), job API (valid/missing title/missing skills/count), matching engine (exact, partial, semantic, no-match, fallback), auto-match (with/without resume), saved jobs (first save, duplicate, remove), security (no plaintext passwords, unauthorized profile access blocked, malicious upload safely rejected), performance (470 ms duration), end-to-end flow PASS. *(This report was produced when email/password auth still existed.)*

### 15.2 Performance / load testing
- `backend/scripts/performanceTest.js` (custom script, uses a generated PDF/DOCX), `backend/src/tests/load_test_k6.js` (k6 load test script).

### 15.3 Frontend (Vitest + Testing Library + jsdom)
Tests for `ScoreCard`, `MatchResults`, `ResumeUploader`, `DashboardSidebar`, `LoadingSpinner`, `Login`, `ResumeSuggestions` UI, plus a sample test. Run with `npm test` inside `frontend/`.

### 15.4 Testing types to cite in a report
Unit, integration, system/E2E, security (malicious upload, IDOR), performance/load, regression (bugfix spec), mock-based isolation of external services (Google, LLM, embedding model).

---

## 16. Development process artifacts
- **Spec-driven bugfix** (`.kiro/specs/pdf-parsing-failure-fix/`): requirements doc (current behaviour / expected behaviour / regression-prevention clauses) → design → tasks. Bug: `pdf-parse` failing on PDFs with images/complex formatting due to the optional `canvas` dependency; fix: add/configure `canvas`.
- **Codebase audit** (`codebase_audit.md`) with severity-ranked findings and remediation.
- **Cloud storage design** (`cloud_storage_design.md`): proposed S3/GCS bucket layout (`applicants/{userId}/{resumeId}/…`, `temp/` with 24 h lifecycle), private buckets, presigned URL upload flow (Mermaid sequence), a `CloudStorageService` wrapper supporting both providers. **Proposal only.**
- **Git history timeline** (useful for a project timeline chapter):
  - 2026-02-28 — project start (initial commits, "phase 3 working").
  - 2026-03-03→06 — skill-extraction service, unit/integration tests, first PR merged.
  - 2026-03-08 — migrate to Firebase/Firestore; benchmarking.
  - 2026-03-15 — recruiter/applicant roles ("RecvApplicant done").
  - 2026-06-15 — critical security fixes (audit).
  - 2026-07-14 — README overhaul, job selection update, perf refactor (concurrent queries), PostgreSQL/Prisma era (email verification + password reset added).
  - 2026-07-22 — removed email/password signup in favour of Google OAuth; DB TLS troubleshooting docs.
  - 2026-08-11 — deployment work: Render SSL fix, Supabase, Vercel multi-service config.

---

## 17. Setup and run instructions

### Prerequisites
Node.js 18+ (20 recommended), npm, a PostgreSQL database (local Docker, Neon, or Supabase), a Google OAuth Client ID (Google Cloud Console → OAuth consent + Web client; add `http://localhost:5173` as an authorized JS origin), and optionally a Groq API key.

### Environment variables
**`backend/.env`** (copy from `backend/.env.example`):
```
PORT=5000
NODE_ENV=development
DATABASE_URL=postgresql://...        # pooled connection (app queries)
DIRECT_URL=postgresql://...          # direct connection (migrations only)
DATABASE_TEST_URL=postgresql://...   # separate DB for tests
JWT_SECRET=<long random string>      # openssl rand -hex 64
JWT_EXPIRES_IN=24h
AI_PROVIDER=groq                     # groq | gemini | openai | anthropic
GROQ_API_KEY=...   GEMINI_API_KEY=...   OPENAI_API_KEY=...   ANTHROPIC_API_KEY=...
FRONTEND_URL=http://localhost:5173
GOOGLE_CLIENT_ID=...
JOB_API=<Jooble API key>             # only for Jooble import
RESEND_API_KEY / EMAIL_FROM          # leftover from the removed email flow
UPLOAD_DIR=./uploads   MAX_FILE_SIZE_MB=5
```
**`frontend/.env`**: `VITE_GOOGLE_CLIENT_ID=...` and (for non-local) `VITE_API_URL=https://<host>/api`.

### Commands (run from repo root unless noted)
```bash
npm install                      # root deps (also used by Render)
npm run prisma:generate          # generate Prisma client
npm run prisma:migrate           # dev migration (needs DIRECT_URL)
npm run prisma:deploy            # apply migrations in production
npm run prisma:studio            # DB browser
npm run dev                      # backend with nodemon  (http://localhost:5000)
npm start                        # backend (production)
npm test                         # backend Jest suite

cd frontend && npm install && npm run dev      # frontend (http://localhost:5173)
cd frontend && npm test                        # frontend Vitest
cd frontend && npm run build                   # production build
```
On first backend start the sentence-transformer model (~25 MB quantized) is downloaded and cached, then warmed up — the first boot is noticeably slower.

To get data quickly: log in with Google, then (as a recruiter/admin) call "Seed dummy jobs" in the Jobs section, or run `backend/src/scripts/seedJobs.js`. To act as a recruiter, change your `role` in the `users` table to `recruiter`.

---

## 18. Non-functional characteristics (for NFR sections)
- **Performance**: embeddings batched + cached; model warmed up; match results persisted; jobs matched concurrently via `Promise.all`; Prisma indexes on hot columns (user_id, created_at, score, expires_at).
- **Scalability**: stateless API (JWT) → horizontally scalable; DB pooling via PgBouncer URL; main bottleneck is in-process embedding CPU + local disk uploads (single-instance).
- **Reliability**: embedding fallback to exact match; AI parser fallback response; transaction wrapper (`withTransaction`) for resume creation; graceful Prisma disconnect on SIGINT/SIGTERM; server exits on DB failure in production.
- **Security**: see §12.
- **Maintainability**: layered architecture, repositories, pure services, JSDoc comments, tests, environment-driven config.
- **Usability**: one-click login, drag-and-drop, visual score rings, filters, toasts.
- **Portability**: provider-agnostic AI, standard Postgres, Docker-friendly env config.

---

## 19. Limitations and known issues (be honest in reports)
1. Skill extraction is **dictionary-based (~100 skills)** — skills outside the dictionary are never detected; no learning/NER model.
2. **No OCR** — scanned/image-only PDFs fail.
3. `education` is stored but **never extracted** (always empty).
4. Experience extraction is regex-heuristic.
5. Matching treats all required skills **equally** (no weighting, no required-vs-nice-to-have, no experience/seniority in the score; experience is only a filter).
6. Embedding a single skill word loses context ("Java" vs "JavaScript" may be closer than desired); threshold 0.70 is a global constant, not tuned on a labelled dataset.
7. Resumes are stored on local disk (not durable on serverless/ephemeral hosts); parsed text is kept in DB.
8. Recruiter overview tiles ("24 candidates", "88%") and landing-page statistics are **static placeholder numbers**.
9. Recruiters cannot yet see candidates or applications (the ATS tables are only a plan).
10. No refresh tokens/session revocation; JWT in `localStorage`.
11. Embedding model runs inside the API process — heavy for small free-tier instances and awkward on serverless (cold start + model download).
12. Legacy/unused code remains (Firebase config, Mongoose-style `models/`, duplicate lower-case service files, `bcryptjs`/`resend` deps).

---

## 20. Future scope (ties to README roadmap and schema comments)
- LLM-based resume feedback is **done**; next: AI mock interviews, cover-letter generator, resume ATS score.
- Full **ATS workflow** for recruiters: companies, recruiter profiles, applications with status pipeline, interview scheduling, notifications (schemas already drafted).
- **Skill analytics** (demand trends: rising/falling/stable skills).
- Weighted matching + experience-aware scoring + learned threshold; larger/ML-based skill extraction (NER or LLM extraction) and a skill taxonomy/ontology.
- OCR for scanned resumes; education/projects/certification parsing.
- Cloud object storage with signed URLs (design ready), refresh tokens, httpOnly cookies, CI/CD pipeline, Docker.
- LinkedIn import, more job APIs, recruiter-side candidate ranking per job.

---

## 21. Discrepancies between older docs and the code (read before citing docs)
| Older doc says | The code actually does |
|---|---|
| README: "MongoDB, Mongoose, Firebase Authentication" (badge + tech stack) | **PostgreSQL + Prisma**; Firebase/Firestore was used briefly in March 2026 and then migrated away |
| README/summary: `POST /api/auth/signup` and `/login` (email + password, bcrypt) | Only **`POST /api/auth/google`** and `GET /api/auth/config` exist; email/password and verification/reset were removed on 2026-07-22 |
| summary.md: match = exact Set intersection | **Semantic embeddings + cosine ≥ 0.70** (exact match is only the fallback) |
| README: project structure with top-level `routes/ controllers/ …` | Real code lives in `backend/src/…` and `frontend/src/…` |
| README: "Transformer embeddings" described but AI suggestions not listed | AI suggestions (Groq/Gemini/OpenAI/Anthropic) **are implemented** (`/api/ai/resume-suggestions`) |
| README: install `npm install && npm run dev` in a single backend folder | Root `package.json` drives both Render and local dev; backend also has its own `package.json` for Vercel |
| README roadmap lists "Live Job API Integration" as future | **Done** via Jooble import |
| codebase_audit AUD-05 mentions Firestore | Now Postgres; the loop was refactored to concurrent queries |
| `system_test_report.json` includes signup/login password tests | Reflects the earlier email/password era |

---

## 22. Glossary
- **ATS** — Applicant Tracking System.
- **Embedding** — a numeric vector representing the meaning of text.
- **Cosine similarity** — angle-based similarity between two vectors (1 = same direction).
- **Transformer / Sentence-Transformer** — neural architecture; MiniLM is a distilled, small version.
- **ONNX / quantization** — portable model format / reduced-precision weights for faster CPU inference.
- **JWT** — JSON Web Token, signed token carrying user identity and role.
- **OAuth 2.0 / ID token** — delegated login standard / signed proof of Google identity.
- **RBAC** — Role-Based Access Control. **IDOR** — Insecure Direct Object Reference (accessing others' resources by id).
- **Magic number** — leading bytes identifying a file's real format.
- **ORM / Prisma** — maps DB tables to code objects. **JSONB** — binary JSON column in Postgres.
- **PgBouncer / pooled connection** — connection pooler for serverless Postgres.
- **Rate limiting** — capping requests per client in a time window.
- **Repository pattern** — a layer that hides database access behind functions.

---

## 23. Ready-made material for report writing

### 23.1 Suggested abstract (≈150 words)
SkillSync AI is a full-stack web platform that improves resume screening and job recommendation using natural-language processing and transformer-based semantic similarity. Conventional ATS tools rely on exact keyword matching and therefore miss equivalent skills written differently. SkillSync AI parses PDF/DOCX resumes, extracts normalized technical skills with a curated dictionary and alias mapping, converts skills into 384-dimensional embeddings using the all-MiniLM-L6-v2 model, and compares them with job requirements using cosine similarity to produce a ranked list of jobs with match percentages and explicit matched/missing-skill breakdowns. A large language model additionally generates structured, ATS-oriented resume improvement suggestions. The system is built with React, Express, PostgreSQL and Prisma, secured with Google OAuth, JWT, role-based access control, upload validation and rate limiting, and deployed on Vercel/Render. Testing covers unit, integration, security and performance scenarios.

### 23.2 Suggested report chapter outline
1. Introduction (motivation, problem statement, objectives, scope)
2. Literature survey / existing systems (keyword ATS, LinkedIn/Indeed recommendations, embeddings in recruitment)
3. Requirement analysis (functional, non-functional, hardware/software, feasibility)
4. System design (architecture §4, DB/ER §8, API §10, flow diagrams §7 & §9, UI design §13)
5. Implementation (modules: auth, resume parsing, skill extraction, matching, AI suggestions, jobs, saved jobs, security)
6. Testing (§15) with test cases and results
7. Deployment (§4.3, §17)
8. Results and discussion (sample match outputs, performance, screenshots)
9. Limitations and future scope (§19, §20)
10. Conclusion; References; Appendices (env vars, API list, schema)

### 23.3 Suggested diagrams to generate
Use-case diagram (Applicant / Recruiter / Admin / Google / LLM / Jooble), layered architecture diagram, component diagram, ER diagram (§8.3), sequence diagrams (Google login; resume upload → parse → store; auto-match; AI suggestion with cache), activity diagram of the matching algorithm, deployment diagram (Vercel + Render + Postgres + external APIs), data-flow diagrams (level 0/1).

### 23.4 Sample functional requirements (for SRS)
FR1 Users sign in with Google. FR2 Applicants upload PDF/DOCX ≤5 MB. FR3 System extracts skills & experience. FR4 System lists jobs ranked by match %. FR5 System shows matched and missing skills per job. FR6 Users filter by experience level/eligibility. FR7 Users save/remove jobs. FR8 Users request AI improvement suggestions. FR9 Recruiters create/import jobs. FR10 System logs security events.
Sample NFRs: response time for matching a resume against the job list within a few seconds after warm-up; 5 MB upload cap; HTTPS; role-based access; rate limits as in §12.

### 23.5 Likely viva questions (with short answers)
- *How is your system better than keyword matching?* Embeddings capture meaning, so "ReactJS" ≈ "React"; we show similarity per matched skill.
- *What is cosine similarity and why 0.70?* Angle-based similarity of normalized vectors; 0.70 empirically separates close synonyms from unrelated skills; configurable.
- *Why run the model in Node?* No external API cost/latency, privacy (resume data stays on server), simple deployment; trade-off is memory/cold-start.
- *How do you prevent users reading others' resumes?* JWT + `requireSelf`/`requireResumeOwnership` on every protected route.
- *How do you secure uploads?* Extension allow-list, double-extension block, magic-number check, 5 MB cap, rate limit, immediate deletion of rejected files.
- *What if the AI/LLM or embedding model fails?* Parser fallback response; exact-match fallback scoring; mock provider when no key.
- *Why PostgreSQL over MongoDB?* Relational integrity (FKs, unique constraints, cascades), arrays/JSONB for flexible fields, strong indexing; project migrated from Firestore for these reasons.
- *How do you avoid repeated LLM costs?* Suggestions cached per (resume, job) in `ai_suggestions` with expiry; plus an hourly rate limit.
- *What are the weaknesses?* See §19.
