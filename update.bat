@echo off
setlocal
rem Checks GitHub for a newer Tandem and downloads it next to this file.
set "TANDEM_BAT=%~f0"
powershell -NoProfile -ExecutionPolicy Bypass -Command "$s=[IO.File]::ReadAllText($env:TANDEM_BAT); iex ($s.Substring($s.IndexOf('#'+'PS-START')))"
echo.
pause
exit /b
#PS-START
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$repo = 'Sakurasprojects/tandem'
$here = Split-Path -Parent $env:TANDEM_BAT
$exe = Join-Path $here 'Tandem.exe'
Write-Host ''
Write-Host '  Tandem updater' -ForegroundColor Cyan
function Get-Ver($s) { try { return [version](($s -replace '^v','') -replace '[^0-9.].*$','') } catch { return [version]'0.0' } }
$current = if (Test-Path -LiteralPath $exe) { (Get-Item -LiteralPath $exe).VersionInfo.ProductVersion } else { $null }
Write-Host ("  Installed here: " + $(if ($current) { "v$current" } else { 'none' }))
try {
  $release = Invoke-RestMethod -Uri "https://api.github.com/repos/$repo/releases/latest" -Headers @{ 'User-Agent' = 'Tandem-Updater'; 'Accept' = 'application/vnd.github+json' }
} catch { Write-Host "  Could not reach GitHub: $($_.Exception.Message)" -ForegroundColor Red; return }
$latest = $release.tag_name
Write-Host "  Newest on GitHub: $latest"
$asset = $release.assets | Where-Object { $_.name -eq 'Tandem.exe' } | Select-Object -First 1
if (-not $asset) { Write-Host '  The newest release has no Tandem.exe attached.' -ForegroundColor Red; return }
if ($current -and (Get-Ver $current) -ge (Get-Ver $latest)) { Write-Host '  You already have the newest Tandem.' -ForegroundColor Green; return }

$running = Get-Process -Name 'Tandem*' -ErrorAction SilentlyContinue | Where-Object { $_.Path -and (Get-Item -LiteralPath $_.Path).VersionInfo.ProductName -eq 'Tandem' }
if ($running) {
  Write-Host '  Tandem is running. Save your work first.' -ForegroundColor Yellow
  if ((Read-Host '  Close Tandem and update? [Y/N]') -notmatch '^[Yy]') { Write-Host '  Update cancelled.'; return }
  $running | Stop-Process -Force -ErrorAction SilentlyContinue
  Start-Sleep -Seconds 2
}
$tmp = "$exe.download"
Write-Host ("  Downloading Tandem {0} ({1:N0} MB)..." -f $latest, ($asset.size / 1MB))
try {
  Invoke-WebRequest -Uri $asset.browser_download_url -OutFile $tmp -UseBasicParsing -Headers @{ 'User-Agent' = 'Tandem-Updater' }
} catch { Remove-Item -LiteralPath $tmp -Force -ErrorAction SilentlyContinue; Write-Host "  Download failed: $($_.Exception.Message)" -ForegroundColor Red; return }
if ((Get-Item -LiteralPath $tmp).Length -ne $asset.size) { Remove-Item -LiteralPath $tmp -Force; Write-Host '  The download was incomplete. Try again.' -ForegroundColor Red; return }
if ((Get-Item -LiteralPath $tmp).VersionInfo.ProductName -ne 'Tandem') { Remove-Item -LiteralPath $tmp -Force; Write-Host '  The downloaded file is not Tandem. Nothing was changed.' -ForegroundColor Red; return }
Move-Item -LiteralPath $tmp -Destination $exe -Force
# Fetch the latest cleaner too (update.bat itself is not replaced while it runs).
$cleanAsset = $release.assets | Where-Object { $_.name -eq 'clean.bat' } | Select-Object -First 1
if ($cleanAsset) { try { Invoke-WebRequest -Uri $cleanAsset.browser_download_url -OutFile (Join-Path $here 'clean.bat') -UseBasicParsing -Headers @{ 'User-Agent' = 'Tandem-Updater' } } catch {} }
Write-Host "  Updated to $latest." -ForegroundColor Green
$clean = Join-Path $here 'clean.bat'
if ((Test-Path -LiteralPath $clean) -and ((Read-Host '  Remove other old Tandem copies on this PC with clean.bat? [Y/N]') -match '^[Yy]')) {
  & cmd /c "`"$clean`""
}
if ((Read-Host '  Start Tandem now? [Y/N]') -match '^[Yy]') { Start-Process -FilePath $exe }
