#Requires -Version 5
<#
  نصابِ یک‌مرحله‌ایِ پیام‌رسان برای ویندوز.

  پیش‌نیازی ندارد: اگر Node نبود، نسخهٔ قابل‌حملش را کنارِ پروژه باز
  می‌کند (بدون نصبِ سیستمی). پروژه هیچ پکیج npm نمی‌خواهد.

  اجرا (راحت‌ترین راه): روی install\install.bat دو بار کلیک کنید.
  یا در PowerShell:
     powershell -ExecutionPolicy Bypass -File install\install.ps1
     ... -Mode service    سرویسِ همیشه‌روشن (Scheduled Task، نیاز به ادمین)
     ... -Mode desktop    نصب + میان‌بر روی میزکار
     ... -Mode run        فقط همین حالا اجرا کن
     ... -Mode uninstall  حذفِ سرویس و میان‌برها
     ... -Port 8080 -Dir "D:\messenger"
#>
[CmdletBinding()]
param(
  [ValidateSet('menu', 'service', 'desktop', 'run', 'uninstall')]
  [string] $Mode = 'menu',
  [string] $Dir = '',
  [int]    $Port = 3000
)

$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$NodeLines = @('v22.x', 'v20.x')
$NodeMin   = 18
$TaskName  = 'Messenger'
$RuleName  = 'Messenger (Node)'
$SelfDir   = Split-Path -Parent $PSCommandPath
$SrcDir    = Split-Path -Parent $SelfDir

# فایل‌هایی که برای بالا آمدنِ سرور لازم‌اند؛ فهرست سفید است تا نه سورسِ
# اندروید کوپی شود و نه data.json/.secret روی نصبِ قبلی بریزد.
$AppParts = @(
  'server.js', 'server-extras.js', 'media-crypt.js', 'package.json', 'public', 'install', 'worker',
  'API.md', 'CHANGELOG.md', 'DEPLOY.md', 'README.md',
  'start.sh', 'start.bat', 'start-lan.bat'
)

function Say  ([string] $m) { Write-Host $m }
function Step ([string] $m) { Write-Host ''; Write-Host "==> $m" -ForegroundColor Cyan }
function Warn ([string] $m) { Write-Host "   [هشدار] $m" -ForegroundColor Yellow }
function Die  ([string] $m) { Write-Host ''; Write-Host "[خطا] $m" -ForegroundColor Red; exit 1 }

# Is nodejs.org reachable at all? Used so an offline machine gets a clear
# explanation instead of a two minute download timeout.
function Test-Online {
  $old = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try {
    $r = Invoke-WebRequest -UseBasicParsing -Uri 'https://nodejs.org/dist/index.json' -TimeoutSec 8
    return ($null -ne $r)
  } catch { return $false } finally { $ErrorActionPreference = $old }
}

function Test-Admin {
  $id = [Security.Principal.WindowsIdentity]::GetCurrent()
  (New-Object Security.Principal.WindowsPrincipal($id)).IsInRole(
    [Security.Principal.WindowsBuiltInRole]::Administrator)
}
# Reads the major version of a node.exe.
#
# This used to run   node -p 'process.versions.node.split(".")[0]'   which
# looks harmless but is not: PowerShell strips the inner double quotes on the
# way to a native command, so Node received a broken expression, printed
# nothing, and every Node already on the machine was judged too old -- which
# is why a perfectly good install still downloaded a portable copy. Asking for
# node -v needs no quoting at all.
function Get-NodeMajor ([string] $exe) {
  $old = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try {
    $raw = & $exe -v 2>$null
    if (-not $raw) { return 0 }
    $txt = ($raw | Out-String).Trim()
    $m = [regex]::Match($txt, 'v?(\d+)\.')
    if (-not $m.Success) { return 0 }
    return [int] $m.Groups[1].Value
  } catch { return 0 } finally { $ErrorActionPreference = $old }
}

