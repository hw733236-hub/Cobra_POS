# Step 4 (optional): make Cobra POS usable from phones and tablets on the same Wi-Fi.
#
# What it does
#   1. installs mkcert (via winget) if it is missing
#   2. creates a local root CA, issues a certificate for the domain + the LAN IP
#   3. adds a 443 vhost in Laragon (Apache terminates TLS, Node keeps running on HTTP)
#   4. publishes the root CA at http://<lan-ip>:<port>/rootCA.crt for the phone
#   5. opens the firewall for 80 / 443 from the local network only
#
# Everything is safe to run again: it rewrites the same files instead of adding more.

param(
  [string]$Domain = 'cobra_pos.test',
  [int]$Port = 3000,
  [string]$LaragonRoot = '',
  [switch]$NoFirewall,
  [switch]$SkipElevation
)

$ErrorActionPreference = 'Stop'

# ---------------------------------------------------------------- helpers
function Write-Step([string]$Text) {
  Write-Host ''
  Write-Host "== $Text" -ForegroundColor Cyan
}
function Write-Ok([string]$Text) { Write-Host "   $Text" -ForegroundColor Green }
function Write-Warn([string]$Text) { Write-Host "   $Text" -ForegroundColor Yellow }

function Test-Admin {
  $id = [Security.Principal.WindowsIdentity]::GetCurrent()
  (New-Object Security.Principal.WindowsPrincipal($id)).IsInRole(
    [Security.Principal.WindowsBuiltInRole]::Administrator)
}

if (-not (Test-Admin) -and -not $SkipElevation) {
  Write-Host 'Asking for administrator rights (needed for certificates and the firewall)...'
  $args = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', "`"$PSCommandPath`"",
            '-Domain', $Domain, '-Port', $Port)
  if ($LaragonRoot) { $args += @('-LaragonRoot', "`"$LaragonRoot`"") }
  if ($NoFirewall) { $args += '-NoFirewall' }
  Start-Process powershell -Verb RunAs -ArgumentList $args
  exit
}

if (-not $LaragonRoot) {
  $LaragonRoot = if ($env:LARAGON_ROOT) { $env:LARAGON_ROOT } else { 'C:\laragon' }
}

$script:AppDir = (Resolve-Path (Join-Path $PSScriptRoot '..\..\..')).Path

function Find-Mkcert {
  $candidates = @(
    (Join-Path $env:LOCALAPPDATA 'Microsoft\WinGet\Links\mkcert.exe')
  ) + @(
    Get-ChildItem (Join-Path $env:LOCALAPPDATA 'Microsoft\WinGet\Packages\FiloSottile.mkcert*') `
      -Recurse -Filter 'mkcert.exe' -ErrorAction SilentlyContinue |
      Select-Object -ExpandProperty FullName
  )
  $onPath = Get-Command mkcert -ErrorAction SilentlyContinue
  if ($onPath) { $candidates += $onPath.Source }
  foreach ($c in $candidates) { if ($c -and (Test-Path $c)) { return $c } }
  return $null
}

