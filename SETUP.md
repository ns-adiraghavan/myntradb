# Myntra Seller Pool Dashboard - setup

## 1. Push to GitHub (Windows, no Git needed)
1. Create a fine-grained PAT for `ns-adiraghavan/myntradb` (Contents: read & write, Actions: read, Workflows: read & write).
2. In PowerShell from this folder: `$env:GH_TOKEN="<token>"; .\deploy\push-to-github.ps1`
3. Revoke that token afterwards. Import the repo in Vercel (framework: Vite) for testing.

## 2. Settings
- Repo > Settings > Actions > General: Workflow permissions = **Read and write**.
- Edit `src/config.ts` only if the owner/repo differs.
- First logins (change them from Admin panel > Users, then delete the seeds):
  `ajio@netscribes.com` / `Ajio@2026` (admin), `ajioclient@netscribes.com` / `AjioClient@2026` (client).
  These are deliberately the same logins as the AJIO dashboard (copied `users.json`); rename them from Admin panel > Users when ready.
- The repo starts with no seller data: log in as admin and upload the first Myntra workbook (same format as AJIO; `AJIO inventory` / `Existing on AJIO` headers are also accepted).

## 3. Weekly refresh
Admin panel > GitHub connection (paste PAT once) > Refresh data > drop the new workbook > Publish. The Action rebuilds data in ~1-2 min.
The workbook is cumulative: the newest file replaces the dataset. Rows are matched by `Seller ID + brand`; Version history shows the cell-level changes.
Versions older than 90 days are pruned (the live one is never pruned). Restore = Version history > Restore this version.

## 4. Production on nginx / EC2
- `npm ci && npm run build`, copy `dist/*` to `/var/www/myntra`, use `deploy/nginx.conf` (set the real subdomain, add TLS).
- Optional auto-sync: add repo secrets `EC2_HOST`, `EC2_USER`, `EC2_SSH_KEY`, `EC2_TARGET_DIR` (=/var/www/myntra); the Action rsyncs `public/data` to `$EC2_TARGET_DIR/data/`.

## 5. Security - read this
Login is client-side (demo grade). `users.json` (password hashes) and `pii.json` (seller phone/email) are static files; anyone who knows the URL can fetch them. Before sharing outside Netscribes: put nginx `auth_request` / basic auth in front of `/data/pii.json` and `/data/users.json`, or move auth to a small FastAPI service. Keep the GitHub repo private. The PAT lives in the admin's browser localStorage.
