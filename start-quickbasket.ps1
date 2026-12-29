param(
  [switch]$NoOpen,
  [switch]$StopAfterReady,
  [switch]$SkipInstall,
  [switch]$HeadlessSelenium,
  [switch]$SkipSelenium
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $root

function Write-Step([string]$msg) {
  Write-Host "`n==> $msg" -ForegroundColor Green
}

function Stop-ProcessTree([System.Diagnostics.Process]$proc) {
  if ($null -ne $proc -and -not $proc.HasExited) {
    cmd.exe /c "taskkill /PID $($proc.Id) /T /F >nul 2>&1"
  }
}

Write-Host "============================================================" -ForegroundColor Cyan
Write-Host "  QuickBasket — 10-Min Dark-Store & Smart Substitution" -ForegroundColor Cyan
Write-Host "  Vitest + Data-Driven Selenium WebDriver + Live Launcher" -ForegroundColor Cyan
Write-Host "============================================================" -ForegroundColor Cyan

if (-not $SkipInstall -and -not (Test-Path (Join-Path $root 'node_modules'))) {
  Write-Step 'Installing workspace dependencies (first run)...'
  & npm.cmd install
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}

if (-not $SkipInstall -and -not $SkipSelenium -and -not (Test-Path (Join-Path $root 'selenium-tests\node_modules'))) {
  Write-Step 'Installing Selenium WebDriver dependencies (first run)...'
  & npm.cmd --prefix (Join-Path $root 'selenium-tests') install
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}

# Use a fresh deterministic session DB per automated test+launch run so repeated runs never fail on consumed stock/coupons
# (leaves backend\data\quickbasket.db untouched).
$sessionDb = Join-Path $root 'backend\data\quickbasket-session.db'
foreach ($suffix in @('', '-wal', '-shm')) {
  $candidate = "$sessionDb$suffix"
  if (Test-Path $candidate) {
    Remove-Item $candidate -Force
  }
}

$env:DB_PATH = $sessionDb

Write-Step "Seeding fresh session SQLite database ($sessionDb)..."
& npm.cmd run seed
if ($LASTEXITCODE -ne 0) {
  Write-Host 'Database seeding failed.' -ForegroundColor Red
  exit $LASTEXITCODE
}

Write-Step 'Running all unit, API, concurrency, RBAC, and component tests with coverage...'
& npm.cmd run test:coverage
if ($LASTEXITCODE -ne 0) {
  Write-Host 'One or more Vitest tests failed. Aborting launch.' -ForegroundColor Red
  exit $LASTEXITCODE
}

$backendProc = $null
$frontendProc = $null
$logDir = Join-Path $root 'logs'
New-Item -ItemType Directory -Force -Path $logDir | Out-Null
$backendOut = Join-Path $logDir 'backend.out.log'
$backendErr = Join-Path $logDir 'backend.err.log'
$frontendOut = Join-Path $logDir 'frontend.out.log'
$frontendErr = Join-Path $logDir 'frontend.err.log'

try {
  Write-Step 'Starting Backend API (http://localhost:4000) and Frontend UI (http://localhost:5173)...'
  $backendProc = Start-Process -FilePath 'npm.cmd' -ArgumentList 'run', 'dev:backend' -WorkingDirectory $root -PassThru -WindowStyle Hidden -RedirectStandardOutput $backendOut -RedirectStandardError $backendErr
  $frontendProc = Start-Process -FilePath 'node' -ArgumentList (Join-Path $root 'node_modules\vite\bin\vite.js') -WorkingDirectory (Join-Path $root 'frontend') -PassThru -WindowStyle Hidden -RedirectStandardOutput $frontendOut -RedirectStandardError $frontendErr

  $deadline = (Get-Date).AddSeconds(40)
  $backendReady = $false
  $frontendReady = $false

  while ((Get-Date) -lt $deadline -and (-not $backendReady -or -not $frontendReady)) {
    if ($backendProc.HasExited) { throw 'Backend server exited unexpectedly.' }
    if ($frontendProc.HasExited) { throw 'Frontend server exited unexpectedly.' }
    if (-not $backendReady) {
      try {
        $resp = Invoke-WebRequest -Uri 'http://127.0.0.1:4000/api/health' -UseBasicParsing -TimeoutSec 2
        if ($resp.StatusCode -eq 200) { $backendReady = $true }
      } catch {}
    }
    if (-not $frontendReady) {
      try {
        $resp = Invoke-WebRequest -Uri 'http://127.0.0.1:5173' -UseBasicParsing -TimeoutSec 2
        if ($resp.StatusCode -eq 200) { $frontendReady = $true }
      } catch {}
    }
    if (-not $backendReady -or -not $frontendReady) {
      Start-Sleep -Milliseconds 500
    }
  }

  if (-not $backendReady) {
    Write-Host '--- Backend stderr ---' -ForegroundColor Red
    if (Test-Path $backendErr) { Get-Content $backendErr -Tail 20 }
    throw 'Timed out waiting for Backend API on http://localhost:4000/api/health'
  }
  if (-not $frontendReady) {
    Write-Host '--- Frontend stderr ---' -ForegroundColor Red
    if (Test-Path $frontendErr) { Get-Content $frontendErr -Tail 20 }
    throw 'Timed out waiting for Frontend UI on http://localhost:5173'
  }

  if (-not $SkipSelenium) {
    Write-Step 'Running data-driven Selenium WebDriver automation suite (all inputs loaded from CSV/JSON)...'
    $seleniumDir = Join-Path $root 'selenium-tests'
    $seleniumScript = Join-Path $seleniumDir 'src\run.mjs'
    Push-Location $seleniumDir
    try {
      if ($HeadlessSelenium) {
        & node $seleniumScript '--headless'
      } else {
        & node $seleniumScript
      }
      $seleniumExit = $LASTEXITCODE
    } finally {
      Pop-Location
    }
    if ($seleniumExit -ne 0) {
      Write-Host 'One or more Selenium WebDriver tests failed. See selenium-tests\reports\selenium-report.html' -ForegroundColor Red
      exit $seleniumExit
    }
  }

  $reportPath = Join-Path $root 'selenium-tests\reports\selenium-report.html'

  Write-Host "`n============================================================" -ForegroundColor Green
  Write-Host "  ALL VITEST & SELENIUM TESTS PASSED — QUICKBASKET IS LIVE!" -ForegroundColor Green
  Write-Host "  App URL    : http://localhost:5173" -ForegroundColor White
  Write-Host "  API URL    : http://localhost:4000/api/health" -ForegroundColor White
  if (Test-Path $reportPath) {
    Write-Host "  HTML Report: $reportPath" -ForegroundColor White
  }
  Write-Host ""
  Write-Host "  Demo Logins:" -ForegroundColor Yellow
  Write-Host "    Shopper : shopper@quickbasket.local / Shopper@123"
  Write-Host "    Picker  : picker@quickbasket.local  / Picker@123"
  Write-Host "    Admin   : admin@quickbasket.local   / Admin@123"
  Write-Host "============================================================" -ForegroundColor Green

  if (-not $NoOpen) {
    Start-Process 'http://localhost:5173'
    if (Test-Path $reportPath) {
      Start-Process $reportPath
    }
  }

  if ($StopAfterReady) {
    Write-Host "`nStopAfterReady set — shutting down cleanly." -ForegroundColor Cyan
    exit 0
  }

  Write-Host "`nPress Ctrl+C to stop both servers." -ForegroundColor DarkGray
  while (-not $backendProc.HasExited -and -not $frontendProc.HasExited) {
    Start-Sleep -Seconds 1
  }
}
finally {
  Write-Host "`nStopping QuickBasket servers..." -ForegroundColor Yellow
  Stop-ProcessTree $backendProc
  Stop-ProcessTree $frontendProc
  Write-Host 'Stopped cleanly.' -ForegroundColor Green
}