function Get-LanIp {
  $cfg = Get-NetIPConfiguration -ErrorAction SilentlyContinue |
    Where-Object { $_.IPv4DefaultGateway -and $_.NetAdapter.Status -eq 'Up' } |
    Select-Object -First 1
  if ($cfg) { return $cfg.IPv4Address.IPAddress }
  $fallback = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
    Where-Object { $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*' } |
    Select-Object -First 1
  if ($fallback) { return $fallback.IPAddress }
  return $null
}

function Find-FreePort([int]$Start) {
  for ($p = $Start; $p -lt ($Start + 40); $p++) {
    if (-not (Get-NetTCPConnection -State Listen -LocalPort $p -ErrorAction SilentlyContinue)) { return $p }
  }
  return $null
}

function Find-ApacheRoot {
  $running = Get-CimInstance Win32_Process -Filter "Name='httpd.exe'" -ErrorAction SilentlyContinue |
    Select-Object -First 1
  if ($running -and $running.CommandLine -match '-d\s+"?([^"]+)"?') {
    $candidate = $matches[1].Trim('"').TrimEnd('\')
    if (Test-Path (Join-Path $candidate 'conf\httpd.conf')) { return $candidate }
  }
  # ...\conf\original\httpd.conf is Apache's own backup: only take the live one.
  $found = Get-ChildItem (Join-Path $LaragonRoot 'bin\apache') -Recurse -Filter 'httpd.conf' `
    -ErrorAction SilentlyContinue | Where-Object { $_.Directory.Name -eq 'conf' } |
    Sort-Object FullName -Descending | Select-Object -First 1
  if ($found) { return $found.Directory.Parent.FullName }
  return $null
}

$sitesDir = Join-Path $LaragonRoot 'etc\apache2\sites-enabled'
if (-not (Test-Path $sitesDir)) {
  Write-Host "Laragon was not found at $LaragonRoot." -ForegroundColor Red
  Write-Host 'Install Laragon first, or run this with -LaragonRoot "D:\laragon".'
  exit 1
}

$apacheRoot = Find-ApacheRoot
if (-not $apacheRoot) {
  Write-Host 'Apache was not found under bin\apache - start Laragon once, then run this again.' -ForegroundColor Red
  exit 1
}
$httpdExe = Join-Path $apacheRoot 'bin\httpd.exe'
$httpdConf = Join-Path $apacheRoot 'conf\httpd.conf'

# ---------------------------------------------------------------- 1. mkcert
Write-Step '1/5 Local certificate authority'
$mkcert = Find-Mkcert
if (-not $mkcert) {
  Write-Warn 'mkcert is not installed.'
  $winget = Get-Command winget -ErrorAction SilentlyContinue
  if (-not $winget) {
    Write-Host '   Install mkcert by hand: https://github.com/FiloSottile/mkcert/releases' -ForegroundColor Red
    Write-Host '   (take mkcert-*-windows-amd64.exe, rename it to mkcert.exe, put it in C:\Windows)' -ForegroundColor Red
    exit 1
  }
  & winget install --id FiloSottile.mkcert -e --accept-package-agreements --accept-source-agreements --disable-interactivity | Out-Null
  $mkcert = Find-Mkcert
  if (-not $mkcert) {
    Write-Host '   mkcert could not be installed automatically. Install it and run this again.' -ForegroundColor Red
    exit 1
  }
}
Write-Ok "mkcert: $mkcert"

# Keep the CA next to Laragon's other certificates, so it survives profile changes.
$env:CAROOT = Join-Path $LaragonRoot 'etc\ssl\mkcert'
if (-not (Test-Path $env:CAROOT)) { New-Item -ItemType Directory -Path $env:CAROOT | Out-Null }

$trusted = Get-ChildItem Cert:\LocalMachine\Root, Cert:\CurrentUser\Root |
  Where-Object { $_.Subject -match 'mkcert' }
if (-not $trusted) {
  & $mkcert -install | Out-Null
  $trusted = Get-ChildItem Cert:\LocalMachine\Root, Cert:\CurrentUser\Root |
    Where-Object { $_.Subject -match 'mkcert' }
}
if ($trusted) { Write-Ok 'root CA is trusted on this PC' }
else { Write-Warn 'root CA was created but is not trusted yet' }

# ---------------------------------------------------------------- 2. certificate
Write-Step '2/5 Certificate for the domain and the Wi-Fi address'
$lanIp = Get-LanIp
if (-not $lanIp) {
  Write-Host '   Could not detect a LAN address. Connect to Wi-Fi and run this again.' -ForegroundColor Red
  exit 1
}
Write-Ok "this computer on the network: $lanIp"

$certDir = Join-Path $LaragonRoot "etc\ssl\$Domain"
if (-not (Test-Path $certDir)) { New-Item -ItemType Directory -Path $certDir | Out-Null }
$certFile = Join-Path $certDir "$Domain.crt"
$keyFile = Join-Path $certDir "$Domain.key"

& $mkcert -cert-file $certFile -key-file $keyFile $Domain 'localhost' '127.0.0.1' $lanIp | Out-Null
if (-not ((Test-Path $certFile) -and (Test-Path $keyFile))) {
  Write-Host '   Certificate could not be created.' -ForegroundColor Red
  exit 1
}
Write-Ok "certificate written to $certDir"

# ---------------------------------------------------------------- 3. vhosts
Write-Step '3/5 Apache vhosts (80 + 443)'
$proxyBlock = @"
    ProxyPreserveHost On
    ProxyPass        / http://127.0.0.1:$Port/
    ProxyPassReverse / http://127.0.0.1:$Port/
"@

$conf = @"
# Cobra POS  - reverse proxy to the Node process on port $Port.
# Written by 4-mobile-https.ps1 - safe to run again.
<VirtualHost *:80>
    ServerName $Domain
$proxyBlock
</VirtualHost>

# HTTPS for phones: the certificate covers $Domain and $lanIp.
<VirtualHost *:443>
    ServerName $Domain
    ServerAlias $lanIp
    SSLEngine on
    SSLCertificateFile    "$($certFile -replace '\\', '/')"
    SSLCertificateKeyFile "$($keyFile -replace '\\', '/')"
$proxyBlock
</VirtualHost>
"@
Set-Content -LiteralPath (Join-Path $sitesDir "000-$Domain.conf") -Value $conf -Encoding ASCII
Write-Ok "sites-enabled\000-$Domain.conf"

# Serve the root CA so the phone can download it over plain HTTP.
$caDir = Join-Path $LaragonRoot 'www\cobra-ca'
if (-not (Test-Path $caDir)) { New-Item -ItemType Directory -Path $caDir | Out-Null }
Copy-Item (Join-Path $env:CAROOT 'rootCA.pem') (Join-Path $caDir 'rootCA.crt') -Force
Copy-Item (Join-Path $env:CAROOT 'rootCA.pem') (Join-Path $caDir 'rootCA.pem') -Force

$caPort = $null
$caConfPath = Join-Path $sitesDir '002-cobra-ca.conf'
if (Test-Path $caConfPath) {
  $previous = Get-Content -LiteralPath $caConfPath -Raw
  if ($previous -match '(?m)^Listen\s+(\d+)\s*$') { $caPort = [int]$matches[1] }
}
if (-not $caPort) { $caPort = Find-FreePort 8099 }
if ($caPort) {
  $caConf = @"
# Serves the local root CA so phones on the same Wi-Fi can install it:
#   http://$lanIp`:$caPort/rootCA.crt
# Plain HTTP on a spare port on purpose: before the CA is trusted, HTTPS would
# only show an error page. Port 80 stays with the project that already uses it.
Listen $caPort

<VirtualHost *:$caPort>
    DocumentRoot "$($caDir -replace '\\', '/')"
    <Directory "$($caDir -replace '\\', '/')">
        Options -Indexes
        AllowOverride None
        Require all granted
    </Directory>
    <FilesMatch "\.(crt|pem)$">
        ForceType application/x-x509-ca-cert
        Header set Content-Disposition "attachment"
    </FilesMatch>
</VirtualHost>
"@
  Set-Content -LiteralPath (Join-Path $sitesDir '002-cobra-ca.conf') -Value $caConf -Encoding ASCII
  Write-Ok "root CA download on port $caPort"
} else {
  $caPort = $null
  Write-Warn 'no free port for the CA download page - copy rootCA.pem to the phone by hand'
}

# mod_proxy is required for both vhosts.
$text = Get-Content -LiteralPath $httpdConf -Raw
$patched = $text
foreach ($module in @('proxy_module', 'proxy_http_module')) {
  $patched = $patched -replace "(?m)^\s*#\s*(LoadModule\s+$module\b)", '$1'
}
if ($patched -ne $text) {
  Copy-Item $httpdConf "$httpdConf.cobra-backup" -Force
  Set-Content -LiteralPath $httpdConf -Value $patched -Encoding ASCII
  Write-Ok 'enabled mod_proxy / mod_proxy_http (backup: httpd.conf.cobra-backup)'
}

# Apache writes warnings (missing DocumentRoot and such) to stderr, which would
# terminate the script while $ErrorActionPreference is Stop.
$savedEap = $ErrorActionPreference
$ErrorActionPreference = 'Continue'
$probe = & $httpdExe -d "$apacheRoot" -t 2>&1
$probeCode = $LASTEXITCODE
$ErrorActionPreference = $savedEap
if ($probeCode -ne 0) {
  Write-Host ($probe | Out-String) -ForegroundColor DarkGray
  Write-Host '   Apache rejected the config - nothing was restarted.' -ForegroundColor Red
  exit 1
}
Write-Ok 'Apache config is valid'

# Laragon runs httpd as a plain process: stop it, start it again.
if (Get-Process httpd -ErrorAction SilentlyContinue) {
  Get-Process httpd -ErrorAction SilentlyContinue | Stop-Process -Force
  Start-Sleep -Seconds 2
}
Start-Process -FilePath $httpdExe -ArgumentList '-d', $apacheRoot -WindowStyle Hidden
Start-Sleep -Seconds 3
if (-not (Get-Process httpd -ErrorAction SilentlyContinue)) {
  Write-Host '   Apache did not start. Check the log under logs\error_log.' -ForegroundColor Red
  exit 1
}
Write-Ok 'Apache restarted'

# ---------------------------------------------------------------- 4. firewall
Write-Step '4/5 Firewall'
if ($NoFirewall) {
  Write-Warn 'skipped (-NoFirewall)'
} else {
  $ruleName = 'Cobra POS (LAN 80/443)'
  $existing = Get-NetFirewallRule -DisplayName $ruleName -ErrorAction SilentlyContinue
  if (-not $existing) {
    New-NetFirewallRule -DisplayName $ruleName -Direction Inbound -Action Allow -Protocol TCP `
      -LocalPort 80, 443 -Profile Any -RemoteAddress LocalSubnet `
      -Description 'Cobra POS reachable from phones on the same Wi-Fi' | Out-Null
    Write-Ok "added firewall rule '$ruleName' (local network only)"
  } else {
    Write-Ok "firewall rule '$ruleName' already exists"
  }
  $caRule = 'Cobra POS (CA download)'
  if ($caPort -and -not (Get-NetFirewallRule -DisplayName $caRule -ErrorAction SilentlyContinue)) {
    New-NetFirewallRule -DisplayName $caRule -Direction Inbound -Action Allow -Protocol TCP `
      -LocalPort $caPort -Profile Any -RemoteAddress LocalSubnet `
      -Description 'Serves the local root CA to phones' | Out-Null
    Write-Ok "added firewall rule '$caRule'"
  }
}

# ---------------------------------------------------------------- 5. checks
Write-Step '5/5 Checks'
$checks = @(
  @{ Url = "http://$Domain/"; Name = 'domain over http' },
  @{ Url = "https://$Domain/"; Name = 'domain over https' },
  @{ Url = "https://$lanIp/"; Name = 'Wi-Fi address over https' }
)
if ($caPort) { $checks += @{ Url = "http://$lanIp`:$caPort/rootCA.crt"; Name = 'root CA download' } }
foreach ($c in $checks) {
  try {
    $r = Invoke-WebRequest -Uri $c.Url -UseBasicParsing -TimeoutSec 15
    Write-Ok ("{0,-24} {1}  ({2})" -f $c.Name, $r.StatusCode, $c.Url)
  } catch {
    Write-Warn ("{0,-24} failed  ({1})" -f $c.Name, $c.Url)
  }
}

Write-Host ''
Write-Host 'On the phone (same Wi-Fi):' -ForegroundColor Cyan
if ($caPort) { Write-Host "  1. open  http://$lanIp`:$caPort/rootCA.crt  and install the certificate" }
else { Write-Host '  1. copy rootCA.pem to the phone and install it as a CA certificate' }
Write-Host "  2. open  https://$lanIp/  and log in"
Write-Host '  3. iOS: Settings > General > VPN & Device Management (install), then'
Write-Host '     Settings > General > About > Certificate Trust Settings (turn it on)'
Write-Host '  4. Android: Settings > Security > Encryption & credentials > Install a certificate > CA certificate'
Write-Host ''
Write-Host "This PC keeps using https://$Domain/" -ForegroundColor Cyan