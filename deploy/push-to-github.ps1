# Push this folder to GitHub via the Contents API (no Git needed).
# Run it either way:
#   a) paste this whole file into PowerShell from the repo root (avoids the execution-policy block), or
#   b) powershell -ExecutionPolicy Bypass -File .\deploy\push-to-github.ps1
# The token is typed at a prompt and never written to disk.

$REPO   = "ns-adiraghavan/myntradb"
$BRANCH = "main"
$ROOT   = (Get-Location).Path

if (-not (Test-Path (Join-Path $ROOT 'package.json'))) {
    $hit = Get-ChildItem -Path $ROOT -Recurse -File -Filter 'package.json' -Force |
        Where-Object { $_.FullName -notlike '*\node_modules\*' } | Select-Object -First 1
    if ($hit) { $ROOT = $hit.Directory.FullName; Write-Host "Using project root: $ROOT" -ForegroundColor Yellow }
    else { Write-Host "ERROR: package.json not found. cd into the myntradb folder first." -ForegroundColor Red; return }
}

$DRY = [bool]$env:DRY_RUN   # $env:DRY_RUN=1 lists what would be pushed, without a token (public repo only)
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$HEADERS = @{ Accept = "application/vnd.github.v3+json"; "User-Agent" = "ns-uploader" }
if (-not $DRY) {
    $sec = Read-Host "GitHub PAT for $REPO (Contents + Workflows: read & write)" -AsSecureString
    $TOKEN = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec))
    if ([string]::IsNullOrWhiteSpace($TOKEN)) { Write-Host "ERROR: no token entered." -ForegroundColor Red; return }
    $HEADERS.Authorization = "token $TOKEN"
}
# Git blob SHA of a local file = sha1("blob <len>\0" + bytes), same as GitHub stores.
function Get-GitBlobSha([string]$path) {
    $bytes  = [System.IO.File]::ReadAllBytes($path)
    $header = [System.Text.Encoding]::ASCII.GetBytes("blob $($bytes.Length)`0")
    $all    = New-Object byte[] ($header.Length + $bytes.Length)
    [Array]::Copy($header, 0, $all, 0, $header.Length)
    [Array]::Copy($bytes, 0, $all, $header.Length, $bytes.Length)
    $sha1 = [System.Security.Cryptography.SHA1]::Create()
    (($sha1.ComputeHash($all)) | ForEach-Object { $_.ToString("x2") }) -join ""
}

$files = Get-ChildItem -Path $ROOT -Recurse -File -Force | Where-Object {
    $p = $_.FullName
    ($p -notlike '*\node_modules\*') -and ($p -notlike '*\dist\*') -and ($p -notlike '*\.git\*') -and
    ($p -notlike '*\__pycache__\*') -and ($_.Extension -ne '.zip') -and ($_.Extension -ne '.tsbuildinfo') -and ($_.Name -ne '.env')
}

# All changes go up as ONE commit: the branch moves only when everything is uploaded, so the site and the data
# refresh never run on half-updated code. If anything fails, GitHub is left exactly as it was.
$API = "https://api.github.com/repos/$REPO"
function Send-Api([string]$method, [string]$path, $body) {
    Invoke-RestMethod -Uri "$API/$path" -Headers $HEADERS -Method $method -Body (ConvertTo-Json $body -Depth 6) -ContentType "application/json" -ErrorAction Stop
}
try {
    $head = (Invoke-RestMethod -Uri "$API/git/ref/heads/$BRANCH" -Headers $HEADERS -ErrorAction Stop).object.sha
    $baseTree = (Invoke-RestMethod -Uri "$API/git/commits/$head" -Headers $HEADERS -ErrorAction Stop).tree.sha
    $list = Invoke-RestMethod -Uri "$API/git/trees/$baseTree`?recursive=1" -Headers $HEADERS -ErrorAction Stop
    if ($list.truncated) { throw "The repository listing is incomplete." }
    $remote = @{}; foreach ($e in $list.tree) { $remote[$e.path] = $e.sha }

    $entries = @(); $skipped = 0
    foreach ($f in $files) {
        $apiPath = $f.FullName.Substring($ROOT.Length).TrimStart('\') -replace '\\','/'
        $sha = $remote[$apiPath]
        if ($sha -and ($sha -eq (Get-GitBlobSha $f.FullName))) { $skipped++; continue }
        # Live data (published versions, logins, tab visibility) is owned by the Admin panel and the Action once it exists
        # on GitHub: only seed it, never overwrite it with this folder's starter copies.
        if ($sha -and ($apiPath -like 'public/data/*' -or $apiPath -like 'data/*')) {
            Write-Host ("{0,-8} {1}" -f "KEEP", "$apiPath (live data on GitHub left as is)") -ForegroundColor DarkYellow; continue
        }
        if ($sha) { $what = "UPDATE" } else { $what = "CREATE" }
        Write-Host ("{0,-8} {1}" -f $what, $apiPath) -ForegroundColor Cyan
        $blob = $null
        if (-not $DRY) { $blob = (Send-Api "Post" "git/blobs" @{ content = [Convert]::ToBase64String([System.IO.File]::ReadAllBytes($f.FullName)); encoding = "base64" }).sha }
        $entries += @{ path = $apiPath; mode = "100644"; type = "blob"; sha = $blob }
    }
    if (-not $entries.Count) { Write-Host "Nothing to push: GitHub is up to date." -ForegroundColor Green; return }
    if ($DRY) { Write-Host "`nDry run: $($entries.Count) file(s) would be pushed, $skipped unchanged. Nothing was sent." -ForegroundColor Green; return }

    $tree = (Send-Api "Post" "git/trees" @{ base_tree = $baseTree; tree = @($entries) }).sha
    $commit = (Send-Api "Post" "git/commits" @{ message = "sync: $($entries.Count) files"; tree = $tree; parents = @($head) }).sha
    Send-Api "Patch" "git/refs/heads/$BRANCH" @{ sha = $commit; force = $false } | Out-Null
    Write-Host "`nDone. Pushed $($entries.Count) file(s) as commit $($commit.Substring(0,7)); $skipped unchanged." -ForegroundColor Green
    Write-Host "Vercel redeploys on push to $BRANCH. Revoke the token now." -ForegroundColor Green
} catch {
    Write-Host "`nFAILED, nothing was changed on ${BRANCH}: $($_.Exception.Message)" -ForegroundColor Red
} finally { $TOKEN = $null; $HEADERS.Remove("Authorization") }
