# Loaded by the existing authenticated localhost helper. INV and SRV use their existing handlers.
$script:IbaDnRoot = Join-Path $DataDir 'dn-batches'
$script:IbaDnSource = 'C:\Users\Irwin\Desktop\Document Controller\12 - Tempory scan\09 - DN'

function Get-IbaDnScans {
    @(Get-ChildItem -LiteralPath $script:IbaDnSource -File -Filter 'DN_*.pdf' |
        Where-Object Name -Match '^DN_[^\.]+\.pdf$')
}

function Start-IbaDnWorker($directory, $request) {
    $result = Join-Path $directory 'result.json'
    if (Test-Path -LiteralPath $result) { Remove-Item -LiteralPath $result }
    $request | ConvertTo-Json -Depth 6 -Compress | Set-Content -LiteralPath (Join-Path $directory 'request.json') -Encoding UTF8
    $worker = Join-Path $Here 'Invoke-DnBatchWorker.ps1'
    $job = Start-Process -FilePath 'powershell.exe' -ArgumentList @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', ('"' + $worker + '"'), ('"' + $directory + '"')) -WindowStyle Hidden -PassThru
    @{ pid = $job.Id; action = $request.action } | ConvertTo-Json -Compress |
        Set-Content -LiteralPath (Join-Path $directory 'job.json') -Encoding UTF8
}

function Invoke-IbaDnBatch($body) {
    $id = [string]$body.id
    if ($id -notmatch '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$') { throw 'Invalid DN batch ID.' }
    $dir = Join-Path $script:IbaDnRoot $id
    $statePath = Join-Path $dir 'batch.json'
    $jobPath = Join-Path $dir 'job.json'
    $resultPath = Join-Path $dir 'result.json'
    if ($body.action -eq 'start' -and !(Test-Path -LiteralPath $statePath)) {
        if (!(Test-Path -LiteralPath $script:IbaDnSource -PathType Container)) { throw 'The 09 - DN scan folder is unavailable.' }
        $rows = @($body.rows)
        if (!$rows.Count -or $rows.Count -gt 100) { throw 'A DN batch must contain 1 to 100 invoices.' }
        & (Join-Path $Here 'dn-python.cmd') -c 'import pypdf'
        if ($LASTEXITCODE) { throw 'The DN PDF dependency is unavailable. Run the DN helper installer.' }
        $null = New-Item -ItemType Directory -Path $dir -Force
        @{ rows = $rows; scanFolder = $script:IbaDnSource; invoiceFolder = $Folder; started = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() } |
            ConvertTo-Json -Depth 6 -Compress | Set-Content -LiteralPath $statePath -Encoding UTF8
    }
    if (!(Test-Path -LiteralPath $statePath)) {
        if ($body.action -eq 'cancel') { return @{ ok = $true; state = 'cancelled' } }
        throw 'DN batch not found on this PC.'
    }
    $batch = Get-Content -LiteralPath $statePath -Raw | ConvertFrom-Json
    if ($body.action -notin @('start','status','publish','retry','cancel')) { throw 'Unknown DN action.' }
    $result = if (Test-Path -LiteralPath $resultPath) { Get-Content -LiteralPath $resultPath -Raw | ConvertFrom-Json }
    $job = if (Test-Path -LiteralPath $jobPath) { Get-Content -LiteralPath $jobPath -Raw | ConvertFrom-Json }
    if ($body.action -eq 'cancel') {
        if ($job.action -eq 'publish' -or $result.state -eq 'published') { throw 'Publishing already started. Finish or retry publishing this batch.' }
        if (!$result -and $job -and (Get-Process -Id $job.pid -ErrorAction SilentlyContinue)) { throw 'OCR is still running. Wait until it finishes before cancelling.' }
        @{ state = 'cancelled' } | ConvertTo-Json -Compress | Set-Content -LiteralPath $resultPath -Encoding UTF8
        return @{ ok = $true; state = 'cancelled' }
    }
    if ($body.action -eq 'retry') {
        if ($result.state -notin @('review', 'error')) { throw 'Only a DN batch on hold can be retried.' }
        $previous = Get-Content -LiteralPath $jobPath -Raw | ConvertFrom-Json
        if ($previous.action -eq 'publish') {
            Start-IbaDnWorker $dir @{ action = 'publish'; scanFolder = $batch.scanFolder; invoiceFolder = $batch.invoiceFolder }
            return @{ ok = $true; state = 'publishing' }
        }
        $choices = @($body.choices | Where-Object { $_.Scan -and $_.Filename })
        if ($choices.Count -gt @($batch.rows).Count) { throw 'Too many manual matches.' }
        if ($batch.PSObject.Properties['choices']) { $batch.choices = $choices }
        else { $batch | Add-Member -NotePropertyName choices -NotePropertyValue $choices }
        $batch | ConvertTo-Json -Depth 6 -Compress | Set-Content -LiteralPath $statePath -Encoding UTF8
        $stage = Join-Path $dir 'stage'
        if (Test-Path -LiteralPath $stage) { Move-Item -LiteralPath $stage -Destination (Join-Path $dir ('review-' + [guid]::NewGuid().ToString('N'))) }
        Remove-Item -LiteralPath $resultPath, $jobPath
        $result = $null
    }
    if ($body.action -eq 'publish' -and $result.state -eq 'ready') {
        Start-IbaDnWorker $dir @{ action = 'publish'; scanFolder = $batch.scanFolder; invoiceFolder = $batch.invoiceFolder }
        return @{ ok = $true; state = 'publishing' }
    }
    if ($result) { return @{ ok = $true; state = $result.state; rows = $result.rows; error = $result.error } }
    if (Test-Path -LiteralPath $jobPath) {
        $job = Get-Content -LiteralPath $jobPath -Raw | ConvertFrom-Json
        if (!(Get-Process -Id $job.pid -ErrorAction SilentlyContinue)) {
            $result = @{ state = 'error'; error = 'The DN worker stopped before returning a result. Retry the batch.' }
            $result | ConvertTo-Json -Compress | Set-Content -LiteralPath $resultPath -Encoding UTF8
            return @{ ok = $true; state = $result.state; error = $result.error }
        }
        return @{ ok = $true; state = $(if ($job.action -eq 'publish') { 'publishing' } else { 'processing' }) }
    }
    if ($body.action -eq 'publish') { throw 'The DN batch is not ready to publish.' }

    $scans = @(Get-IbaDnScans | Where-Object {
        ([DateTimeOffset]$_.LastWriteTimeUtc).ToUnixTimeMilliseconds() -ge $batch.started
    })
    $expected = @($batch.rows).Count
    if ($scans.Count -ne $expected -or @($scans | Where-Object { ([datetime]::UtcNow - $_.LastWriteTimeUtc).TotalSeconds -lt 10 -or $_.Length -eq 0 }).Count) {
        return @{ ok = $true; state = 'waiting'; received = $scans.Count; expected = $expected }
    }
    Start-IbaDnWorker $dir @{ action = 'prepare'; rows = $batch.rows; scans = @($scans.Name); scanFolder = $batch.scanFolder; invoiceFolder = $batch.invoiceFolder; choices = $batch.choices }
    @{ ok = $true; state = 'processing' }
}

