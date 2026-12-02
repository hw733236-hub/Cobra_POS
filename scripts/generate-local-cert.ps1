# Generate a local CA and HTTPS certificate for testing Cobra POS on iPhone Safari.
# Usage:
#   powershell -ExecutionPolicy Bypass -File scripts/generate-local-cert.ps1
# Then install web/public/cobra-local-ca.crt on the iPhone and enable full trust.

param(
  [string]$LanIP = ""
)

$ErrorActionPreference = "Stop"
$repoRoot = Split-Path -Parent $PSScriptRoot
$certDir = Join-Path $repoRoot "web\certs"
$publicDir = Join-Path $repoRoot "web\public"
New-Item -ItemType Directory -Force -Path $certDir | Out-Null

$openssl = (Get-Command openssl -ErrorAction SilentlyContinue).Source
if (-not $openssl) {
  $gitOpenssl = "C:\Program Files\Git\usr\bin\openssl.exe"
  if (Test-Path -LiteralPath $gitOpenssl) {
    $openssl = $gitOpenssl
  }
}
if (-not $openssl) {
  throw "OpenSSL not found. Install Git for Windows or OpenSSL."
}

if (-not $LanIP) {
  $LanIP = Get-NetIPAddress -AddressFamily IPv4 |
    Where-Object { $_.IPAddress -notmatch "^(127\.|169\.254\.)" -and $_.PrefixOrigin -ne "WellKnown" } |
    Select-Object -First 1 -ExpandProperty IPAddress
}
if (-not $LanIP) {
  throw "Could not detect a LAN IPv4 address. Pass -LanIP 192.168.x.x."
}

$caKey = Join-Path $certDir "cobra-local-ca.key"
$caCrt = Join-Path $certDir "cobra-local-ca.crt"
$devKey = Join-Path $certDir "cobra-dev.key"
$devCsr = Join-Path $certDir "cobra-dev.csr"
$devCrt = Join-Path $certDir "cobra-dev.crt"
$extFile = Join-Path $certDir "cobra-dev.ext"

if (-not (Test-Path -LiteralPath $caKey) -or -not (Test-Path -LiteralPath $caCrt)) {
  Write-Host "Creating local root CA..."
  & $openssl genrsa -out $caKey 2048
  if ($LASTEXITCODE -ne 0) { throw "Failed to create CA key." }
  & $openssl req -x509 -new -nodes -key $caKey -sha256 -days 3650 `
    -subj "/CN=Cobra POS Local CA" `
    -addext "basicConstraints=critical,CA:TRUE" `
    -addext "keyUsage=critical,keyCertSign,cRLSign" `
    -out $caCrt
  if ($LASTEXITCODE -ne 0) { throw "Failed to create CA certificate." }
}

$san = "DNS:localhost,IP:127.0.0.1,IP:$LanIP"
if ($LanIP -ne "192.168.90.68") {
  $san += ",IP:192.168.90.68"
}

@"
authorityKeyIdentifier=keyid,issuer
basicConstraints=CA:FALSE
keyUsage=critical,digitalSignature,keyEncipherment
extendedKeyUsage=serverAuth
subjectAltName=$san
"@ | Set-Content -LiteralPath $extFile -Encoding ascii

Write-Host "Creating server certificate for $san..."
& $openssl genrsa -out $devKey 2048
if ($LASTEXITCODE -ne 0) { throw "Failed to create server key." }
& $openssl req -new -key $devKey -subj "/CN=Cobra POS Local Dev" -out $devCsr
if ($LASTEXITCODE -ne 0) { throw "Failed to create server CSR." }
& $openssl x509 -req -in $devCsr -CA $caCrt -CAkey $caKey -CAcreateserial `
  -out $devCrt -days 825 -sha256 -extfile $extFile
if ($LASTEXITCODE -ne 0) { throw "Failed to sign server certificate." }

Copy-Item -LiteralPath $caCrt -Destination (Join-Path $publicDir "cobra-local-ca.crt") -Force

# iOS installs root certificates most reliably as a configuration profile.
$caBase64 = [Convert]::ToBase64String([IO.File]::ReadAllBytes($caCrt), 'InsertLineBreaks')
$profileUuid = ([guid]::NewGuid()).Guid.ToUpper()
$certUuid = ([guid]::NewGuid()).Guid.ToUpper()
$mobileConfigPath = Join-Path $publicDir "cobra-local-ca.mobileconfig"
@"
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>PayloadContent</key>
  <array>
    <dict>
      <key>PayloadCertificateFileName</key>
      <string>cobra-local-ca.crt</string>
      <key>PayloadContent</key>
      <data>$caBase64</data>
      <key>PayloadDescription</key>
      <string>Trusts the Cobra POS local HTTPS certificate.</string>
      <key>PayloadDisplayName</key>
      <string>Cobra POS Local CA</string>
      <key>PayloadIdentifier</key>
      <string>com.cobrapos.local.ca</string>
      <key>PayloadOrganization</key>
      <string>Cobra POS</string>
      <key>PayloadType</key>
      <string>com.apple.security.root</string>
      <key>PayloadUUID</key>
      <string>$certUuid</string>
      <key>PayloadVersion</key>
      <integer>1</integer>
    </dict>
  </array>
  <key>PayloadDescription</key>
  <string>Installs the Cobra POS local root certificate for HTTPS testing.</string>
  <key>PayloadDisplayName</key>
  <string>Cobra POS Local CA</string>
  <key>PayloadIdentifier</key>
  <string>com.cobrapos.local.profile</string>
  <key>PayloadOrganization</key>
  <string>Cobra POS</string>
  <key>PayloadType</key>
  <string>Configuration</string>
  <key>PayloadUUID</key>
  <string>$profileUuid</string>
  <key>PayloadVersion</key>
  <integer>1</integer>
</dict>
</plist>
"@ | Set-Content -LiteralPath $mobileConfigPath -Encoding UTF8

Write-Host ""
Write-Host "Certificates created in $certDir"
Write-Host "iPhone profile: web/public/cobra-local-ca.mobileconfig"
Write-Host ""
Write-Host "Next steps:"
Write-Host "1. Start HTTPS dev server: cd web; npm run dev:https"
Write-Host "2. On the iPhone open http://$LanIP`:5173/cobra-local-ca.mobileconfig and install the profile."
Write-Host "3. Settings > General > About > Certificate Trust Settings: enable full trust."
Write-Host "4. Open https://$LanIP`:5174 and allow Camera when Safari asks."
