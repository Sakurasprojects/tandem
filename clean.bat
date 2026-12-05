@echo off
setlocal
rem Removes every other copy of Tandem from this user's folders. Keeps the Tandem.exe next to this file.
set "TANDEM_BAT=%~f0"
powershell -NoProfile -ExecutionPolicy Bypass -Command "$s=[IO.File]::ReadAllText($env:TANDEM_BAT); iex ($s.Substring($s.IndexOf('#'+'PS-START')))"
echo.
pause
exit /b
#PS-START
$ErrorActionPreference = 'Continue'
Add-Type -AssemblyName Microsoft.VisualBasic
$here = Split-Path -Parent $env:TANDEM_BAT
$keep = Join-Path $here 'Tandem.exe'
function Test-Tandem($file) {
  try { $v = (Get-Item -LiteralPath $file -Force).VersionInfo; return ($v.ProductName -eq 'Tandem' -and $v.CompanyName -eq 'Tandem') } catch { return $false }
}
$keepVersion = if ((Test-Path -LiteralPath $keep) -and (Test-Tandem $keep)) { (Get-Item -LiteralPath $keep).VersionInfo.ProductVersion } else { $null }
Write-Host ''
Write-Host '  Tandem cleaner' -ForegroundColor Cyan
if ($keepVersion) { Write-Host "  Keeping: $keep (version $keepVersion)" -ForegroundColor Green }
else { Write-Host '  No Tandem.exe next to clean.bat, so every copy found will be removed. Run update.bat afterwards to get the newest one.' -ForegroundColor Yellow }

# Tandem must be closed so its files can be removed.
$running = Get-Process -Name 'Tandem*' -ErrorAction SilentlyContinue | Where-Object { $_.Path -and (Test-Tandem $_.Path) }
if ($running) {
  Write-Host ''
  Write-Host "  Tandem is running ($(@($running).Count) process(es)). Save your work first." -ForegroundColor Yellow
  if ((Read-Host '  Close Tandem now? [Y/N]') -notmatch '^[Yy]') { Write-Host '  Nothing was changed.'; return }
  $running | Stop-Process -Force -ErrorAction SilentlyContinue
  Start-Sleep -Seconds 2
}

Write-Host ''
Write-Host '  Searching your user folders for Tandem copies (this can take a minute)...'
$roots = @($env:USERPROFILE)
if ($env:OneDrive -and -not $env:OneDrive.StartsWith($env:USERPROFILE)) { $roots += $env:OneDrive }
$skip = '\\(node_modules|\.git|AppData\\Local\\Microsoft|AppData\\Local\\Packages|AppData\\Local\\Google|AppData\\Roaming\\Microsoft)\\'
$found = foreach ($root in $roots) {
  Get-ChildItem -LiteralPath $root -Filter '*andem*.exe' -Recurse -File -Force -ErrorAction SilentlyContinue |
    Where-Object { $_.FullName -notmatch $skip -and $_.FullName -ne $keep -and (Test-Tandem $_.FullName) }
}
# An unpacked or temporary-extracted copy is a whole folder (Tandem.exe + resources\app.asar); remove the folder.
$targets = @{}
foreach ($f in $found) {
  $dir = $f.DirectoryName
  if ((Test-Path -LiteralPath (Join-Path $dir 'resources\app.asar')) -and $dir -ne $here) { $targets[$dir] = 'folder' }
  else { $targets[$f.FullName] = 'file' }
}
# Drop entries nested inside a folder that is already being removed.
$folders = @($targets.Keys | Where-Object { $targets[$_] -eq 'folder' })
foreach ($k in @($targets.Keys)) { foreach ($d in $folders) { if ($k -ne $d -and $k.StartsWith($d + '\')) { $targets.Remove($k) } } }

if ($targets.Count -eq 0) { Write-Host ''; Write-Host '  No other Tandem copies found. All clean.' -ForegroundColor Green; return }
Write-Host ''
Write-Host "  Found $($targets.Count) old Tandem copy/copies:" -ForegroundColor Cyan
$total = 0
foreach ($k in ($targets.Keys | Sort-Object)) {
  $size = if ($targets[$k] -eq 'folder') { (Get-ChildItem -LiteralPath $k -Recurse -File -Force -ErrorAction SilentlyContinue | Measure-Object Length -Sum).Sum } else { (Get-Item -LiteralPath $k -Force).Length }
  $total += $size
  $ver = if ($targets[$k] -eq 'file') { (Get-Item -LiteralPath $k).VersionInfo.ProductVersion } else { (Get-Item -LiteralPath (Join-Path $k 'Tandem.exe') -ErrorAction SilentlyContinue).VersionInfo.ProductVersion }
  Write-Host ("   - {0}  [{1}, v{2}, {3:N0} MB]" -f $k, $targets[$k], $ver, ($size / 1MB))
}
Write-Host ("  Total: {0:N0} MB. Items go to the Recycle Bin, so you can restore them." -f ($total / 1MB))
if ((Read-Host '  Move these to the Recycle Bin? [Y/N]') -notmatch '^[Yy]') { Write-Host '  Nothing was changed.'; return }
$ok = 0; $failed = 0
foreach ($k in $targets.Keys) {
  try {
    if ($targets[$k] -eq 'folder') { [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteDirectory($k, 'OnlyErrorDialogs', 'SendToRecycleBin') }
    else { [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteFile($k, 'OnlyErrorDialogs', 'SendToRecycleBin') }
    $ok++
  } catch { $failed++; Write-Host "   Could not remove $k : $($_.Exception.Message)" -ForegroundColor Red }
}
Write-Host ''
Write-Host "  Done. Removed $ok, failed $failed." -ForegroundColor Green
