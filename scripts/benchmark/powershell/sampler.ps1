param(
  [int]$ServerPid = 0,
  [int]$IntervalMs = 2000,
  [string]$DbPath = "",
  [string]$Drive = "D",
  [int]$MaxMinutes = 120
)

$ErrorActionPreference = "SilentlyContinue"
$deadline = (Get-Date).AddMinutes($MaxMinutes)
$driveInfo = $null

while ((Get-Date) -lt $deadline) {
  $ts = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()

  $proc = Get-Process -Id $ServerPid -ErrorAction SilentlyContinue
  if (-not $proc) {
    Write-Output "$ts,GONE,0,0,0,0,0,0,0,0,0"
    Start-Sleep -Milliseconds $IntervalMs
    continue
  }

  $cpuSec = 0
  if ($null -ne $proc.CPU) { $cpuSec = [double]$proc.CPU }
  $ws = [double]$proc.WorkingSet64
  $priv = [double]$proc.PrivateMemorySize64
  $threads = $proc.Threads.Count
  $handles = $proc.HandleCount

  $nodeWs = 0
  $nodes = Get-Process -Name node -ErrorAction SilentlyContinue
  if ($nodes) {
    $nodeWs = ($nodes | Measure-Object -Property WorkingSet64 -Sum).Sum
    if ($null -eq $nodeWs) { $nodeWs = 0 }
  }

  if ($null -eq $driveInfo) { $driveInfo = New-Object System.IO.DriveInfo($Drive) }
  $diskFree = 0
  try { $diskFree = [double]$driveInfo.AvailableFreeSpace } catch { $diskFree = 0 }

  $db = 0; $wal = 0; $shm = 0
  if ($DbPath -ne "" ) {
    if (Test-Path -LiteralPath $DbPath) { $db = (Get-Item -LiteralPath $DbPath).Length }
    if (Test-Path -LiteralPath "$DbPath-wal") { $wal = (Get-Item -LiteralPath "$DbPath-wal").Length }
    if (Test-Path -LiteralPath "$DbPath-shm") { $shm = (Get-Item -LiteralPath "$DbPath-shm").Length }
  }

  Write-Output "$ts,$cpuSec,$ws,$priv,$threads,$handles,$nodeWs,$diskFree,$db,$wal,$shm"
  Start-Sleep -Milliseconds $IntervalMs
}
