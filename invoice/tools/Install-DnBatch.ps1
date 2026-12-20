[CmdletBinding()]
param(
    [string]$HelperDirectory = 'D:\IBA OFFICE\print-helper',
    [string]$Python = 'python'
)
$ErrorActionPreference = 'Stop'
$main = Join-Path $HelperDirectory 'iba-print-helper.ps1'
if (!(Test-Path -LiteralPath $main -PathType Leaf)) { throw 'Select the folder containing iba-print-helper.ps1.' }
$runtime = (Get-Command $Python -CommandType Application | Select-Object -First 1).Source
$dependency = Join-Path $HelperDirectory 'dn-python'
if (!(Test-Path -LiteralPath (Join-Path $dependency 'pypdf-7.4.2.dist-info') -PathType Container)) {
    & $runtime -m pip install --target $dependency --disable-pip-version-check 'pypdf==7.4.2'
    if ($LASTEXITCODE) { throw 'Could not install the DN PDF dependency.' }
}
@('@echo off', 'setlocal', 'set "PYTHONPATH=%~dp0dn-python"', ('"' + $runtime + '" %*')) |
    Set-Content -LiteralPath (Join-Path $HelperDirectory 'dn-python.cmd') -Encoding Ascii

foreach ($name in @('Prepare-DnBatch.ps1', 'Invoke-DnBatchWorker.ps1', 'iba-dn-batch.ps1')) {
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot $name) -Destination (Join-Path $HelperDirectory $name)
}

$script = [IO.File]::ReadAllText($main)
if (!$script.Contains('# IBA DN route')) {
    $anchor = '        if ($path -eq ''/scan-batch'' -and $req.HttpMethod -eq ''POST'') {'
    if (!$script.Contains($anchor)) { throw 'This version of the print helper has no matching scan route. It was left unchanged.' }
    $route = @'
        # IBA DN route
        if ($path -eq '/dn-batch' -and $req.HttpMethod -eq 'POST') {
            try {
                if ($req.ContentLength64 -lt 1 -or $req.ContentLength64 -gt 131072) { throw 'Invalid DN request length.' }
                $reader = New-Object IO.StreamReader($req.InputStream, $req.ContentEncoding)
                try { $request = $reader.ReadToEnd() | ConvertFrom-Json -ErrorAction Stop } finally { $reader.Dispose() }
                if (!(Get-Command Invoke-IbaDnBatch -ErrorAction SilentlyContinue)) { . (Join-Path $Here 'iba-dn-batch.ps1') }
                Json $ctx 200 (Invoke-IbaDnBatch $request)
            } catch { Json $ctx 400 @{ ok = $false; error = $_.Exception.Message } }
            continue
        }
'@
    $updated = $script.Replace($anchor, $route + [Environment]::NewLine + $anchor)
} else { $updated = $script }
if (!$updated.Contains('# IBA DN stamp route')) {
    $stampAnchor = '        # IBA DN route'
    $stampRoute = @'
        # IBA DN stamp route
        if ($path -eq '/dn-stamp' -and $req.HttpMethod -eq 'POST') {
            try {
                if (!(Get-Command Save-IbaDnStamp -ErrorAction SilentlyContinue)) { . (Join-Path $Here 'iba-dn-batch.ps1') }
                Json $ctx 200 (Save-IbaDnStamp $req)
            } catch { Json $ctx 400 @{ ok = $false; error = $_.Exception.Message } }
            continue
        }
'@
    $updated = $updated.Replace($stampAnchor, $stampRoute + [Environment]::NewLine + $stampAnchor)
}
if ($updated -ne $script) {
    $errors = $null
    [void][Management.Automation.Language.Parser]::ParseInput($updated, [ref]$null, [ref]$errors)
    if ($errors) { throw 'The updated print helper did not pass syntax validation.' }
    if (!(Test-Path -LiteralPath ($main + '.before-dn'))) { Copy-Item -LiteralPath $main -Destination ($main + '.before-dn') }
    [IO.File]::WriteAllText($main, $updated, (New-Object Text.UTF8Encoding($true)))
}
Write-Output 'DN installed. Restart the print helper once when there are no OCR or print jobs running.'
