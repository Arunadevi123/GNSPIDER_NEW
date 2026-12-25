# Starts the GNSpider backend with the private recruitment settings loaded from recruitment-secrets.env.
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
$secrets = Join-Path $PSScriptRoot 'recruitment-secrets.env'
if (Test-Path $secrets) {
    foreach ($line in Get-Content $secrets) {
        $line = $line.Trim()
        if (-not $line -or $line.StartsWith('#') -or -not $line.Contains('=')) { continue }
        $name, $value = $line.Split('=', 2)
        $value = $value.Trim()
        if ($value) { [Environment]::SetEnvironmentVariable($name.Trim(), $value, 'Process'); Write-Host "Loaded $($name.Trim())" }
        else { Write-Host "Not set: $($name.Trim())" -ForegroundColor Yellow }
    }
} else {
    Write-Host 'recruitment-secrets.env not found: AI screening and email sending stay off.' -ForegroundColor Yellow
}
mvn spring-boot:run