# Runs a console tool without letting a line on stderr abort the script.
#
# With $ErrorActionPreference = 'Stop' a native command that writes to stderr
# raises a terminating NativeCommandError. That is why  schtasks /Delete  on a
# machine with no task yet -- which simply reports that the file was not found
# -- used to kill the whole install right before it finished.
function Invoke-Tool {
  param([string] $Exe, [string[]] $ArgList = @())
  $old = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  $global:LASTEXITCODE = 0
  try {
    $out = & $Exe @ArgList 2>&1
    $code = $LASTEXITCODE
    if ($null -eq $code) { $code = 0 }
    return [pscustomobject]@{ Code = $code; Text = (($out | Out-String).Trim()) }
  } catch {
    return [pscustomobject]@{ Code = 1; Text = "$_" }
  } finally {
    $ErrorActionPreference = $old
  }
}

function Invoke-Task  { param([string[]] $ArgList) return (Invoke-Tool 'schtasks.exe' $ArgList) }
function Invoke-Netsh { param([string[]] $ArgList) return (Invoke-Tool 'netsh.exe' $ArgList) }

# Does the scheduled task already exist? Asking this first means /Delete is
# only ever called on something that is really there.
function Test-Task ([string] $name) {
  return ((Invoke-Task @('/Query', '/TN', $name)).Code -eq 0)
}

# اولین Nodeِ نسخه‌قبولی: اول قابل‌حملِ کنارِ پروژه، بعد Nodeِ سیستم
# Every place a usable node.exe could be hiding. A portable copy next to the
# project wins, then whatever is on PATH, then the usual install folders, then
# nvm-windows and fnm. Downloading a second Node onto a machine that already
# has one is the last resort, not the first move.
function Get-NodeCandidates ([string] $prefix) {
  $c = New-Object System.Collections.Generic.List[string]
  if ($prefix) { $c.Add((Join-Path $prefix 'runtime\node.exe')) }
  $c.Add((Join-Path $SrcDir 'runtime\node.exe'))
  foreach ($g in @('node.exe', 'node')) {
    foreach ($f in @(Get-Command $g -All -ErrorAction SilentlyContinue)) {
      if ($f -and $f.Source) { $c.Add($f.Source) }
    }
  }
  foreach ($root in @($env:ProgramFiles, ${env:ProgramFiles(x86)},
      $env:LOCALAPPDATA, $env:APPDATA, $env:ProgramData)) {
    if ($root) { $c.Add((Join-Path $root 'nodejs\node.exe')) }
  }
  $c.Add('C:\Program Files\nodejs\node.exe')
  $c.Add('C:\Program Files (x86)\nodejs\node.exe')
  foreach ($mgr in @($env:NVM_HOME, $env:NVM_SYMLINK,
      (Join-Path $env:APPDATA 'nvm'),
      (Join-Path $env:LOCALAPPDATA 'fnm\node-versions'),
      (Join-Path $env:LOCALAPPDATA 'Volta\tools\image\node'))) {
    if (-not $mgr) { continue }
    if (-not (Test-Path -LiteralPath $mgr)) { continue }
    try {
      $hits = Get-ChildItem -LiteralPath $mgr -Recurse -Filter 'node.exe' -ErrorAction SilentlyContinue |
        Sort-Object FullName -Descending | Select-Object -First 8
      foreach ($f in $hits) { $c.Add($f.FullName) }
    } catch { }
  }
  return ($c | Where-Object { $_ } | Select-Object -Unique)
}

function Find-Node ([string] $prefix) {
  $tooOld = @()
  foreach ($c in (Get-NodeCandidates $prefix)) {
    if (-not (Test-Path -LiteralPath $c)) { continue }
    $maj = Get-NodeMajor $c
    if ($maj -ge $NodeMin) { return $c }
    if ($maj -gt 0) { $tooOld += ($c + '  (v' + $maj + ')') }
  }
  foreach ($t in $tooOld) { Say ('   ' + $t + '  رد شد: نسخه از ' + $NodeMin + ' کهنه‌تر است') }
  return $null
}

