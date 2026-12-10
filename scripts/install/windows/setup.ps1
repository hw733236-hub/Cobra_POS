# Cobra POS  - one-shot installer for Windows 10 / 11
#
# Run 1-setup.cmd (it elevates this script, then walks through the four steps:
# checks -> .env -> database -> build). Safe to run twice.
#
[CmdletBinding()]
param(
  [string]$AppDir = '',
  [int]$Port = 3000,
  [string]$Domain = 'cobra_pos.test',
  [switch]$NoDomain,
  [switch]$Reseed
)

$ErrorActionPreference = 'Stop'
$NodeUrl = 'https://nodejs.org/en/download'

function Write-Step([string]$Text) {
  Write-Host ''
  Write-Host "== $Text" -ForegroundColor Cyan
}

function Write-Ok([string]$Text) { Write-Host "   $Text" -ForegroundColor Green }
function Write-Warn([string]$Text) { Write-Host "   $Text" -ForegroundColor Yellow }

function Test-Admin {
  $identity = [Security.Principal.WindowsIdentity]::GetCurrent()
  $principal = New-Object Security.Principal.WindowsPrincipal($identity)
  return $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
}

function New-Secret([int]$Bytes = 48) {
  $buffer = New-Object byte[] $Bytes
  $rng = [Security.Cryptography.RNGCryptoServiceProvider]::new()
  $rng.GetBytes($buffer)
  $rng.Dispose()
  return -join ($buffer | ForEach-Object { $_.ToString('x2') })
}

function Find-MysqlClient {
  $candidates = @()
  foreach ($root in @('C:\laragon\bin\mysql', 'C:\xampp\mysql', 'C:\wamp64\bin\mysql', 'C:\Program Files\MySQL', 'C:\Program Files (x86)\MySQL')) {
    if (Test-Path $root) {
      $candidates += Get-ChildItem $root -Recurse -Filter 'mysql.exe' -ErrorAction SilentlyContinue |
        Sort-Object FullName -Descending
    }
  }
  $onPath = Get-Command 'mysql.exe' -ErrorAction SilentlyContinue
  if ($onPath) { $candidates += $onPath }
  $first = $candidates | Select-Object -First 1
  if (-not $first) { return $null }
  if ($first.Source) { return $first.Source }
  return $first.FullName
}

# A shop install starts from an empty MySQL server, so create the database itself.
function Ensure-Database([string]$Url) {
  try { $uri = [Uri]$Url } catch { return }
  $dbName = $uri.AbsolutePath.Trim('/')
  if (-not $dbName) { return }

  $mysqlExe = Find-MysqlClient
  if (-not $mysqlExe) {
    Write-Warn "mysql.exe not found, so database '$dbName' was not created for you."
    Write-Warn 'Install the MySQL Client Programs (or Laragon / XAMPP), or create the database by hand, then run 1-setup.cmd again.'
    return
  }

  $userInfo = $uri.UserInfo
  $dbUser = $userInfo
  $dbPass = ''
  if ($userInfo.Contains(':')) {
    $dbUser = $userInfo.Split(':', 2)[0]
    $dbPass = [Uri]::UnescapeDataString($userInfo.Split(':', 2)[1])
  }
  $dbPort = if ($uri.Port -gt 0) { $uri.Port } else { 3306 }
  $sql = 'CREATE DATABASE IF NOT EXISTS `' + $dbName + '` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;'

  $oldPwd = $env:MYSQL_PWD
  if ($dbPass) { $env:MYSQL_PWD = $dbPass }
  try {
    $output = & $mysqlExe --host=$($uri.Host) --port=$dbPort --user=$dbUser --default-character-set=utf8mb4 --execute=$sql 2>&1
    if ($LASTEXITCODE -eq 0) {
      Write-Ok "database '$dbName' is ready"
    } else {
      Write-Warn "could not create database '$dbName':"
      Write-Host ($output | Select-Object -Last 5 | Out-String) -ForegroundColor DarkGray
      Write-Warn 'Create it manually in Laragon / phpMyAdmin, then run 1-setup.cmd again.'
    }
  } catch {
    Write-Warn "could not create database '$dbName': $($_.Exception.Message)"
  } finally {
    if ($dbPass) { $env:MYSQL_PWD = $oldPwd } else { Remove-Item Env:\MYSQL_PWD -ErrorAction SilentlyContinue }
  }
}

