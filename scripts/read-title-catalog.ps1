param(
  [Parameter(Mandatory)] [string] $Document,
  [Parameter(Mandatory)] [string] $Output
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$archive = [IO.Compression.ZipFile]::OpenRead((Resolve-Path -LiteralPath $Document).Path)
try {
  $reader = [IO.StreamReader]::new($archive.GetEntry('word/document.xml').Open())
  try { [xml] $xml = $reader.ReadToEnd() } finally { $reader.Dispose() }
} finally { $archive.Dispose() }

function Read-Text($Node) {
  ($Node.SelectNodes(".//*[local-name()='t' or local-name()='br' or local-name()='tab']") | ForEach-Object {
    if ($_.LocalName -eq 'br') { "`n" }
    elseif ($_.LocalName -eq 'tab') { ' ' }
    else { $_.InnerText }
  }) -join ''
}

$groups = [ordered]@{}
$current = $null
$branch = 0
$route = $null
$letter = $null
$body = $xml.DocumentElement.SelectSingleNode("*[local-name()='body']")
foreach ($node in $body.ChildNodes) {
  if ($node.LocalName -eq 'tbl') {
    if (!$current) { throw 'Table without a cell theme.' }
    foreach ($row in $node.SelectNodes("*[local-name()='tr']")) {
      $cells = @($row.SelectNodes("*[local-name()='tc']") | ForEach-Object { (Read-Text $_).Trim() })
      if ($cells[0] -match '^\d+[.)]?$') {
        $current.entries.Add(@{ cells = $cells; letter = $letter })
      } elseif ($cells[0] -notmatch '^(№|#|Номер|)$') {
        throw "Unexpected table row at $($current.theme): $($cells -join ' | ')"
      }
    }
    continue
  }
  if ($node.LocalName -ne 'p') { continue }
  foreach ($line in ((Read-Text $node) -split "`n")) {
    $line = $line.Trim()
    if (!$line) { continue }
    if ($line -match '^Развилка\s+(\d+)') { $branch = [int] $Matches[1]; $route = $null; continue }
    if ($line -match '^\d+-я зона') { $branch = 0; $route = $null; continue }
    if ($line -eq 'Основной путь') { $route = $null; continue }
    if ($line -match '^Длинный путь') { $route = 'easy'; continue }
    if ($line -match '^Короткий путь') { $route = 'hard'; continue }
    if ($line -match '^\d+\s*[-–—]\s*Переход на ') { $current = $null; continue }
    if ($line -match '^(\d+)\s*[-–—]\s*(.+?)\s*[-–—]\s*Тег\s*:\s*((?:фильм|сериал|ютуб)(?:\s*,\s*(?:фильм|сериал))?)\s*$') {
      $number = [int] $Matches[1]
      $theme = $Matches[2]
      $tag = $Matches[3]
      $key = [string] $number
      if ($route -and ($number -lt $branch -or $number -gt $branch + 10)) {
        $index = if ($route -eq 'easy') { $number + [Math]::Floor(($number - 1) / 15) * 5 } else { $number + [Math]::Ceiling($number / 5) * 15 }
        $key = "route-$index"
      }
      if ($groups.Contains($key)) { throw "Duplicate cell $key at $theme" }
      $contentType = if ($tag.Contains(',')) { 'mixed' } elseif ($tag -eq 'сериал') { 'series' } elseif ($tag -eq 'ютуб') { 'youtube' } else { 'movie' }
      $current = @{ key = $key; theme = $theme; contentType = $contentType; entries = [Collections.Generic.List[object]]::new() }
      $groups[$key] = $current
      $letter = $null
      continue
    }
    if (!$current) { continue }
    if ($current.theme -like 'На одну букву:*' -and $line -cmatch '^[А-ЯЁ]$') { $letter = $line; continue }
    if ($line -match '^(НЕЛЬЗЯ|(?:IMDb|GitHub)(?:\+\d+)?|На всех клетках промежутка колесо с удачей)$') { continue }
    if ($line -match '(?:— (?:уже указан выше|пропускаю|не включаю))') { continue }
    $current.entries.Add(@{ text = $line })
  }
}

if ($groups.Count -ne 150) { throw "Expected 150 themed cells, read $($groups.Count)." }
$groups.Values | ConvertTo-Json -Depth 7 | Set-Content -LiteralPath $Output -Encoding utf8