# Nodeِ قابل‌حمل را در <prefix>\runtime باز می‌کند. نامِ دقیقِ فایل از
# SHASUMS256.txt همان شاخه خوانده می‌شود تا به نسخهٔ ثابتی گره نخوریم.
function Install-Node ([string] $prefix) {
  if (-not (Test-Online)) {
    Die ("Node نسخهٔ $NodeMin به بالا روی این سیستم نیست و اینترنت هم در دسترس نیست." + [Environment]::NewLine +
      "   نصبِ آفلاین: پوشهٔ بازشدهٔ Node را با نامِ runtime کنارِ server.js بگذارید تا اینجا پیدا شود:" + [Environment]::NewLine +
      "     " + (Join-Path $SrcDir 'runtime\node.exe'))
  }
  $arch = switch ("$env:PROCESSOR_ARCHITECTURE") {
    'AMD64' { 'x64' } 'ARM64' { 'arm64' } 'x86' { 'x86' } default { 'x64' }
  }
  $tmp = Join-Path $env:TEMP ("msg-node-" + [Guid]::NewGuid().ToString('N').Substring(0, 8))
  New-Item -ItemType Directory -Force -Path $tmp | Out-Null
  $zip = $null
  foreach ($line in $NodeLines) {
    $base = "https://nodejs.org/dist/latest-$line"
    Say "   جست‌وجوی Node در $base ..."
    try { $sums = (Invoke-WebRequest -UseBasicParsing -Uri "$base/SHASUMS256.txt").Content }
    catch { continue }
    $m = [regex]::Match($sums, "node-v[\d\.]+-win-$arch\.zip")
    if (-not $m.Success) { continue }
    $name = $m.Value
    Say "   دانلودِ $name ..."
    try {
      Invoke-WebRequest -UseBasicParsing -Uri "$base/$name" -OutFile (Join-Path $tmp $name)
      $zip = Join-Path $tmp $name
      break
    } catch { continue }
  }
  if (-not $zip) {
    Die ("دانلودِ Node ممکن نشد و هیچ Node نسخهٔ $NodeMin به بالا هم روی این سیستم پیدا نشد." + [Environment]::NewLine +
      "   برای نصبِ آفلاین یکی از این دو کار را بکنید:" + [Environment]::NewLine +
      "     ۱) Node را از nodejs.org نصب کنید و نصاب را دوباره اجرا کنید." + [Environment]::NewLine +
      "     ۲) بستهٔ node-vXX-win-x64.zip را باز کنید و پوشه‌اش را با نامِ runtime کنارِ server.js بگذارید:" + [Environment]::NewLine +
      "        " + (Join-Path $SrcDir 'runtime\node.exe'))
  }
  Say '   باز کردنِ بسته ...'
  $out = Join-Path $tmp 'x'
  try { Expand-Archive -LiteralPath $zip -DestinationPath $out -Force }
  catch {
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    [IO.Compression.ZipFile]::ExtractToDirectory($zip, $out)
  }
  $inner = Get-ChildItem -LiteralPath $out -Directory | Select-Object -First 1
  if (-not $inner) { Die 'بستهٔ Node خالی بود' }
  $dest = Join-Path $prefix 'runtime'
  if (Test-Path -LiteralPath $dest) { Remove-Item -LiteralPath $dest -Recurse -Force }
  New-Item -ItemType Directory -Force -Path $prefix | Out-Null
  Move-Item -LiteralPath $inner.FullName -Destination $dest
  Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue
  $exe = Join-Path $dest 'node.exe'
  if (-not (Test-Path -LiteralPath $exe)) { Die 'node.exe پیدا نشد' }
  Say ('   Node آمادهست: ' + (& $exe -v))
  return $exe
}
function Copy-Parts ([string] $prefix) {
  if ($prefix -eq $SrcDir) { Say '   پروژه همین‌جاست؛ کوپی لازم نیست'; return }
  New-Item -ItemType Directory -Force -Path $prefix | Out-Null
  foreach ($p in $AppParts) {
    $s = Join-Path $SrcDir $p
    if (-not (Test-Path -LiteralPath $s)) { continue }
    $d = Join-Path $prefix $p
    if (Test-Path -LiteralPath $d) { Remove-Item -LiteralPath $d -Recurse -Force }
    Copy-Item -LiteralPath $s -Destination $d -Recurse -Force
  }
  $up = Join-Path $prefix 'uploads'
  New-Item -ItemType Directory -Force -Path $up | Out-Null
  # داده‌ها فقط وقتی منتقل می‌شوند که مقصد خالی باشد: نصبِ اول آن‌ها را با
  # خودش می‌برد، نصبِ دوباره (به‌روزرسانی) روی داده‌های موجود نمی‌ریزد.
  foreach ($p in @('data.json', '.secret')) {
    $s = Join-Path $SrcDir $p
    $d = Join-Path $prefix $p
    if ((Test-Path -LiteralPath $s) -and -not (Test-Path -LiteralPath $d)) {
      Copy-Item -LiteralPath $s -Destination $d
      Say "   $p منتقل شد"
    }
  }
  $srcUp = Join-Path $SrcDir 'uploads'
  if (Test-Path -LiteralPath $srcUp) {
    foreach ($f in (Get-ChildItem -LiteralPath $srcUp -Force)) {
      $d = Join-Path $up $f.Name
      if (-not (Test-Path -LiteralPath $d)) { Copy-Item -LiteralPath $f.FullName -Destination $d -Recurse }
    }
  }
  Say "   فایل‌ها در $prefix نشستند"
}