function Invoke-Npm([string]$Directory, [string]$Arguments, [string]$Label) {
  Write-Host "   $Label" -ForegroundColor DarkGray
  Push-Location $Directory
  try {
    $output = & cmd.exe /c "npm $Arguments 2>&1"
    $code = $LASTEXITCODE
  } finally {
    Pop-Location
  }
  if ($code -ne 0) {
    Write-Host ($output | Select-Object -Last 25 | Out-String) -ForegroundColor DarkGray
    throw "$Label failed (npm exited with $code). Scroll up for the npm output."
  }
  return $output
}

# ---------------------------------------------------------------- resume with admin
if (-not (Test-Admin)) {
  Write-Host 'Cobra POS setup needs administrator rights once (hosts file, firewall, Laragon vhost).' -ForegroundColor Yellow
  $psi = @(
    '-NoProfile', '-ExecutionPolicy', 'Bypass',
    '-File', "`"$PSCommandPath`"",
    '-Port', $Port, '-Domain', "`"$Domain`""
  )
  if ($NoDomain) { $psi += '-NoDomain' }
  if ($Reseed) { $psi += '-Reseed' }
  Start-Process powershell -Verb RunAs -ArgumentList $psi | Out-Null
  exit 0
}

# ---------------------------------------------------------------- where are we
if (-not $AppDir) { $AppDir = (Resolve-Path (Join-Path $PSScriptRoot '..\..\..')).Path }
$serverDir = Join-Path $AppDir 'server'
$webDir = Join-Path $AppDir 'web'
if (-not (Test-Path (Join-Path $serverDir 'package.json'))) {
  throw "server\package.json not found under $AppDir. Unzip the whole release folder and run 1-setup.cmd from inside it."
}

Write-Host ''
Write-Host '  Cobra POS installer' -ForegroundColor White
Write-Host "  $AppDir" -ForegroundColor DarkGray

# ---------------------------------------------------------------- 1. Node.js
Write-Step '1/4 Node.js'
$nodeVersion = $null
try { $nodeVersion = (& node -v) 2>$null } catch { $nodeVersion = $null }
if (-not $nodeVersion) {
  Write-Warn 'Node.js is not installed (or not on PATH).'
  Write-Host '   Install the current LTS from https://nodejs.org/en/download and run 1-setup.cmd again.' -ForegroundColor Yellow
  Write-Host '   Tick "Add to PATH" in the installer, then reopen this window.' -ForegroundColor Yellow
  if ((Read-Host '   Open the download page now? [y/N]') -match '^(y|yes)$') {
    Start-Process $NodeUrl
  }
  exit 1
}
$major = [int](($nodeVersion.TrimStart('v') -split '\.')[0])
if ($major -lt 20) {
  Write-Warn "Node.js $nodeVersion is too old. Cobra POS needs 20 or newer."
  Write-Host "   Download: $NodeUrl" -ForegroundColor Yellow
  exit 1
}
Write-Ok "node $nodeVersion, npm $(& npm -v)"

# ---------------------------------------------------------------- 2. database + .env
Write-Step '2/4 Database and configuration'
$envPath = Join-Path $serverDir '.env'
$existing = @{}
if (Test-Path $envPath) {
  Write-Ok '.env already exists  - keeping the current secrets and database URL'
  foreach ($line in Get-Content $envPath) {
    if ($line -match '^\s*([A-Z_]+)\s*=\s*"?([^"]*)"?\s*$') { $existing[$matches[1]] = $matches[2] }
  }
}

if ($existing['DATABASE_URL']) {
  $databaseUrl = $existing['DATABASE_URL']
  Write-Host "   DATABASE_URL = $databaseUrl" -ForegroundColor DarkGray
} else {
  $dbHost = Read-Host '   MySQL host [localhost]'
  if (-not $dbHost) { $dbHost = 'localhost' }
  $dbPort = Read-Host '   MySQL port [3306]'
  if (-not $dbPort) { $dbPort = '3306' }
  $dbUser = Read-Host '   MySQL user [root]'
  if (-not $dbUser) { $dbUser = 'root' }
  $dbPass = Read-Host '   MySQL password (Laragon default is empty  - press Enter)'
  $dbName = Read-Host '   Database name [cobra_pos]'
  if (-not $dbName) { $dbName = 'cobra_pos' }
  $escaped = [Uri]::EscapeDataString($dbPass)
  $databaseUrl = "mysql://${dbUser}:${escaped}@${dbHost}:${dbPort}/${dbName}"
}

