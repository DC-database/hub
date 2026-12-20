[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$List,
    [Parameter(Mandatory)][string]$Stage,
    [string]$ScanFolder = 'C:\Users\Irwin\Desktop\Document Controller\12 - Tempory scan\09 - DN',
    [string]$InvoiceFolder = 'C:\Users\Irwin\OneDrive - IBA\DC Files\INVOICE',
    [string]$OcrModule = 'D:\IBA OFFICE\print-helper\iba-scan-batch.ps1',
    [string]$Python = 'python',
    [switch]$Publish,
    [switch]$ConfirmedBatch,
    [string[]]$ScanNames,
    [hashtable]$MatchOverrides = @{}
)

$ErrorActionPreference = 'Stop'
$culture = [Globalization.CultureInfo]::InvariantCulture
$source = (Get-Item -LiteralPath $ScanFolder).FullName
$destination = (Get-Item -LiteralPath $InvoiceFolder).FullName
$workspace = [IO.Path]::GetFullPath($Stage)
$manifest = Join-Path $workspace 'DN-review.csv'

function Resolve-Invoice([string]$name) {
    if ($name -notmatch '^[^<>:"/\\|?*\x00-\x1f]+\.pdf$' -or
        $name -match '^[ .]|[ .]\.pdf$' -or
        $name -match '^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])\.') {
        throw "Invalid invoice PDF filename: $name"
    }
    Join-Path $destination $name
}

