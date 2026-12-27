# Hosting Glyder IDE for Free (Zero Credit Card)

## Why AI Studio asks for billing
AI Studio's built-in **Publish / Deploy** button deploys to **Google Cloud Run**, which always requires linking a Google Cloud Billing account (even when usage stays inside the free tier). Code changes inside this app cannot turn off Google Cloud's billing prompt.

## How to host Glyder 100% free (no card required)

Glyder automatically switches to its built-in **browser engine** on static hosts — so zero backend server is needed.

### Option 1: Push to GitHub → Vercel / Netlify / Cloudflare Pages (Recommended — 2 minutes, no card)
1. Click the **GitHub** button in AI Studio to push this project to a new GitHub repo.
2. Import that repo into any of these free hosts (no credit card required):
   - **Vercel** (`vercel.com`) — already configured via `vercel.json`
   - **Netlify** (`app.netlify.com`) — already configured via `netlify.toml`
   - **Cloudflare Pages / Workers** (`pages.cloudflare.com`) — already configured via `wrangler.jsonc` (Build command: `npm run build`, Output directory: `dist`)
3. You get a free live HTTPS link with auto-updates on every push.

### Option 2: GitHub Pages (100% inside GitHub)
1. After pushing to GitHub, open **Settings → Pages → Source: GitHub Actions**.
2. The included workflow (`.github/workflows/deploy-free-pages.yml`) automatically builds and hosts Glyder for free.

### Option 3: Windows Desktop App (.exe) via GitHub Actions (free)
1. After pushing to GitHub, open the **Actions** tab.
2. Run **Build Glyder Windows EXE** (`.github/workflows/build-windows-exe.yml`).
3. Download **`Glyder-1.0.0-nsis.exe`** (installer) and **`Glyder-1.0.0-portable.exe`** from the workflow artifacts.

### Option 4: Instant Local Hosting (Netlify Drop)
1. Run `npm run build` locally to create `dist/`.
2. Drag and drop `dist/` onto https://app.netlify.com/drop — live free HTTPS link in 30 seconds.