function Save-IbaDnStamp($request) {
    $name = [string]$request.QueryString['name']
    $expected = [string]$request.QueryString['sha256']
    if ($name -notmatch '^[^<>:"/\\|?*\x00-\x1f]+\.pdf$' -or $name -match '^[ .]|[ .]\.pdf$' -or
        $name -match '^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])\.' -or $expected -notmatch '^[a-fA-F0-9]{64}$') {
        throw 'Invalid DN PDF name or source fingerprint.'
    }
    if ($request.ContentLength64 -lt 5 -or $request.ContentLength64 -gt 100MB) { throw 'Invalid stamped PDF size.' }
    $file = Join-Path $Folder $name
    $temp = Join-Path $Folder ('.dn-stamp-' + [guid]::NewGuid().ToString('N') + '.pdf')
    try {
        $output = [IO.File]::Open($temp, [IO.FileMode]::CreateNew)
        try { $request.InputStream.CopyTo($output); $output.Flush() } finally { $output.Dispose() }
        $validator = @'
import sys
from pypdf import PdfReader
original, stamped = (PdfReader(p, strict=True) for p in sys.argv[1:])
if not (original.metadata or {}).get('/IBA_DN_Prepared') == '1':
    raise ValueError('The source is not a combined DN invoice.')
if len(original.pages) != len(stamped.pages) or len(original.pages) < 2:
    raise ValueError('The stamp changed the number of pages.')
if not (stamped.metadata or {}).get('/IBA_DN_Prepared') == '1':
    raise ValueError('The stamped PDF is missing its DN marker.')
'@
        $validator | & (Join-Path $Here 'dn-python.cmd') - $file $temp
        if ($LASTEXITCODE) { throw 'The stamped DN PDF did not verify.' }
        if ((Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash -ne $expected) { throw 'The invoice PDF changed while the ESN was being saved.' }
        $backup = Join-Path $DataDir ('dn-original-' + $expected.ToLowerInvariant() + '.pdf')
        [IO.File]::Replace($temp, $file, $backup)
        @{ ok = $true }
    } finally {
        if (Test-Path -LiteralPath $temp) { Remove-Item -LiteralPath $temp }
    }
}
