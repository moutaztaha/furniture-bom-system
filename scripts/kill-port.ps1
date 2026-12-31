param(
    [Parameter(Mandatory=$true)]
    [int]$Port
)

Write-Host "Ensuring port $Port is free..."

$pids = @()

# Try using Get-NetTCPConnection first
try {
    $connections = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction Stop
    if ($connections) {
        $pids = $connections | Select-Object -ExpandProperty OwningProcess | Select-Object -Unique
    }
} catch {
    # Fallback to netstat parsing
    $lines = netstat -ano | Select-String ":$Port" | ForEach-Object { $_.Line }
    foreach ($line in $lines) {
        if ($line -match "\s+(\d+)\s*$") { $pids += [int]$Matches[1] }
    }
    $pids = $pids | Select-Object -Unique
}

if (-not $pids -or $pids.Count -eq 0) {
    Write-Host "No process found listening on port $Port."
    exit 0
}

foreach ($pidToKill in $pids) {
    try {
        $proc = Get-Process -Id $pidToKill -ErrorAction Stop
        Write-Host "Killing PID $pidToKill ($($proc.ProcessName)) on port $Port..."
        Stop-Process -Id $pidToKill -Force -ErrorAction SilentlyContinue
    } catch {
        Write-Warning "Failed to kill PID ${pidToKill}: $($_.Exception.Message)"
    }
}

Write-Host "Port $Port is now free."