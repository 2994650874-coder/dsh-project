[CmdletBinding()]
param(
    [Parameter(Mandatory)] [ValidateRange(1, 65535)] [int]$Port,
    [Parameter(Mandatory)] [string]$DshHome
)

$ErrorActionPreference = 'Stop'
$base = "http://127.0.0.1:$Port"
$container = Join-Path (Resolve-Path -LiteralPath $DshHome).ProviderPath 'project-container'
$failed = 0

function Invoke-ReadCheck([string]$Label, [scriptblock]$Check) {
    try {
        $detail = & $Check
        Write-Host "PASS $Label ($detail)"
    } catch {
        $script:failed++
        Write-Host "FAIL $Label ($($_.Exception.Message))"
    }
}

$registry = $null
Invoke-ReadCheck 'Project registry' {
    $script:registry = Invoke-RestMethod "$base/project-ui/projects" -TimeoutSec 5
    if ($registry.projects -isnot [array]) { throw 'Expected a project list.' }
    return "$($registry.projects.Count) projects"
}
Invoke-ReadCheck 'Shared model settings' {
    $data = Invoke-RestMethod "$base/project-ui/models" -TimeoutSec 5
    if (-not $data.settings.embed.provider -or -not $data.settings.rerank.mode -or $data.providers -isnot [array]) {
        throw 'Expected embedding, rerank and provider fields.'
    }
    return 'configuration available'
}
Invoke-ReadCheck 'Memory settings' {
    $data = Invoke-RestMethod "$base/project-memory/config" -TimeoutSec 5
    if ($data.policy.autoRecall -isnot [bool] -or $data.policy.recallLimit -notin (1..5) -or
        $data.policy.captureMode -notin @('turn', 'interval')) {
        throw 'Expected a valid recall and extraction policy.'
    }
    return 'policy available'
}
foreach ($project in $registry.projects) {
    $id = [string]$project.id
    if ($id -notmatch '^[a-zA-Z0-9_-]+$') {
        Write-Host 'FAIL Unexpected project identifier'
        $failed++
        continue
    }
    $path = Join-Path $container $id
    Invoke-ReadCheck "Project instructions for $id" {
        $data = Invoke-RestMethod "$base/project-ui/instructions?projectId=$id" -TimeoutSec 5
        foreach ($section in @('preference', 'direction', 'prohibition')) {
            if ($data.sections.$section -isnot [string]) { throw "Missing instruction section $section." }
        }
        return 'three sections available'
    }
    if (Test-Path -LiteralPath (Join-Path $path 'knowledge\knowledge-chunks.sqlite') -PathType Leaf) {
        Invoke-ReadCheck "Knowledge for $id" {
            $data = Invoke-RestMethod "$base/project-knowledge/projects/$id/bases" -TimeoutSec 10
            if ($data.ok -ne $true -or $data.value -isnot [array]) { throw 'Expected a base list.' }
            return "$($data.value.Count) bases"
        }
    } else { Write-Host "SKIP Knowledge for $id (no local index at the supplied path)" }
    if (Test-Path -LiteralPath (Join-Path $path 'memory\memory.sqlite') -PathType Leaf) {
        Invoke-ReadCheck "Memory for $id" {
            $data = Invoke-RestMethod "$base/project-memory/projects/$id/list" -TimeoutSec 10
            if ($data.memories -isnot [array] -or $data.sessions -isnot [array] -or $data.coreMemories -isnot [array]) {
                throw 'Expected memory, core candidate and source lists.'
            }
            return "$($data.memories.Count) records"
        }
    } else { Write-Host "SKIP Memory for $id (no local database at the supplied path)" }
}
if ($registry -and $registry.projects.Count -eq 0) { Write-Host 'SKIP per-project checks (no projects registered)' }
exit $(if ($failed) { 1 } else { 0 })