function Get-Fingerprint([string]$path) {
    $stream = [IO.File]::OpenRead((Resolve-LongPath $path))
    $sha = [Security.Cryptography.SHA256]::Create()
    try { [BitConverter]::ToString($sha.ComputeHash($stream)).Replace('-', '') }
    finally { $sha.Dispose(); $stream.Dispose() }
}
function Resolve-LongPath([string]$path) {
    $full = [IO.Path]::GetFullPath($path)
    if ($full.StartsWith('\\?\')) { return $full }
    if ($full.StartsWith('\\')) { return '\\?\UNC\' + $full.Substring(2) }
    return '\\?\' + $full
}

if ($Publish) {
    $rows = @(Import-Csv -LiteralPath $manifest)
    $ready = @($rows | Where-Object Status -eq 'Ready')
    if (!$ready.Count) { throw 'There are no reviewed PDFs to publish.' }
    if (!$ConfirmedBatch -and !($PSCmdlet.ShouldContinue("Replace $($ready.Count) invoice PDF(s) with the reviewed DN copies?", 'Publish DN batch'))) { return }
    foreach ($row in $ready) {
        $target = Resolve-Invoice $row.Filename
        $prepared = Join-Path $workspace $row.Filename
        if ((Get-Fingerprint $prepared) -ne $row.PreparedHash) { throw "Prepared PDF changed: $($row.Filename)" }
        $currentHash = Get-Fingerprint $target
        if ($currentHash -notin @($row.InvoiceHash, $row.PreparedHash)) { throw "OneDrive PDF changed: $($row.Filename)" }
    }
    foreach ($row in $ready) {
        $target = Resolve-Invoice $row.Filename
        if ((Get-Fingerprint $target) -eq $row.PreparedHash) { continue }
        $temporary = Join-Path $destination ('.dn-' + [guid]::NewGuid().ToString('N') + '.pdf')
        $backup = Join-Path $workspace ('Original-' + $row.InvoiceHash + '.pdf')
        try {
            [IO.File]::Copy((Resolve-LongPath (Join-Path $workspace $row.Filename)), (Resolve-LongPath $temporary))
            if ((Get-Fingerprint $target) -ne $row.InvoiceHash) { throw "OneDrive PDF changed: $($row.Filename)" }
            [IO.File]::Replace((Resolve-LongPath $temporary), (Resolve-LongPath $target), (Resolve-LongPath $backup))
        } finally {
            [IO.File]::Delete((Resolve-LongPath $temporary))
        }
    }
    Write-Output "Published $($ready.Count) DN PDF(s). Verify the existing invoice links before sending for approval."
    return
}

if (Test-Path -LiteralPath $workspace) { throw 'Choose a new staging folder for this batch.' }
& $Python -c 'import pypdf'
if ($LASTEXITCODE) { throw 'The DN helper requires Python with the pypdf package.' }
. $OcrModule
if (!(Initialize-IbaOcr)) { throw 'Windows OCR is unavailable. No files were changed.' }

function Get-MatchKey([string]$po, [string]$amount) {
    $value = [decimal]0
    if ($po -notmatch '^\d{4,7}$' -or
        ![decimal]::TryParse($amount, [Globalization.NumberStyles]::Number, $culture, [ref]$value)) { return }
    $po + '|' + $value.ToString('F2', $culture)
}

$targets = @{}
$names = @{}
foreach ($row in @(Import-Csv -LiteralPath $List)) {
    $key = Get-MatchKey $row.PO $row.Amount
    $null = Resolve-Invoice $row.Filename
    if (!$key -or $names.ContainsKey($row.Filename)) { throw 'Every DN row needs a valid PO, amount and unique PDF filename.' }
    $names[$row.Filename] = $true
    $targets[$key] = @($targets[$key] | Where-Object { $_ }) + $row
}
if (!$names.Count) { throw 'The DN list is empty.' }

$scans = @(Get-ChildItem -LiteralPath $source -File | Where-Object {
    $_.Name -match '^DN_[^\.]+\.pdf$' -and (!$ScanNames -or $ScanNames -contains $_.Name)
})
if (!$scans.Count) { throw 'No DN_*.pdf scans found.' }
$matches = foreach ($scan in $scans) {
    $scanHash = Get-Fingerprint $scan.FullName
    $text = Get-IbaPage1Text @{ File = $scan; Signature = $scanHash }
    $po = [regex]::Match($text, '(?im)\bP\.?\s*O\.?\s*(?:Number|No\.?)\s*[:#-]?\s*(\d{4,7})\b').Groups[1].Value
    $amount = [regex]::Match($text, '(?im)\bAmount\s+to\s+be\s+paid\s*[:]?\s*(?:QA?R\s*)?([0-9][0-9,]*(?:\.\d{1,2})?)(?![\d.])').Groups[1].Value
    $key = Get-MatchKey $po $amount
    [pscustomobject]@{ Scan = $scan; ScanHash = $scanHash; Key = $key; PO = $po; Amount = $amount }
}
$reserved = @{}
foreach ($match in $matches) {
    if (!$MatchOverrides.ContainsKey($match.Scan.Name)) { continue }
    $name = [string]$MatchOverrides[$match.Scan.Name]
    if (!$match.Key -or $reserved.ContainsKey($name) -or $name -notin @($targets[$match.Key] | ForEach-Object Filename)) {
        throw "Manual match must use a unique invoice with the same PO and amount: $($match.Scan.Name)"
    }
    $reserved[$name] = $match.Scan.Name
}

$null = New-Item -ItemType Directory -Path $workspace
$merge = @'
from pathlib import Path
import sys
from pypdf import PdfReader, PdfWriter

scan, invoice, output = map(Path, sys.argv[1:])
receipt = PdfReader(scan, strict=True)
original = PdfReader(invoice, strict=True)
if len(receipt.pages) != 1 or not len(original.pages):
    raise ValueError("Expected a single-page DN scan and a nonempty invoice PDF.")
if (original.metadata or {}).get("/IBA_DN_Prepared") == "1":
    raise ValueError("This invoice already has a DN receipt attached.")
writer = PdfWriter()
writer.append(receipt)
writer.append(original)
writer.add_metadata({"/IBA_DN_Prepared": "1"})
writer.write(output)
if len(PdfReader(output, strict=True).pages) != 1 + len(original.pages):
    raise ValueError("Combined PDF page count did not verify.")
'@

$report = foreach ($match in $matches) {
    $entry = [ordered]@{ Scan = $match.Scan.Name; PO = $match.PO; Amount = $match.Amount; Filename = ''; Priority = ''; Status = ''; InvoiceHash = ''; PreparedHash = ''; Candidates = '' }
    $candidates = if ($match.Key) { $targets[$match.Key] }
    $entry.Candidates = @($candidates | ForEach-Object Filename) -join '|'
    $manual = $MatchOverrides.ContainsKey($match.Scan.Name)
    if ($manual) { $candidates = @($candidates | Where-Object Filename -eq $MatchOverrides[$match.Scan.Name]) }
    if (!$candidates) { $entry.Status = 'No matching PO and amount' }
    elseif (!$manual -and (@($candidates).Count -ne 1 -or @($matches | Where-Object Key -eq $match.Key).Count -ne 1)) {
        $entry.Status = 'Ambiguous PO and amount'
    } else {
        $entry.Filename = $candidates.Filename
        $entry.Priority = if ($candidates.Priority -eq 'Urgent') { 'Urgent' } else { 'Normal' }
        try {
            $invoice = Resolve-Invoice $entry.Filename
            $output = Join-Path $workspace $entry.Filename
            $entry.InvoiceHash = Get-Fingerprint $invoice
            if ((Get-Fingerprint $match.Scan.FullName) -ne $match.ScanHash) { throw 'Scan changed during OCR.' }
            $merge | & $Python - $match.Scan.FullName $invoice $output
            if ($LASTEXITCODE) { throw 'PDF merge failed.' }
            if ((Get-Fingerprint $invoice) -ne $entry.InvoiceHash) { throw 'Invoice changed during merge.' }
            $entry.PreparedHash = Get-Fingerprint $output
            $entry.Status = 'Ready'
        } catch {
            $entry.Status = 'Review required. ' + $_.Exception.Message
        }
    }
    [pscustomobject]$entry
}
$report | Export-Csv -LiteralPath $manifest -NoTypeInformation -Encoding UTF8
$report | Format-Table Scan, PO, Amount, Filename, Status -AutoSize