function Show-Urls {
  Say ''
  Say "   روی همین دستگاه:  http://localhost:$Port"
  try {
    Get-NetIPAddress -AddressFamily IPv4 -ErrorAction Stop |
      Where-Object { $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*' } |
      ForEach-Object { Say "   در شبکهٔ محلی:     http://$($_.IPAddress):$Port" }
  } catch {
    (ipconfig) -split "`r?`n" | Where-Object { $_ -match 'IPv4' } | ForEach-Object {
      $ip = ($_ -split ':')[-1].Trim()
      if ($ip -and $ip -notlike '127.*') { Say "   در شبکهٔ محلی:     http://$ip`:$Port" }
    }
  }
}

# بازکردنِ پورت در فایروال — بی ادمین شکست می‌خورد و همان‌جا هشدار می‌دهد
function Open-Firewall {
  if (-not (Test-Admin)) { Warn "برای بازکردنِ پورت $Port در فایروال، نصاب را با «Run as administrator» اجرا کنید"; return }
  # A missing rule is not a problem, so the delete result is ignored.
  Invoke-Netsh @('advfirewall', 'firewall', 'delete', 'rule', "name=$RuleName") | Out-Null
  $fw = Invoke-Netsh @('advfirewall', 'firewall', 'add', 'rule', "name=$RuleName",
    'dir=in', 'action=allow', 'protocol=TCP', "localport=$Port")
  if ($fw.Code -eq 0) { Say "   فایروال: پورت $Port باز شد" }
  else { Warn 'بازکردنِ پورت در فایروال نشد (برای دسترسی از شبکه دستی بازش کنید)' }
}

# دو راه‌انداز: یکی برای دست (مرورگر را باز می‌کند)، یکی برای سرویس.
# متنِ خودِ .cmd عمداً ASCII و بی‌BOM است: cmd.exe با BOM سرِ فایل خط
# اول را اجرا نمی‌کند و پیامِ فارسی هم در کدپیجِ پیش‌فرض خوانا نیست.
function New-Launchers ([string] $prefix, [string] $node) {
  $hand = Join-Path $prefix 'messenger.cmd'
  @(
    '@echo off',
    'cd /d "%~dp0"',
    "set PORT=$Port",
    "start """" http://localhost:$Port",
    "echo Messenger is running on http://localhost:$Port",
    'echo Close this window to stop it.',
    "`"$node`" server.js",
    'pause'
  ) | Set-Content -LiteralPath $hand -Encoding ASCII
  $svc = Join-Path $prefix 'messenger-service.cmd'
  @(
    '@echo off',
    'cd /d "%~dp0"',
    "set PORT=$Port",
    "`"$node`" server.js"
  ) | Set-Content -LiteralPath $svc -Encoding ASCII
  return $hand
}
function New-Shortcut ([string] $lnk, [string] $target, [string] $workdir) {
  try {
    $ws = New-Object -ComObject WScript.Shell
    $sc = $ws.CreateShortcut($lnk)
    $sc.TargetPath = $target
    $sc.WorkingDirectory = $workdir
    $sc.Description = 'Messenger'
    $sc.Save()
    return $true
  } catch { return $false }
}

function Resolve-Prefix ([string] $fallback) {
  if ($Dir) { return [IO.Path]::GetFullPath($Dir) }
  return $fallback
}

function Invoke-Desktop {
  $prefix = Resolve-Prefix (Join-Path $env:LOCALAPPDATA 'Messenger')
  Step "جای‌گذاریِ فایل‌ها در $prefix"
  Copy-Parts $prefix
  Step 'بررسیِ Node'
  $node = Find-Node $prefix
  if (-not $node) { Say '   Nodeِ مناسب نبود؛ نسخهٔ قابل‌حمل نصب می‌شود'; $node = Install-Node $prefix }
  else { Say ("   $node  (" + (& $node -v) + ')') }

  Step 'ساختِ میان‌بر'
  $hand = New-Launchers $prefix $node
  $desk = [Environment]::GetFolderPath('Desktop')
  if (New-Shortcut (Join-Path $desk 'Messenger.lnk') $hand $prefix) { Say '   روی میزکار: Messenger' }
  $menu = Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs'
  if (Test-Path -LiteralPath $menu) {
    New-Shortcut (Join-Path $menu 'Messenger.lnk') $hand $prefix | Out-Null
    Say '   در منویِ استارت: Messenger'
  }
  Open-Firewall
  Step 'تمام شد'
  Show-Urls
}

function Invoke-Service {
  if (-not (Test-Admin)) { Die 'برای سرویسِ همیشه‌روشن، نصاب را با «Run as administrator» اجرا کنید (install\install.bat خودش می‌پرسد)' }
  $prefix = Resolve-Prefix (Join-Path $env:ProgramData 'Messenger')
  Step "جای‌گذاریِ فایل‌ها در $prefix"
  Copy-Parts $prefix
  Step 'بررسیِ Node'
  $node = Find-Node $prefix
  if (-not $node) { Say '   Nodeِ مناسب نبود؛ نسخهٔ قابل‌حمل نصب می‌شود'; $node = Install-Node $prefix }
  else { Say ("   $node  (" + (& $node -v) + ')') }
  New-Launchers $prefix $node | Out-Null
  $svc = Join-Path $prefix 'messenger-service.cmd'

  Step 'ثبتِ کارِ همیشه‌روشن (Scheduled Task)'
  # Only delete a task that exists; on a first install there is none, and the
  # "cannot find the file specified" it printed on stderr used to abort the
  # whole script one step before the finish line.
  if (Test-Task $TaskName) {
    Invoke-Task @('/End', '/TN', $TaskName) | Out-Null
    $del = Invoke-Task @('/Delete', '/TN', $TaskName, '/F')
    if ($del.Code -ne 0) { Warn 'کارِ قبلی پاک نشد؛ با همین ادامه می‌دهیم' }
  }
  $mk = Invoke-Task @('/Create', '/TN', $TaskName, '/TR', ('"' + $svc + '"'),
    '/SC', 'ONSTART', '/RU', 'SYSTEM', '/RL', 'HIGHEST', '/F')
  if ($mk.Code -ne 0) {
    Say ''
    if ($mk.Text) { Say ('   ' + $mk.Text) }
    Die 'ثبتِ Scheduled Task نشد. مطمئن شوید پنجره را به‌عنوان Administrator باز کرده‌اید.'
  }
  $run = Invoke-Task @('/Run', '/TN', $TaskName)
  if ($run.Code -ne 0) { Warn 'کار ساخته شد اما همین حالا اجرا نشد؛ با ریستِ ویندوز بالا می‌آید' }
  Say '   ثبت شد و همین حالا هم اجرا شد؛ بعد از هر ری‌استارت خودکار بالا می‌آید'
  Open-Firewall
  Step 'تمام شد'
  Say "   وضعیت:  schtasks /Query /TN $TaskName"
  Say "   خاموش:  schtasks /End /TN $TaskName"
  Show-Urls
}
function Invoke-Run {
  $prefix = Resolve-Prefix $SrcDir
  Step 'بررسیِ Node'
  $node = Find-Node $prefix
  if (-not $node) { Say '   Nodeِ مناسب نبود؛ نسخهٔ قابل‌حمل نصب می‌شود'; $node = Install-Node $prefix }
  else { Say ("   $node  (" + (& $node -v) + ')') }
  New-Item -ItemType Directory -Force -Path (Join-Path $prefix 'uploads') | Out-Null
  Step 'اجرا (برای بستن Ctrl+C)'
  Show-Urls
  Say ''
  $env:PORT = "$Port"
  Push-Location $prefix
  try { & $node 'server.js' } finally { Pop-Location }
}

function Invoke-Uninstall {
  Step 'حذفِ سرویس و میان‌برها'
  if (Test-Task $TaskName) {
    if (-not (Test-Admin)) { Die 'برای حذفِ Scheduled Task ادمین لازم است' }
    Invoke-Task @('/End', '/TN', $TaskName) | Out-Null
    Invoke-Task @('/Delete', '/TN', $TaskName, '/F') | Out-Null
    Say '   Scheduled Task پاک شد'
  }
  if (Test-Admin) {
    Invoke-Netsh @('advfirewall', 'firewall', 'delete', 'rule', "name=$RuleName") | Out-Null
    Say '   قانونِ فایروال پاک شد'
  }
  foreach ($p in @(
      (Join-Path ([Environment]::GetFolderPath('Desktop')) 'Messenger.lnk'),
      (Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs\Messenger.lnk'))) {
    if (Test-Path -LiteralPath $p) { Remove-Item -LiteralPath $p -Force }
  }
  Say '   میان‌برها پاک شدند'
  Say ''
  Say '   داده‌ها دست‌نخورده ماندند. اگر همه را می‌خواهید، خودتان پاک کنید:'
  Say ('     ' + (Join-Path $env:ProgramData 'Messenger') + '   یا   ' + (Join-Path $env:LOCALAPPDATA 'Messenger'))
  Say '   (data.json و uploads و .secret همان‌جا هستند)'
}

function Show-Menu {
  Say ''
  Say '  ================  نصابِ پیام‌رسان  ================'
  Say '   ۱) سرورِ همیشه‌روشن (بعد از ری‌استارت هم بالا می‌آید)'
  Say '   ۲) نصب روی این کامپیوتر + میان‌بر'
  Say '   ۳) فقط همین حالا اجرا کن (بدون نصب)'
  Say '   ۴) حذفِ سرویس و میان‌برها'
  Say '   ۵) بیرون'
  Say '  =================================================='
  $a = Read-Host '  انتخاب [1-5]'
  switch ($a) {
    '1' { return 'service' } '2' { return 'desktop' }
    '3' { return 'run' }     '4' { return 'uninstall' }
    default { exit 0 }
  }
}

Say "پیام‌رسان — نصابِ ویندوز  (پورت $Port)"
if (-not (Test-Path -LiteralPath (Join-Path $SrcDir 'server.js'))) {
  Die 'server.js پیدا نشد؛ install.ps1 باید داخلِ پوشهٔ پروژه بماند'
}
if ($Mode -eq 'menu') { $Mode = Show-Menu }

switch ($Mode) {
  'service'   { Invoke-Service }
  'desktop'   { Invoke-Desktop }
  'run'       { Invoke-Run }
  'uninstall' { Invoke-Uninstall }
}
Say ''
