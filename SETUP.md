# Myntra Seller Pool Dashboard - setup

## 1. Push to GitHub (Windows, no Git needed)
1. Create a fine-grained PAT for `ns-adiraghavan/myntradb` (Contents: read & write, Actions: read, Workflows: read & write).
2. In PowerShell from this folder: `$env:GH_TOKEN="<token>"; .\deploy\push-to-github.ps1`
3. Revoke that token afterwards. Import the repo in Vercel (framework: Vite) for testing.

## 2. Settings
- Repo > Settings > Actions > General: Workflow permissions = **Read and write**.
- Edit `src/config.ts` only if the owner/repo differs.
- First logins (change them from Admin panel > Users, then delete the seeds):
  `myntra@netscribes.com` / `Myntra@2026` (admin), `myntraclient@netscribes.com` / `MyntraClient@2026` (client).
- The repo starts with no seller data: log in as admin and upload the first Myntra workbook (same format as AJIO; `AJIO inventory` / `Existing on AJIO` headers are also accepted).

## 3. Weekly refresh
Admin panel > GitHub connection (paste PAT once) > Refresh data > drop the file(s) > Publish. The Action rebuilds data in ~1-2 min.
Two files, each optional on its own (the one not uploaded is kept from the live version):
1. **Seller Pool Master** (`Myntra x Netscribes_Seller_Pool_Master.xlsx`): tab `RAW - Seller Pool Tracker` (ID column `Myntra-Netscribes Seller ID`), `Interested Calendar Sheet`, `Lead Group Info`, and `Sort`.
   The `Sort` tab's *Latest Call Disposition* and *Not Interested Reasons* are the classification for every seller called up to the latest date in its pasted tracker block (the cut-off). A seller with a dispositioned tracker call after the cut-off uses that call, except that a Sort "Not Interested" stays when the newer calls are only RNR / not reachable / disconnected / wrong number / not interested. NI sellers without a Sort reason show "Reason pending". Keep the Sort tab refreshed to the latest call date (the upload page warns when it is behind).
2. **AT status bifurcation** (`Myntra_AT_Status_Bifurcation.xlsx`, Sheet1): the seller pool (`Internal Seller ID`, Group, Attempted / Not Attempted, targeted ATs). With it, sellers not yet called appear as *Not attempted*; without it, the pool comes from the master's `Lead Group Info`.
   Attempted is always decided by the tracker (a call exists); disagreements with the AT file's Status column are listed in Data quality, and the upload page shows a reconciliation before publishing.

BU-AT categories: `src/lib/bu_at.json` maps each targeted AT to a BU category (recovered from the 16 Dec client deck; check with `python scripts/test_bu_at.py <that AT file>`). An AT not in the map shows as "Not mapped" on the Outreach tab until it is added there.

File reconciliation: Admin panel > Data quality opens with a summary of how the AT file and the master agree in the live data (status vs calls, sellers missing from the AT file, lead groups). Each item under it lists every seller concerned.

Client deck: Admin panel > Client deck downloads the client PowerPoint filled with the live figures (whole project to date, filters ignored). Set the as-of date and the team additions first; they are not in the workbook. Price range comes from the tracker's `ASP` column, then the `Daywise Registration Done` tab; AT bucket from that tab, else from the AT file. The design lives in `public/deck/client-deck-template.pptx` (a public file, so it holds no figures); to change it, run `python scripts/make_deck_template.py <deck.pptx>`.

IRIS: "IRIS Done" in Call Disposition or the Phase 2 status. IRIS sellers count as Interested; the Overview shows *Interested for Onboarding* (interested, IRIS not done) and *IRIS Done* separately.
The workbook is cumulative: the newest file replaces the dataset. One seller = one Seller ID (latest call wins); Version history shows the cell-level changes.
Versions older than 90 days are pruned (the live one is never pruned). Restore = Version history > Restore this version.

## 4. Production on nginx / EC2
- `npm ci && npm run build`, copy `dist/*` to `/var/www/myntra`, use `deploy/nginx.conf` (set the real subdomain, add TLS).
- Optional auto-sync: add repo secrets `EC2_HOST`, `EC2_USER`, `EC2_SSH_KEY`, `EC2_TARGET_DIR` (=/var/www/myntra); the Action rsyncs `public/data` to `$EC2_TARGET_DIR/data/`.

## 5. Security - read this
Login is client-side (demo grade). `users.json` (password hashes) and `pii.json` (seller phone/email) are static files; anyone who knows the URL can fetch them. Before sharing outside Netscribes: put nginx `auth_request` / basic auth in front of `/data/pii.json` and `/data/users.json`, or move auth to a small FastAPI service. Keep the GitHub repo private. The PAT lives in the admin's browser localStorage.