Ensure-Database $databaseUrl

$accessSecret = if ($existing['JWT_ACCESS_SECRET']) { $existing['JWT_ACCESS_SECRET'] } else { New-Secret 48 }
$refreshSecret = if ($existing['JWT_REFRESH_SECRET']) { $existing['JWT_REFRESH_SECRET'] } else { New-Secret 48 }
$adminPassword = if ($existing['SEED_ADMIN_PASSWORD']) { $existing['SEED_ADMIN_PASSWORD'] } else { 'Cobra-' + (New-Secret 4) }

$envContent = @"
# Generated by 1-setup.cmd  - keep this file, it holds your database password and JWT keys.
PORT=$Port
DATABASE_URL="$databaseUrl"
JWT_ACCESS_SECRET="$accessSecret"
JWT_REFRESH_SECRET="$refreshSecret"
JWT_ACCESS_EXPIRES_IN="2h"
JWT_REFRESH_EXPIRES_IN="30d"
SEED_ADMIN_PASSWORD="$adminPassword"
BACKUP_DIR=
BACKUP_KEEP=14
MYSQLDUMP_PATH=
"@
Set-Content -LiteralPath $envPath -Value $envContent -Encoding UTF8
Write-Ok ".env written to $envPath"

# ---------------------------------------------------------------- 3. dependencies + database
Write-Step '3/4 Installing dependencies and preparing the database'
if (-not (Test-Path (Join-Path $serverDir 'node_modules'))) {
  Invoke-Npm $serverDir 'ci' 'server: npm ci' | Out-Null
} else {
  Write-Ok 'server\node_modules present'
}
if (-not (Test-Path (Join-Path $webDir 'node_modules'))) {
  Invoke-Npm $webDir 'ci' 'web: npm ci' | Out-Null
} else {
  Write-Ok 'web\node_modules present'
}

Push-Location $serverDir
try {
  Write-Host '   applying migrations' -ForegroundColor DarkGray
  $migrate = & cmd.exe /c 'npx prisma migrate deploy 2>&1'
  if ($LASTEXITCODE -ne 0) {
    Write-Host ($migrate | Select-Object -Last 20 | Out-String) -ForegroundColor DarkGray
    throw 'prisma migrate deploy failed  - check DATABASE_URL and that MySQL is running.'
  }
  Write-Ok 'database schema is up to date'

  if ($Reseed -or -not (Test-Path (Join-Path $serverDir '.seeded'))) {
    Write-Host '   seeding the first store and the Super Admin' -ForegroundColor DarkGray
    $seed = & cmd.exe /c 'npm run prisma:seed 2>&1'
    if ($LASTEXITCODE -ne 0) {
      Write-Host ($seed | Select-Object -Last 20 | Out-String) -ForegroundColor DarkGray
      throw 'seeding failed'
    }
    New-Item -ItemType File -Path (Join-Path $serverDir '.seeded') -Force | Out-Null
    Write-Ok 'empty database ready (store + Super Admin, no demo products)'
  } else {
    Write-Ok 'database already seeded (pass -Reseed to run it again)'
  }
} finally {
  Pop-Location
}

# ---------------------------------------------------------------- 4. build
Write-Step '4/4 Building'
Invoke-Npm $serverDir 'run build' 'server: nest build' | Out-Null
Write-Ok 'server built'
Invoke-Npm $webDir 'run build' 'web: vite build' | Out-Null
Write-Ok 'web built'

# ---------------------------------------------------------------- domain
Write-Step 'Domain'
$useDomain = -not $NoDomain
if ($useDomain) {
  $answer = Read-Host "   Serve it on $Domain ? [Y/n]"
  if ($answer -match '^(n|no)$') { $useDomain = $false }
}

