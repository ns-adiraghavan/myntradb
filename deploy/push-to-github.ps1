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

$sec = Read-Host "GitHub PAT for $REPO (Contents + Workflows: read & write)" -AsSecureString
$TOKEN = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec))
if ([string]::IsNullOrWhiteSpace($TOKEN)) { Write-Host "ERROR: no token entered." -ForegroundColor Red; return }

[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$HEADERS = @{ Authorization = "token $TOKEN"; Accept = "application/vnd.github.v3+json"; "User-Agent" = "ns-uploader" }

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

$created = 0; $updated = 0; $skipped = 0; $failed = 0
foreach ($f in $files) {
    $apiPath = $f.FullName.Substring($ROOT.Length).TrimStart('\') -replace '\\','/'
    $url     = "https://api.github.com/repos/$REPO/contents/$apiPath"
    try   { $remote = Invoke-RestMethod -Uri "$url`?ref=$BRANCH" -Headers $HEADERS -Method Get -ErrorAction Stop; $sha = $remote.sha }
    catch { $sha = $null }

    if ($sha -and ($sha -eq (Get-GitBlobSha $f.FullName))) {
        $skipped++; Write-Host ("{0,-8} {1}" -f "SKIP", $apiPath) -ForegroundColor DarkGray; continue
    }
    # Live data (published versions, logins, tab visibility) is owned by the Admin panel and the Action once it exists
    # on GitHub: only seed it, never overwrite it with this folder's starter copies.
    if ($sha -and ($apiPath -like 'public/data/*' -or $apiPath -like 'data/*')) {
        $skipped++; Write-Host ("{0,-8} {1}" -f "KEEP", "$apiPath (live data on GitHub left as is)") -ForegroundColor DarkYellow; continue
    }
    $b64  = [Convert]::ToBase64String([System.IO.File]::ReadAllBytes($f.FullName))
    $body = @{ message = "sync: $apiPath"; content = $b64; branch = $BRANCH }
    if ($sha) { $body.sha = $sha }
    try {
        Invoke-RestMethod -Uri $url -Headers $HEADERS -Method Put -Body (ConvertTo-Json $body -Depth 5) -ContentType "application/json" | Out-Null
        if ($sha) { $updated++; Write-Host ("{0,-8} {1}" -f "UPDATED", $apiPath) -ForegroundColor Cyan }
        else      { $created++; Write-Host ("{0,-8} {1}" -f "CREATED", $apiPath) -ForegroundColor Green }
    } catch {
        $failed++; Write-Host ("FAIL     {0} - {1}" -f $apiPath, $_.Exception.Message) -ForegroundColor Red
    }
}
$TOKEN = $null
Write-Host ("`nDone.  created={0}  updated={1}  skipped={2}  failed={3}" -f $created,$updated,$skipped,$failed) -ForegroundColor Green
Write-Host "Vercel redeploys on push to $BRANCH. Revoke the token now." -ForegroundColor Green
