[CmdletBinding()]
param(
    [ValidateRange(1, 65535)] [int]$Port,
    [string]$DshHome,
    [string]$DshExecutable
)

$ErrorActionPreference = 'Stop'
if ($PSBoundParameters.ContainsKey('Port') -ne [bool]$DshHome) {
    throw 'Provide both -Port and -DshHome for the restart check.'
}

$failed = [Collections.Generic.List[string]]::new()
function Invoke-Verification([string]$Label, [string]$Directory, [scriptblock]$Run) {
    Write-Host "=== $Label ==="
    Push-Location -LiteralPath $Directory
    try {
        $global:LASTEXITCODE = 0
        & $Run
        if ($global:LASTEXITCODE -ne 0) { $failed.Add($Label) }
    } catch {
        Write-Warning $_.Exception.Message
        $failed.Add($Label)
    } finally {
        Pop-Location
    }
}

$packages = Join-Path $PSScriptRoot 'packages'
foreach ($package in @('dsh-project-core','dsh-project-ui','dsh-project-knowledge','dsh-project-memory')) {
    Invoke-Verification $package (Join-Path $packages $package) {
        $files = @(Get-ChildItem -LiteralPath 'test' -Recurse -File -Filter '*.test.mjs' | Sort-Object FullName)
        if (!$files.Count) { throw 'No offline test files found.' }
        $paths = @($files.FullName)
        node --test @paths
    }
}
if ($Port) {
    Invoke-Verification 'Restart check' $PSScriptRoot {
        pwsh -NoProfile -File (Join-Path $PSScriptRoot 'verify-after-restart.ps1') -Port $Port -DshHome $DshHome
    }
} else {
    Write-Host 'SKIP restart check. Supply -Port and -DshHome.'
}
if ($DshExecutable) {
    $resolved = (Resolve-Path -LiteralPath $DshExecutable).ProviderPath
    Invoke-Verification 'Isolated project lifecycle' $PSScriptRoot {
        node verify-project-isolated.mjs $resolved
    }
    Invoke-Verification 'Headless project instructions' $PSScriptRoot {
        node verify-project-instructions-headless.mjs $resolved
    }
} else {
    Write-Host 'SKIP isolated host check. Supply -DshExecutable.'
}
if ($failed.Count) {
    Write-Host ('FAILED: ' + ($failed -join ', '))
    exit 1
}
Write-Host 'Selected checks passed. See the acceptance guide for manual and release checks.'

