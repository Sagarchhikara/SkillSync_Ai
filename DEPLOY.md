# Deploying SkillSync AI (free)

```
browser ──> Vercel (frontend/, static index.html + app.html)
               └── /api/* rewrite ──> Render (Express + Prisma, render.yaml) ──> Neon Postgres
                                                     └─> Groq API (resume suggestions)
```

| Part | Host | Free tier | Why |
| --- | --- | --- | --- |
| Database | **Neon** | 0.5 GB Postgres, no card | The schema and migrations already target Neon (pooled + direct URLs) |
| Backend | **Render free web service** | 512 MB RAM, 0.1 CPU, sleeps after 15 min idle (about 1 min to wake), no card | Runs the existing Node app as is; `render.yaml` describes it |
| Frontend | **Vercel Hobby** | Free, personal/non-commercial use | Serves the static pages and forwards `/api/*` to Render, so the browser never makes a cross-origin call |

The **Deploy check** GitHub Action builds the backend exactly like Render (`npm run render-build`), runs it with Render's limits (`--memory=512m --cpus=0.1`), and checks health, sign-in config, jobs, a resume upload and matching. A green run means it fits the free plan.

## What happens on each Render deploy

`npm run render-build`:
1. `npm install --include=dev` (the Prisma CLI is a dev dependency, and `NODE_ENV=production` would skip it)
2. `prisma generate`
3. Downloads the MiniLM embedding model into `node_modules`, so cold starts don't fetch it from Hugging Face
4. `prisma migrate deploy` (uses `DIRECT_URL`)
5. Seeds the 5 demo jobs **only if the jobs table is empty**

## Environment variables (Render)

| Variable | Value | Who sets it |
| --- | --- | --- |
| `DATABASE_URL` | Neon **pooled** connection string (host has `-pooler`), with `&pgbouncer=true&connect_timeout=15` added | You, in Render |
| `DIRECT_URL` | Neon **direct** connection string (no `-pooler`) | You, in Render |
| `GROQ_API_KEY` | Key from console.groq.com | You, in Render |
| `GOOGLE_CLIENT_ID` | Your Google OAuth Web client ID | You, in Render |
| `FRONTEND_URL` | `https://<your-app>.vercel.app`, no trailing slash | You, in Render (after Vercel is up) |
| `JWT_SECRET` | Random | Render generates it (`generateValue`) |
| `NODE_ENV`, `JWT_EXPIRES_IN`, `AI_PROVIDER`, `TRUST_PROXY` | Fixed values | `render.yaml` |

Never commit these values. Copy the Neon strings exactly as Neon shows them (keep the `c-<N>` part of the host).

## Steps

### 1. Neon database
1. console.neon.tech → New project `skillsync-ai`, region **AWS US West 2 (Oregon)** (same region as the Render service).
2. **Connect** → copy the pooled string (Connection pooling on) and the direct string (pooling off).
   An existing Neon project with the SkillSync tables works too: `prisma migrate deploy` only applies what's missing.

### 2. Backend on Render
1. The `skill-ai` Blueprint already manages the service `skillsync-backend-9pgl` (Oregon); it syncs on every push to `main`. For a fresh account: Render dashboard → **New** → **Blueprint** → pick `SkillSync_Ai` (branch `main`).
2. Fill in `DATABASE_URL`, `DIRECT_URL`, `GROQ_API_KEY`, `GOOGLE_CLIENT_ID`; put `http://localhost:5173` in `FRONTEND_URL` for now. **Apply**.
3. When it's live, open `https://skillsync-backend-9pgl.onrender.com/api/health` and expect `{"status":"OK"}`.
   If Render gave the service a different URL (name taken), change the rewrite in `frontend/vercel.json` to that URL and push.

### 3. Frontend on Vercel
1. Vercel → **Add New** → **Project** → import `SkillSync_Ai`.
2. **Root Directory:** `frontend`. Everything else comes from `frontend/vercel.json`. No environment variables needed.
3. Deploy and copy the production URL.

### 4. Finish wiring
1. Render → `skillsync-backend-9pgl` → **Environment** → `FRONTEND_URL` = your Vercel URL → save and redeploy.
2. Google Cloud Console → APIs & Services → Credentials → your OAuth **Web** client → **Authorized JavaScript origins** → add your Vercel URL. Google sign-in only works from origins listed there; it can take a few minutes to apply.
3. Open the Vercel URL → **Sign in with Google** → upload a resume → check matches.

## Updating
Push to `main`: Render rebuilds the backend and Vercel rebuilds the frontend.

## Known limits
- **Cold starts:** the free backend sleeps after 15 idle minutes; the first request then takes about a minute. Open the site a minute before a demo.
- **Uploaded files aren't kept:** resumes are written to the container's disk, which Render wipes on restart. The parsed text and skills are in Postgres, so matching keeps working.
- **One shared rate limit bucket is possible** if the proxy hop count changes; `TRUST_PROXY=2` matches Vercel → Render today.
- `vercel.json` at the repo root (multi-service config) is not used by this setup; the Vercel project uses `frontend/` as its root.
