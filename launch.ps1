# One-click launcher for Fungus 365 (used by the desktop shortcut).
# Starts the little server in the background if it isn't running, then opens the app in its own window.
# Opens the online version, so the PC doesn't need to run a server and it matches your phone.
# (To use the old PC-only version instead, run start.bat.)
$url = 'https://marcusmgto.github.io/fungus365/'

$edge = @(
  "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe",
  "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe"
) | Where-Object { Test-Path $_ } | Select-Object -First 1

# A slim window docked to the right edge of the main screen.
$Width = 440
Add-Type -AssemblyName System.Windows.Forms
$area = [System.Windows.Forms.Screen]::PrimaryScreen.WorkingArea
$x = $area.Right - $Width
$h = $area.Height

if ($edge) {
  # Its own little profile so the size/position always apply and it gets its own taskbar button.
  $profileDir = Join-Path $env:LOCALAPPDATA 'ToadstoolCalendar\EdgeProfile'
  Start-Process $edge @(
    "--app=$url", "--user-data-dir=`"$profileDir`"",
    "--window-size=$Width,$h", "--window-position=$x,$($area.Top)",
    '--no-first-run', '--no-default-browser-check'
  )
} else {
  Start-Process $url
}
