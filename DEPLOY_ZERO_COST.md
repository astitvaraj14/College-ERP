# Zero-Cost Always-Available Deployment Guide (DBIT ERP PWA)

Deploy the entire **Autonomous DBIT ERP** at **$0/month** so any Student, Teacher, or Admin can open and install it on **Web, Android, and iOS**.

---

## 1. Push Project to GitHub
Your `.gitignore` is already configured to exclude `venv/`, `node_modules/`, `backend/db.sqlite3`, `backend/media/`, and `.env`.

```bash
git init
git add .
git commit -m "Initial commit: Autonomous DBIT ERP PWA"
git branch -M main
git remote add origin https://github.com/astitvaraj14/College-ERP.git
git push -u origin main
```

---

## 2. Create a Forever-Free PostgreSQL Database (Neon)
*(Use Neon or Supabase instead of Render Free Postgres, because Render Free Postgres expires after 30 days.)*
1. Create a free account at **neon.tech** -> **New Project**.
2. Copy the PostgreSQL connection string (`postgresql://...`), which is your `DATABASE_URL`.

---

## 3. Deploy Backend on Render (Free Tier)
1. Sign in at **render.com** -> **New +** -> **Blueprint** (or **Web Service**) and select your GitHub repo.
2. `render.yaml` automatically uses:
   - **Root Directory:** `backend`
   - **Health Check:** `/api/health/`
   - **Build Command:** `pip install -r requirements.txt && python manage.py collectstatic --noinput && python manage.py migrate`
   - **Start Command:** `gunicorn config.wsgi:application --bind 0.0.0.0:$PORT --workers 2 --timeout 120`
3. Set the prompted Environment Variables:
   - `DATABASE_URL`: your Neon PostgreSQL connection string
   - `CORS_ALLOWED_ORIGINS`: your Vercel/Netlify URL (you can set `https://placeholder.vercel.app` now and update it right after Step 4)
4. Copy your live backend URL, e.g. `https://autonomous-dbit-backend.onrender.com`.

---

## 4. Deploy Frontend PWA on Vercel (Free Tier)
1. Sign in at **vercel.com** -> **Add New Project** -> import the same GitHub repo.
2. Set:
   - **Root Directory:** `frontend`
   - **Framework Preset:** Vite
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
3. Add Environment Variable:
   - `VITE_API_URL` = `https://autonomous-dbit-backend.onrender.com/api`
4. Click **Deploy** and copy your live frontend URL (e.g. `https://autonomous-dbit-erp.vercel.app`).
5. Go back to **Render -> Environment** and update `CORS_ALLOWED_ORIGINS` to that exact Vercel URL (without trailing `/`), then save.

---

## 5. Enable Auto Keep-Alive Every 14 Minutes ($0 Cost)
This repo includes [`.github/workflows/keep-alive.yml`](.github/workflows/keep-alive.yml), scheduled with `cron: '*/14 * * * *'`.

1. Open your GitHub repo -> **Settings** -> **Secrets and variables** -> **Actions** -> **Variables** -> **New repository variable**.
2. Name: `BACKEND_HEALTH_URL`
3. Value: `https://autonomous-dbit-backend.onrender.com/api/health/`
4. Click **Actions** tab -> **Keep Backend Awake (Every 14 Minutes)** -> **Run workflow** once to test.

> **Optional Zero-Drift Backup:** GitHub Actions scheduled crons can occasionally queue by a few minutes during peak hours. For strict 14-minute / 5-minute precision at $0, also add your `/api/health/` URL to **cron-job.org** or **uptimerobot.com** (both have free tiers).

---

## 6. Create Your Initial Admin / Developer Login on Live DB
In **Render -> Shell** (on your backend service):
```bash
python manage.py shell -c "
from erp.models import User
User.objects.create_user(usn='ADM001', gmail='admin@dbit.edu.in', password='ChangeMe123!', first_name='Exam', last_name='Coordinator', role='ADMIN', approval_status='APPROVED')
"
```

---

## 7. Install on Phones & Desktop (No App Store / Play Store Needed)
- **Android (Chrome):** Open `https://autonomous-dbit-erp.vercel.app` -> tap **Install app** (or `⋮` -> **Add to Home screen**).
- **iOS (Safari):** Open the link in **Safari** -> tap **Share** (`□↑`) -> **Add to Home Screen**.
- **Windows / macOS (Chrome / Edge):** Click the **Install** icon in the browser address bar.
