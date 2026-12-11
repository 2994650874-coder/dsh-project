[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
foreach ($name in @('dsh-project-core', 'dsh-project-knowledge')) {
    Push-Location -LiteralPath (Join-Path $PSScriptRoot "packages/$name")
    try {
        if (Test-Path -LiteralPath 'pnpm-lock.yaml') { pnpm install --frozen-lockfile }
        else { pnpm install }
        if ($LASTEXITCODE -ne 0) { throw "Dependency installation failed for $name." }
    } finally {
        Pop-Location
    }
}

$children = Join-Path $PSScriptRoot 'packages/dsh-project/node_modules/@local'
New-Item -ItemType Directory -Path $children -Force | Out-Null
foreach ($name in @('dsh-project-core', 'dsh-project-ui', 'dsh-project-memory', 'dsh-project-knowledge')) {
    $from = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot "packages/$name")).ProviderPath
    $to = Join-Path $children $name
    if (Test-Path -LiteralPath $to) {
        $existing = Get-Item -LiteralPath $to
        if ($existing.LinkType -ne 'Junction' -or $existing.Target -ne $from) {
            throw "Unexpected existing component path: $to"
        }
    } else {
        New-Item -ItemType Junction -Path $to -Target $from | Out-Null
    }
}
