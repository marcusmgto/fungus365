# Tiny local web server for Fungus 365 (no installs needed).
# Google sign-in only works from http://localhost, not by double-clicking index.html.
#
# It also keeps you signed in to Google: after you connect once, it stores a Google
# "refresh token" in data\google-token.json and hands the app fresh access tokens,
# so you don't have to sign in every hour. The app's client secret lives in
# data\google-client.json. The data folder is never served to the browser.
param([int]$Port = 8080)

[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$root = (Resolve-Path (Split-Path -Parent $MyInvocation.MyCommand.Path)).Path.TrimEnd('\') + '\'
$dataDir = Join-Path $root 'data'
$clientFile = Join-Path $dataDir 'google-client.json'
$tokenFile = Join-Path $dataDir 'google-token.json'
$utf8 = New-Object Text.UTF8Encoding($false)
$script:access = $null
$script:accessExp = [datetime]::MinValue

$mime = @{
  '.html' = 'text/html; charset=utf-8'; '.css' = 'text/css; charset=utf-8'
  '.js' = 'application/javascript; charset=utf-8'; '.json' = 'application/json'; '.webmanifest' = 'application/manifest+json'
  '.svg' = 'image/svg+xml'; '.png' = 'image/png'; '.jpg' = 'image/jpeg'; '.ico' = 'image/x-icon'
}

function Send-Text($res, [string]$text, [string]$type = 'application/json; charset=utf-8', [int]$status = 200) {
  $res.StatusCode = $status
  $res.Headers['Cache-Control'] = 'no-store'
  $bytes = [Text.Encoding]::UTF8.GetBytes($text)
  $res.ContentType = $type
  $res.ContentLength64 = $bytes.Length
  $res.OutputStream.Write($bytes, 0, $bytes.Length)
}
function Send-Json($res, $obj, [int]$status = 200) { Send-Text $res ($obj | ConvertTo-Json -Compress -Depth 5) 'application/json; charset=utf-8' $status }
function Read-Body($req) {
  $reader = New-Object IO.StreamReader($req.InputStream, [Text.Encoding]::UTF8)
  $body = $reader.ReadToEnd(); $reader.Close(); $body
}
function Save-File($path, [string]$text) {
  if (-not (Test-Path -LiteralPath $dataDir)) { $null = New-Item -ItemType Directory -Path $dataDir }
  $tmp = "$path.tmp"
  [IO.File]::WriteAllText($tmp, $text, $utf8)
  Move-Item -LiteralPath $tmp -Destination $path -Force
}
function Get-Client {
  if (-not (Test-Path -LiteralPath $clientFile)) { return $null }
  try { $c = Get-Content -LiteralPath $clientFile -Raw | ConvertFrom-Json } catch { return $null }
  if ($c.client_id -and $c.client_secret) { $c } else { $null }
}
function Get-Refresh {
  if (-not (Test-Path -LiteralPath $tokenFile)) { return $null }
  try { (Get-Content -LiteralPath $tokenFile -Raw | ConvertFrom-Json).refresh_token } catch { $null }
}
# Calls Google's token endpoint. Returns @{ ok; data; error }.
function Invoke-GoogleToken($form) {
  try {
    $r = Invoke-RestMethod -Method Post -Uri 'https://oauth2.googleapis.com/token' -Body $form -ContentType 'application/x-www-form-urlencoded' -TimeoutSec 20
    @{ ok = $true; data = $r }
  } catch {
    $err = 'request_failed'
    try {
      $stream = $_.Exception.Response.GetResponseStream()
      $txt = (New-Object IO.StreamReader($stream)).ReadToEnd()
      $err = ($txt | ConvertFrom-Json).error
    } catch { }
    @{ ok = $false; error = $err }
  }
}
function Get-AccessToken {
  if ($script:access -and (Get-Date) -lt $script:accessExp) { return @{ ok = $true } }
  $client = Get-Client; $refresh = Get-Refresh
  if (-not $client -or -not $refresh) { return @{ ok = $false; error = 'not_connected' } }
  $r = Invoke-GoogleToken @{ client_id = $client.client_id; client_secret = $client.client_secret; refresh_token = $refresh; grant_type = 'refresh_token' }
  if (-not $r.ok) {
    if ($r.error -eq 'invalid_grant') { Remove-Item -LiteralPath $tokenFile -ErrorAction SilentlyContinue }  # revoked or expired
    return @{ ok = $false; error = $r.error }
  }
  $script:access = $r.data.access_token
  $script:accessExp = (Get-Date).AddSeconds([int]$r.data.expires_in - 120)
  @{ ok = $true }
}

# Handles /api/google/* . Returns $true if it handled the request.
function Invoke-GoogleApi($ctx, [string]$rel) {
  $req = $ctx.Request; $res = $ctx.Response
  $isPost = $req.HttpMethod -eq 'POST'
  if ($isPost -and "$($req.ContentType)" -notlike 'application/json*') { $res.StatusCode = 415; return }
  switch ($rel) {
    'api/google/status' {
      $client = Get-Client
      Send-Json $res @{ configured = [bool]$client; connected = [bool]($client -and (Get-Refresh)); client_id = $(if ($client) { $client.client_id } else { $null }) }
    }
    'api/google/token' {
      $t = Get-AccessToken
      if ($t.ok) { Send-Json $res @{ access_token = $script:access; expires_in = [int]($script:accessExp - (Get-Date)).TotalSeconds } }
      else { Send-Json $res @{ error = $t.error } 401 }
    }
    'api/google/code' {
      if (-not $isPost) { $res.StatusCode = 405; return }
      $client = Get-Client
      if (-not $client) { Send-Json $res @{ error = 'not_configured' } 400; return }
      $body = Read-Body $req | ConvertFrom-Json
      $r = Invoke-GoogleToken @{ code = $body.code; client_id = $client.client_id; client_secret = $client.client_secret; redirect_uri = 'postmessage'; grant_type = 'authorization_code' }
      if (-not $r.ok) { Send-Json $res @{ error = $r.error } 400; return }
      if ($r.data.refresh_token) { Save-File $tokenFile (@{ refresh_token = $r.data.refresh_token; saved = (Get-Date).ToString('o') } | ConvertTo-Json) }
      $script:access = $r.data.access_token
      $script:accessExp = (Get-Date).AddSeconds([int]$r.data.expires_in - 120)
      Send-Json $res @{ access_token = $script:access; expires_in = [int]$r.data.expires_in - 120; remembered = [bool]$r.data.refresh_token }
    }
    'api/google/disconnect' {
      if (-not $isPost) { $res.StatusCode = 405; return }
      $refresh = Get-Refresh
      if ($refresh) { try { Invoke-RestMethod -Method Post -Uri 'https://oauth2.googleapis.com/revoke' -Body @{ token = $refresh } -TimeoutSec 10 | Out-Null } catch { } }
      Remove-Item -LiteralPath $tokenFile -ErrorAction SilentlyContinue
      $script:access = $null; $script:accessExp = [datetime]::MinValue
      $res.StatusCode = 204
    }
    default { $res.StatusCode = 404 }
  }
}

$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add("http://localhost:$Port/")
try { $listener.Start() } catch {
  Write-Host "Couldn't start on port $Port (is it already running?)." -ForegroundColor Red
  exit 1
}
Write-Host ""
Write-Host "  Fungus 365 is growing at  http://localhost:$Port/" -ForegroundColor Green
Write-Host "  Leave this window open. Press Ctrl+C to stop." -ForegroundColor DarkGray
Write-Host ""

try {
  while ($listener.IsListening) {
    $task = $listener.GetContextAsync()
    while (-not $task.AsyncWaitHandle.WaitOne(300)) { }
    $ctx = $task.Result
    $res = $ctx.Response
    try {
      $rel = [Uri]::UnescapeDataString($ctx.Request.Url.AbsolutePath).TrimStart('/')
      if ($rel -eq '') { $rel = 'index.html' }

      if ($rel -like 'api/*') {
        # Only answer requests addressed to localhost (blocks DNS-rebinding tricks from other websites).
        if ($ctx.Request.Headers['Host'] -ne "localhost:$Port") { $res.StatusCode = 403; continue }
        if ($rel -like 'api/google/*') { Invoke-GoogleApi $ctx $rel; continue }
      }

      if ($rel -eq 'api/habits') {
        # Daily task progress is saved to data\habits.json next to the app.
        $dataFile = Join-Path $dataDir 'habits.json'
        if ($ctx.Request.HttpMethod -eq 'GET') {
          $txt = 'null'
          if (Test-Path -LiteralPath $dataFile) { $txt = [IO.File]::ReadAllText($dataFile) }
          Send-Text $res $txt
        } elseif ($ctx.Request.HttpMethod -eq 'PUT' -and "$($ctx.Request.ContentType)" -like 'application/json*') {
          if ($ctx.Request.ContentLength64 -gt 1MB) { $res.StatusCode = 413 } else {
            $body = Read-Body $ctx.Request
            $valid = $true
            try { $null = $body | ConvertFrom-Json -ErrorAction Stop } catch { $valid = $false }
            if (-not $valid) { $res.StatusCode = 400 } else { Save-File $dataFile $body; $res.StatusCode = 204 }
          }
        } else {
          $res.StatusCode = 405
        }
        continue
      }

      $file = [IO.Path]::GetFullPath((Join-Path $root $rel))
      $isPrivate = $rel -like 'data/*' -or $rel -like '.claude/*' -or $rel -like 'api/*'
      if (-not $isPrivate -and $file.StartsWith($root, [StringComparison]::OrdinalIgnoreCase) -and (Test-Path -LiteralPath $file -PathType Leaf)) {
        $bytes = [IO.File]::ReadAllBytes($file)
        $ext = [IO.Path]::GetExtension($file).ToLower()
        $res.ContentType = if ($mime.ContainsKey($ext)) { $mime[$ext] } else { 'application/octet-stream' }
        $res.Headers['Cache-Control'] = 'no-store'
        $res.ContentLength64 = $bytes.Length
        $res.OutputStream.Write($bytes, 0, $bytes.Length)
      } else {
        $res.StatusCode = 404
      }
    } catch {
      try { $res.StatusCode = 500 } catch { }
    } finally {
      $res.Close()
    }
  }
} finally {
  $listener.Stop()
}
