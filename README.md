# Site Pending Works

Minimal, single-page execution tracker for 57 site works across 13 construction disciplines, backed by Neon PostgreSQL and Google Cloud Storage.

## Local Setup

### 1. Backend (`server/`)
```bash
cd server
cp .env.example .env
# Fill in DATABASE_URL, JWT_SECRET, GCP_PROJECT_ID, GCS_BUCKET_NAME, and GCS credentials
npm install
```

Seed the database schema, 57 fixed tasks, and team logins:
```bash
# Option A: CLI flags (repeatable)
npm run seed -- --user "Ravi Kumar|ravi@site.com|StrongPass123" --user "Anita Rao|anita@site.com|StrongPass456"

# Option B: Environment variable
SEED_USERS="Ravi Kumar|ravi@site.com|StrongPass123;Anita Rao|anita@site.com|StrongPass456" npm run seed
```

Start the API server:
```bash
npm run dev
```

### 2. Frontend (`client/`)
```bash
cd client
cp .env.example .env
npm install
npm run dev
```

Open `http://localhost:5173`.

---

## Google Cloud Storage Bucket Setup
1. Create a GCS bucket (e.g. `site-pending-works-photos`).
2. Grant your service account `Storage Object Admin` (or `Storage Object Creator` + `Storage Object Viewer`) on the bucket.
3. For browser image rendering via `https://storage.googleapis.com/<bucket>/<object>`:
   - With **Uniform bucket-level access** (recommended): grant `allUsers` the `Storage Object Viewer` role on the bucket.
   - Or with fine-grained ACLs: set `GCS_MAKE_PUBLIC=true` in `server/.env`.

---

## Deployment

### Backend: Render
1. Create a new **Web Service** connected to this repository with **Root Directory** set to `server`.
2. **Build Command:** `npm install`
3. **Start Command:** `npm start`
4. Add environment variables in Render:
   - `DATABASE_URL` (Neon connection string with `?sslmode=require`)
   - `JWT_SECRET`
   - `CLIENT_ORIGIN` (your Vercel/Netlify URL, e.g., `https://site-works.vercel.app`)
   - `GCP_PROJECT_ID`
   - `GCS_BUCKET_NAME`
   - `GCS_CREDENTIALS_JSON` (paste the full single-line service account JSON)
5. Run the seed script once from Render Shell or locally against the Neon `DATABASE_URL`:
   `node src/seed-users.js --user "Site Engineer|engineer@site.com|YourPassword"`

### Backend: Google Cloud Run
1. Deploy from `server/` (with a Cloud Run service account that has GCS bucket write access):
   ```bash
   cd server
   gcloud run deploy site-pending-works-api \
     --source . \
     --region asia-south1 \
     --allow-unauthenticated \
     --set-env-vars "GCP_PROJECT_ID=...,GCS_BUCKET_NAME=...,CLIENT_ORIGIN=https://your-frontend.vercel.app" \
     --set-secrets "DATABASE_URL=DATABASE_URL:latest,JWT_SECRET=JWT_SECRET:latest"
   ```
   (Cloud Run uses Application Default Credentials automatically via the attached service account—no JSON key needed.)

### Frontend: Vercel
1. Import the repository and set **Root Directory** to `client`.
2. **Framework Preset:** `Vite`
3. **Build Command:** `npm run build`
4. **Output Directory:** `dist`
5. Set environment variable `VITE_API_BASE_URL` to your Render or Cloud Run API URL (no trailing slash).

### Frontend: Netlify
1. Connect the repository with **Base directory** set to `client`.
2. **Build command:** `npm run build`
3. **Publish directory:** `client/dist` (or `dist` depending on Netlify UI setting when base is `client`).
4. Set environment variable `VITE_API_BASE_URL` to your deployed backend URL.
