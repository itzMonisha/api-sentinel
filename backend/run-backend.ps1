$ErrorActionPreference = "Stop"

$env:DB_HOST = "localhost"
$env:DB_PORT = "3307"
$env:DB_NAME = "api_sentinel"
$env:DB_USER = "sentinel_user"
$env:DB_PASSWORD = "monisha"
$env:REDIS_HOST = "localhost"
$env:REDIS_PORT = "6379"
$env:REDIS_PASSWORD = "local-redis-password-change-me"
$env:SPRING_PROFILES_ACTIVE = "local"

Write-Host "Starting API Sentinel backend with the local profile..."
@(
    Get-NetTCPConnection -LocalPort 8080 -State Listen -ErrorAction SilentlyContinue |
        Where-Object { $_.OwningProcess -and $_.OwningProcess -ne $PID } |
        Select-Object -ExpandProperty OwningProcess -Unique
) | ForEach-Object {
    $process = Get-Process -Id $_ -ErrorAction SilentlyContinue
    if ($process -and $process.ProcessName -eq "java") {
        Write-Host "Stopping existing Java process $($_) on port 8080..."
        Stop-Process -Id $_ -Force
    }
}
& .\mvnw.cmd spring-boot:run "-Dspring-boot.run.profiles=local"
