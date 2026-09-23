param(
    [Parameter(Mandatory = $true)][string]$RuntimeZip,
    [switch]$SkipInstall
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$projectRoot = [System.IO.Path]::GetFullPath((Split-Path -Parent $PSScriptRoot))
$archivePath = [System.IO.Path]::GetFullPath($RuntimeZip)
$stage = [System.IO.Path]::GetFullPath((Join-Path $projectRoot 'desktop\staging'))
$expectedStage = [System.IO.Path]::GetFullPath((Join-Path $projectRoot 'desktop\staging'))
if ($stage -ne $expectedStage -or -not $stage.StartsWith($projectRoot + [System.IO.Path]::DirectorySeparatorChar, [System.StringComparison]::OrdinalIgnoreCase)) {
    throw 'Invalid staging path'
}
if (-not (Test-Path -LiteralPath $archivePath -PathType Leaf)) {
    throw "Runtime archive not found: $archivePath"
}

if (-not $SkipInstall) {
    Push-Location (Join-Path $projectRoot 'frontend')
    try {
        npm ci
        if ($LASTEXITCODE -ne 0) { throw 'Frontend dependency installation failed' }
    } finally { Pop-Location }
    Push-Location (Join-Path $projectRoot 'desktop')
    try {
        npm ci
        if ($LASTEXITCODE -ne 0) { throw 'Electron dependency installation failed' }
    } finally { Pop-Location }
}

Push-Location (Join-Path $projectRoot 'frontend')
try {
    npm run build
    if ($LASTEXITCODE -ne 0) { throw 'Frontend build failed' }
} finally { Pop-Location }

if (Test-Path -LiteralPath $stage) {
    Remove-Item -LiteralPath $stage -Recurse -Force
}
[System.IO.Directory]::CreateDirectory($stage) | Out-Null
$backendSource = Join-Path $projectRoot 'backend\app'
$backendDestination = Join-Path $stage 'Efood-agent\backend\app'
[System.IO.Directory]::CreateDirectory($backendDestination) | Out-Null
Get-ChildItem -LiteralPath $backendSource -Recurse -File | Where-Object { $_.Extension -eq '.py' } | ForEach-Object {
    $relative = $_.FullName.Substring($backendSource.Length + 1)
    $destination = Join-Path $backendDestination $relative
    [System.IO.Directory]::CreateDirectory([System.IO.Path]::GetDirectoryName($destination)) | Out-Null
    Copy-Item -LiteralPath $_.FullName -Destination $destination -Force
}

$frontendSource = Join-Path $projectRoot 'frontend\dist'
$frontendDestination = Join-Path $stage 'frontend'
[System.IO.Directory]::CreateDirectory($frontendDestination) | Out-Null
Copy-Item -Path (Join-Path $frontendSource '*') -Destination $frontendDestination -Recurse -Force

$archive = [System.IO.Compression.ZipFile]::OpenRead($archivePath)
try {
    $prefix = 'Zhonghui-AI-Bid-Agent-20260923/local-python/'
    $runtimeRoot = [System.IO.Path]::GetFullPath((Join-Path $stage 'local-python'))
    [System.IO.Directory]::CreateDirectory($runtimeRoot) | Out-Null
    $count = 0
    foreach ($entry in $archive.Entries) {
        if (-not $entry.FullName.StartsWith($prefix, [System.StringComparison]::Ordinal)) { continue }
        $relative = $entry.FullName.Substring($prefix.Length)
        if (-not $relative -or $relative.EndsWith('/')) { continue }
        $destination = [System.IO.Path]::GetFullPath((Join-Path $runtimeRoot ($relative -replace '/', '\')))
        if (-not $destination.StartsWith($runtimeRoot + [System.IO.Path]::DirectorySeparatorChar, [System.StringComparison]::OrdinalIgnoreCase)) {
            throw "Unsafe runtime archive path: $($entry.FullName)"
        }
        [System.IO.Directory]::CreateDirectory([System.IO.Path]::GetDirectoryName($destination)) | Out-Null
        $inputStream = $entry.Open()
        try {
            $outputStream = [System.IO.File]::Create($destination)
            try { $inputStream.CopyTo($outputStream) }
            finally { $outputStream.Dispose() }
        } finally { $inputStream.Dispose() }
        $count++
    }
    if ($count -lt 1000) { throw "Runtime archive is incomplete: $count files" }
} finally { $archive.Dispose() }

$pythonExe = Join-Path $stage 'local-python\python.exe'
$previousStorage = $env:OBJECT_STORAGE_ROOT
$env:OBJECT_STORAGE_ROOT = Join-Path $stage 'preflight-objects'
Push-Location (Join-Path $stage 'Efood-agent\backend')
try {
    & $pythonExe -c 'import app.main; import app.local_scheduler'
    if ($LASTEXITCODE -ne 0) { throw 'Bundled Python preflight failed' }
    Write-Host 'Bundled Python imports passed'
} finally {
    Pop-Location
    if ($null -eq $previousStorage) { Remove-Item Env:OBJECT_STORAGE_ROOT -ErrorAction SilentlyContinue }
    else { $env:OBJECT_STORAGE_ROOT = $previousStorage }
}

Push-Location (Join-Path $projectRoot 'desktop')
try {
    $previousElectronMirror = $env:ELECTRON_MIRROR
    $env:ELECTRON_MIRROR = 'https://npmmirror.com/mirrors/electron/'
    npm run dist:win
    if ($LASTEXITCODE -ne 0) { throw 'Windows packaging failed' }
} finally {
    if ($null -eq $previousElectronMirror) { Remove-Item Env:ELECTRON_MIRROR -ErrorAction SilentlyContinue }
    else { $env:ELECTRON_MIRROR = $previousElectronMirror }
    Pop-Location
}

$desktopVersion = (Get-Content -LiteralPath (Join-Path $projectRoot 'desktop\package.json') -Raw | ConvertFrom-Json).version
$zipPath = Join-Path $projectRoot "release\Zhonghui-Bid-Agent-$desktopVersion-win-x64.zip"
if (-not (Test-Path -LiteralPath $zipPath -PathType Leaf)) { throw 'Windows ZIP package is missing' }
$zip = [System.IO.Compression.ZipFile]::OpenRead($zipPath)
try {
    $names = @{}
    foreach ($entry in $zip.Entries) { $names[$entry.FullName] = $true }
    foreach ($required in @('中徽招标智能体.exe', '启动说明.txt', 'resources/local-python/python.exe', 'resources/frontend/index.html')) {
        if (-not $names.ContainsKey($required)) { throw "Windows ZIP package is incomplete: $required" }
    }
    Write-Host "Windows ZIP contents passed ($($zip.Entries.Count) entries)"
} finally { $zip.Dispose() }

Get-ChildItem -LiteralPath (Join-Path $projectRoot 'release') -File |
    Where-Object { $_.Extension -in @('.exe', '.zip') } |
    Select-Object FullName, Length
