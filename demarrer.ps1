param([int]$Port = 3000)

$ErrorActionPreference = 'Stop'
Push-Location -LiteralPath $PSScriptRoot
try {
    if (-not (Test-Path -LiteralPath '.env')) {
        function New-Secret([int]$Length) {
            $bytes = New-Object byte[] $Length
            $generator = [System.Security.Cryptography.RandomNumberGenerator]::Create()
            try { $generator.GetBytes($bytes) } finally { $generator.Dispose() }
            return [System.BitConverter]::ToString($bytes).Replace('-', '').ToLowerInvariant()
        }

        $config = Get-Content -LiteralPath '.env.example' -Raw
        $config = $config -replace '(?m)^POSTGRES_PASSWORD=\r?$', "POSTGRES_PASSWORD=$(New-Secret 24)"
        $config = $config -replace '(?m)^JWT_SECRET=\r?$', "JWT_SECRET=$(New-Secret 48)"
        $config = $config -replace '(?m)^ADMIN_PASSWORD=\r?$', "ADMIN_PASSWORD=$(New-Secret 16)"
        $config = $config -replace '(?m)^DEMO_PASSWORD=\r?$', "DEMO_PASSWORD=$(New-Secret 16)"
        $config = $config -replace '(?m)^WEB_PORT=3000\r?$', "WEB_PORT=$Port"
        Set-Content -LiteralPath '.env' -Value $config -Encoding Ascii
    }

    docker compose up --build --detach --wait
    if ($LASTEXITCODE -ne 0) { throw 'Impossible de demarrer CloudOps Manager avec Docker Compose.' }

    $portSetting = Select-String -LiteralPath '.env' -Pattern '^WEB_PORT=(\d+)$' | Select-Object -First 1
    $configuredPort = if ($portSetting) { $portSetting.Matches[0].Groups[1].Value } else { 3000 }
    Write-Host "CloudOps Manager est disponible sur http://localhost:$configuredPort"
    Write-Host 'Les identifiants du compte initial se trouvent dans .env (ADMIN_EMAIL et ADMIN_PASSWORD).'
    Write-Host 'Comptes de demonstration : devops@cloudops.local et viewer@cloudops.local (mot de passe : DEMO_PASSWORD dans .env).'
} finally {
    Pop-Location
}
