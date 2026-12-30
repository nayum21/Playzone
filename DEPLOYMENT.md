# PlayZone Production Deployment Guide

Deploy the **Backend + PostgreSQL** on **Render** (or **Railway**) and the **Frontend** on **Vercel**.

---

## 1. Deploy Backend + PostgreSQL on Render

### Option A — One-Click Blueprint (`render.yaml`)
1. Push this repo to GitHub/GitLab.
2. In Render Dashboard → **New** → **Blueprint** → select your repo.
3. Render reads [render.yaml](./render.yaml) and provisions:
   - `playzone-db` (managed PostgreSQL)
   - `playzone-api` (Node web service from `/server`)
4. Set the two `sync: false` secrets:
   - `FRONTEND_URL` → your Vercel URL (e.g. `https://playzone.vercel.app`)
   - `FAST2SMS_API_KEY` (or switch `SMS_PROVIDER=msg91` and set `MSG91_AUTH_KEY` + `MSG91_TEMPLATE_ID`)

### Option B — Manual Render / Railway Service
- **Root Directory:** `server`
- **Build Command:** `npm install`
- **Start Command:** `npm start` *(uses `server/Procfile` → `web: node index.js` on Railway)*
- **Health Check Path:** `/api/health`
- **Required Env Vars:**
  - `NODE_ENV=production`
  - `DATABASE_URL=<postgres connection string>`
  - `PG_SSL=true`
  - `PG_SSL_REJECT_UNAUTHORIZED=false`
  - `JWT_SECRET=<strong 32+ char random string>`
  - `FRONTEND_URL=https://your-app.vercel.app`
  - `SMS_PROVIDER=fast2sms` + `FAST2SMS_API_KEY=...` *(or `msg91` + `MSG91_AUTH_KEY` + `MSG91_TEMPLATE_ID`)*
  - `ENABLE_DEMO_TOPUP=false`

### Apply Database Schema (One-Time)
From the Render/Railway Shell (inside `server/`):
```bash
npm run db:init
```
Promote your account to admin:
```bash
npm run make-admin 8602570921
```

---

## 2. Deploy Frontend on Vercel

1. In Vercel Dashboard → **Add New Project** → import this repo.
2. Configure:
   - **Framework Preset:** `Vite`
   - **Root Directory:** `client`
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
3. Environment Variables:
   - `VITE_API_URL=https://playzone-api.onrender.com` *(your backend URL, no trailing slash)*
4. Deploy! [client/vercel.json](./client/vercel.json) handles SPA rewrites so `/admin` refreshes cleanly without 404s.

---

## 3. Connect CORS
Copy your final Vercel URL (e.g. `https://playzone.vercel.app`) into `FRONTEND_URL` on Render/Railway and redeploy the backend. Multiple origins are supported comma-separated:
```text
FRONTEND_URL=https://playzone.vercel.app,https://*.vercel.app
```
