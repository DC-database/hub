param([Parameter(Mandatory)][string]$BatchDirectory)

$ErrorActionPreference = 'Stop'
$request = Get-Content -LiteralPath (Join-Path $BatchDirectory 'request.json') -Raw | ConvertFrom-Json
$list = Join-Path $BatchDirectory 'list.csv'
$stage = Join-Path $BatchDirectory 'stage'
$resultFile = Join-Path $BatchDirectory 'result.json'
$helper = Join-Path $PSScriptRoot 'Prepare-DnBatch.ps1'
$config = @{
    List = $list; Stage = $stage; ScanFolder = $request.scanFolder; InvoiceFolder = $request.invoiceFolder
    Python = Join-Path $PSScriptRoot 'dn-python.cmd'
    OcrModule = Join-Path $PSScriptRoot 'iba-scan-batch.ps1'
}
try {
    if ($request.action -eq 'publish') {
        & $helper @config -Publish -ConfirmedBatch | Out-Null
        $result = @{ state = 'published' }
    } else {
        Get-Content -LiteralPath (Join-Path $BatchDirectory 'request.json') -Raw | ConvertFrom-Json |
            Select-Object -ExpandProperty rows | Export-Csv -LiteralPath $list -NoTypeInformation -Encoding UTF8
        $overrides = @{}
        foreach ($choice in @($request.choices)) {
            if ($choice.Scan -and $choice.Filename) { $overrides[[string]$choice.Scan] = [string]$choice.Filename }
        }
        & $helper @config -ScanNames @($request.scans) -MatchOverrides $overrides | Out-Null
        $rows = @(Import-Csv -LiteralPath (Join-Path $stage 'DN-review.csv'))
        $ready = @($rows | Where-Object Status -eq 'Ready')
        $state = if ($rows.Count -eq @($request.rows).Count -and $ready.Count -eq $rows.Count) { 'ready' } else { 'review' }
        $result = @{ state = $state; rows = $rows }
    }
} catch {
    $result = @{ state = 'error'; error = $_.Exception.Message }
}
$temp = $resultFile + '.tmp'
$result | ConvertTo-Json -Depth 6 -Compress | Set-Content -LiteralPath $temp -Encoding UTF8
[IO.File]::Move($temp, $resultFile)