$url = "http://localhost:$Port"
if ($useDomain) {
  $laragonRoot = if ($env:LARAGON_ROOT) { $env:LARAGON_ROOT } else { 'C:\laragon' }
  $sitesDir = Join-Path $laragonRoot 'etc\apache2\sites-enabled'
  if (Test-Path $sitesDir) {
    $sslCert = Join-Path $laragonRoot "etc\ssl\$Domain\$Domain.crt"
    $sslKey = Join-Path $laragonRoot "etc\ssl\$Domain\$Domain.key"
    $hasSsl = (Test-Path $sslCert) -and (Test-Path $sslKey)

    $proxyBlock = @"
    ProxyPreserveHost On
    ProxyPass        / http://127.0.0.1:$Port/
    ProxyPassReverse / http://127.0.0.1:$Port/
"@
    $conf = @"
# Cobra POS  - reverse proxy to the Node process on port $Port.
# The 000- prefix keeps this file ahead of Laragon's auto-generated vhost.
<VirtualHost *:80>
    ServerName $Domain
    $proxyBlock
</VirtualHost>
"@
    if ($hasSsl) {
      $conf += @"

<VirtualHost *:443>
    ServerName $Domain
    SSLEngine on
    SSLCertificateFile    "$sslCert"
    SSLCertificateKeyFile "$sslKey"
    $proxyBlock
</VirtualHost>
"@
    }
    Set-Content -LiteralPath (Join-Path $sitesDir "000-$Domain.conf") -Value $conf -Encoding ASCII

    # Laragon keeps httpd.conf inside a versioned folder, e.g.
    # bin\apache\httpd-2.4.66-...\conf\httpd.conf, so ask the running process first.
    $apacheRoot = $null
    $running = Get-CimInstance Win32_Process -Filter "Name='httpd.exe'" -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($running -and $running.CommandLine -match '-d\s+"?([^"]+)"?') {
      $apacheRoot = $matches[1].Trim('"').TrimEnd('\')
    }
    if (-not $apacheRoot -or -not (Test-Path (Join-Path $apacheRoot 'conf\httpd.conf'))) {
      # ...\conf\original\httpd.conf is Apache's own backup: only take the live one.
      $found = Get-ChildItem (Join-Path $laragonRoot 'bin\apache') -Recurse -Filter 'httpd.conf' -ErrorAction SilentlyContinue |
        Where-Object { $_.Directory.Name -eq 'conf' } |
        Sort-Object FullName -Descending | Select-Object -First 1
      if ($found) { $apacheRoot = $found.Directory.Parent.FullName }
    }

    if (-not $apacheRoot) {
      Write-Warn 'Could not locate Apache, so mod_proxy was not enabled automatically.'
      Write-Warn 'Open Laragon > Menu > Apache > httpd.conf, uncomment proxy_module and proxy_http_module, then reload.'
    } else {
      $httpdConf = Join-Path $apacheRoot 'conf\httpd.conf'
      $httpdExe = Join-Path $apacheRoot 'bin\httpd.exe'
      Write-Ok "Apache found: $apacheRoot"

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

      # Validate before touching the running server; roll back if the config is broken.
      # Apache writes warnings to stderr, which terminates under ErrorActionPreference=Stop.
      $savedEap = $ErrorActionPreference
      $ErrorActionPreference = 'Continue'
      $probe = & $httpdExe -d "$apacheRoot" -t 2>&1
      $probeCode = $LASTEXITCODE
      $ErrorActionPreference = $savedEap
      if ($probeCode -ne 0) {
        Write-Host ($probe | Out-String) -ForegroundColor DarkGray
        if (Test-Path "$httpdConf.cobra-backup") {
          Copy-Item "$httpdConf.cobra-backup" $httpdConf -Force
          Write-Warn 'Apache rejected the new config  - httpd.conf restored from backup.'
        }
      } else {
        Write-Ok 'Apache config is valid'

        # Laragon runs httpd as a plain process, so "-k restart" answers
        # "No installed service named Apache2.4". Stop the process and start it again.
        $wasRunning = [bool](Get-Process httpd -ErrorAction SilentlyContinue)
        if ($wasRunning) {
          Get-Process httpd -ErrorAction SilentlyContinue | Stop-Process -Force
          Start-Sleep -Seconds 2
        }
        Start-Process -FilePath $httpdExe -ArgumentList '-d', $apacheRoot -WindowStyle Hidden
        Start-Sleep -Seconds 3
        if (Get-Process httpd -ErrorAction SilentlyContinue) {
          Write-Ok 'Apache restarted with the new vhost'
        } else {
          Write-Warn 'Apache did not come back up. Start it from Laragon (Start All).'
        }
      }
    }

    # The vhost only exists on this machine: point the name at 127.0.0.1 in the hosts file.
    $hostsFile = Join-Path $env:SystemRoot 'System32\drivers\etc\hosts'
    try {
      $hostsText = Get-Content -LiteralPath $hostsFile -Raw -ErrorAction Stop
      if ($hostsText -notmatch "(?m)^\s*127\.0\.0\.1\s+$([regex]::Escape($Domain))\s*$") {
        Add-Content -LiteralPath $hostsFile -Value "`r`n127.0.0.1`t$Domain" -Encoding ASCII
        ipconfig /flushdns | Out-Null
        Write-Ok "added '$Domain' to the hosts file"
      }
    } catch {
      Write-Warn "could not edit the hosts file: $($_.Exception.Message)"
      Write-Warn "Add this line by hand as administrator: 127.0.0.1 $Domain"
    }

    if ($hasSsl) {
      $url = "https://$Domain"
      Write-Ok "vhost written for https://$Domain"
    } else {
      $url = "http://$Domain"
      Write-Warn "vhost written for http://$Domain (no SSL certificate found)"
      Write-Host "   For the camera, Bluetooth printing and PWA you need HTTPS: run 4-mobile-https.cmd afterwards." -ForegroundColor Yellow
    }
    Write-Host '   Apache was restarted for you. If the domain still shows a Laragon page, pick Apache > Reload in Laragon.' -ForegroundColor DarkGray
  } else {
    Write-Warn "Laragon not found at $laragonRoot  - using http://localhost:$Port instead."
    Write-Host '   A local domain needs a reverse proxy (Laragon / IIS / Caddy) or a certificate; see DEPLOY.md.' -ForegroundColor DarkGray
  }
}

# ---------------------------------------------------------------- firewall
Write-Step 'Firewall'
$ruleName = "Cobra POS ($Port)"
if (-not (Get-NetFirewallRule -DisplayName $ruleName -ErrorAction SilentlyContinue)) {
  New-NetFirewallRule -DisplayName $ruleName -Direction Inbound -Action Allow `
    -Protocol TCP -LocalPort $Port -Profile Private | Out-Null
  Write-Ok "allowed TCP $Port on private networks"
} else {
  Write-Ok "rule '$ruleName' already exists"
}

# ---------------------------------------------------------------- done
Write-Host ''
Write-Host '  Done.' -ForegroundColor Green
Write-Host "  Open:   $url" -ForegroundColor White
Write-Host "  Sign in: 10000001 / $adminPassword" -ForegroundColor White
Write-Host '  Next:   2-start.cmd to run it, 3-autostart.cmd to start it with Windows.' -ForegroundColor DarkGray
Write-Host '  Phones: 4-mobile-https.cmd adds HTTPS plus a certificate your phone can trust.' -ForegroundColor DarkGray
Write-Host '  The password is also stored in server\.env (SEED_ADMIN_PASSWORD) and must be changed at first sign-in.' -ForegroundColor DarkGray
Write-Host ''
if ((Read-Host '  Start Cobra POS now? [Y/n]') -notmatch '^(n|no)$') {
  Start-Process 'cmd.exe' -ArgumentList "/c `"$(Join-Path $PSScriptRoot 'run-server.cmd')`""

  # wait for the Node process to answer on its port (max 20 s) before opening the browser
  $ready = $false
  for ($i = 0; $i -lt 10; $i++) {
    Start-Sleep -Seconds 2
    try {
      $client = New-Object Net.Sockets.TcpClient
      $client.Connect('127.0.0.1', $Port)
      $client.Close()
      $ready = $true
      break
    } catch {
      # not up yet
    }
  }
  if ($ready) {
    Write-Ok "server is listening on port $Port"
    if ($url -like 'http://*' -and $url -notlike 'http://localhost*') {
      try {
        $probe = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 8
        Write-Ok "$url answered $($probe.StatusCode) - the local domain is ready"
      } catch {
        Write-Warn "$url is not answering yet: $($_.Exception.Message)"
        Write-Warn 'Start Apache in Laragon (Start All) and reload the tab. The app itself always works on http://localhost:3000.'
      }
    }
  } else {
    Write-Warn "port $Port is not answering yet. Run 2-start.cmd in a new window and watch it for errors."
  }
  Start-Process $url
}