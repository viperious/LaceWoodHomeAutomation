<#
.SYNOPSIS
    Restores SSH access to the Snapmaker U1 for both computers, and optionally reboots it.

.DESCRIPTION
    The U1 discards system changes on reboot unless /oem/.debug exists, and a firmware
    upgrade removes that marker along with any installed keys. This script puts things back:

      1. installs the public keys of both computers in root's authorized_keys
      2. re-creates /oem/.debug so the keys (and the SSH host key) survive reboots
      3. with -Reboot: restarts the printer (refused while a print is active) and
         confirms key login still works afterwards

    It is safe to run repeatedly and safe to run during a print (without -Reboot).
    If key login no longer works, ssh asks for the printer's root password.

.EXAMPLE
    .\Restore-SnapmakerSsh.ps1
    .\Restore-SnapmakerSsh.ps1 -Reboot
    .\Restore-SnapmakerSsh.ps1 -ResetHostKey     # after a firmware upgrade changed the host key
#>
[CmdletBinding()]
param(
    [string]$PrinterHost = '192.168.1.23',
    [string]$User = 'root',
    # Restart the printer after restoring access, then verify key login.
    [switch]$Reboot,
    # Forget the saved host key first. Use only when you know the printer regenerated it
    # (firmware upgrade, or a reboot that happened while persistence was off).
    [switch]$ResetHostKey
)

$ErrorActionPreference = 'Stop'

# Public keys of the computers allowed to run commands on the printer.
$AuthorizedKeys = @(
    'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIMWE8bsQcyxXy0QRXwjNEV7LHt+/GFvEOfkpnnYDuk3f claude-deploy@viper-workstation'
    'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIKE/Hni+jP4lLb2tNXTqLOGFqQg+iD9DUL5jtblGsL5V viper@Cauley'
)

$target = "$User@$PrinterHost"
$sshOptions = @('-o', 'ConnectTimeout=8')

function Test-KeyLogin {
    & ssh @sshOptions -o BatchMode=yes $target 'echo ok' 2>$null | Out-Null
    return ($LASTEXITCODE -eq 0)
}

function Test-SshPort {
    $client = New-Object System.Net.Sockets.TcpClient
    try {
        $task = $client.ConnectAsync($PrinterHost, 22)
        return ($task.Wait(2000) -and $client.Connected)
    } catch {
        return $false
    } finally {
        $client.Close()
    }
}

function Get-PrintState {
    try {
        $reply = Invoke-RestMethod -Uri "http://${PrinterHost}:7125/printer/objects/query?print_stats" -TimeoutSec 6
        return $reply.result.status.print_stats.state
    } catch {
        return $null
    }
}

if ($ResetHostKey) {
    Write-Host "Forgetting the saved host key for $PrinterHost..."
    & ssh-keygen -R $PrinterHost | Out-Null
    $sshOptions += @('-o', 'StrictHostKeyChecking=accept-new')
}

# --- 1 + 2: install keys and enable persistence -------------------------------------
# The remote command deliberately contains no double quotes so it passes through
# Windows PowerShell's native-argument quoting unchanged.
$steps = @('mkdir -p ~/.ssh', 'chmod 700 ~/.ssh', 'touch ~/.ssh/authorized_keys')
foreach ($key in $AuthorizedKeys) {
    $steps += "(grep -qF '$key' ~/.ssh/authorized_keys || echo '$key' >> ~/.ssh/authorized_keys)"
}
$steps += @('chmod 600 ~/.ssh/authorized_keys', 'touch /oem/.debug', 'echo keys-installed: $(wc -l < ~/.ssh/authorized_keys)')
$remoteCommand = $steps -join ' && '

if (Test-KeyLogin) {
    Write-Host "Key login to $target works."
} else {
    Write-Host "Key login to $target failed - ssh will ask for the printer's root password."
}

& ssh @sshOptions $target $remoteCommand
if ($LASTEXITCODE -ne 0) {
    throw "Could not restore SSH access on $target (ssh exit code $LASTEXITCODE). If ssh reported a changed host key, re-run with -ResetHostKey."
}
Write-Host 'Keys installed and persistence enabled (/oem/.debug).'

if (-not $Reboot) { return }

# --- 3: reboot and verify ------------------------------------------------------------
$state = Get-PrintState
if ($null -eq $state) {
    throw 'Could not read the print state from Moonraker, so the reboot was skipped. Check the printer and reboot it manually if it is idle.'
}
if ($state -in 'printing', 'paused') {
    throw "The printer is $state - reboot skipped. Run again with -Reboot once the print has finished."
}

Write-Host "Printer state is '$state'. Rebooting..."
& ssh @sshOptions -o BatchMode=yes $target 'reboot' 2>$null | Out-Null

$deadline = (Get-Date).AddMinutes(1)
while ((Test-SshPort) -and (Get-Date) -lt $deadline) { Start-Sleep -Seconds 2 }

Write-Host 'Waiting for the printer to come back...'
$deadline = (Get-Date).AddMinutes(5)
while (-not (Test-SshPort)) {
    if ((Get-Date) -gt $deadline) { throw "The printer did not come back on $PrinterHost within 5 minutes." }
    Start-Sleep -Seconds 5
}
Start-Sleep -Seconds 5

if (Test-KeyLogin) {
    Write-Host 'Reboot complete - key login still works, so the keys persisted.'
} else {
    throw 'The printer is back, but key login failed. The host key or the installed keys did not survive the reboot: run this script again with -ResetHostKey and enter the root password.'
}
