[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12 -bor [Net.SecurityProtocolType]::Tls13
Invoke-WebRequest -Uri "https://github.com/DeusData/codebase-memory-mcp/releases/latest/download/codebase-memory-mcp-windows-amd64.zip" -OutFile "test.zip"
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = [System.IO.Compression.ZipFile]::OpenRead("test.zip")
$entry = $zip.Entries | Where-Object { $_.Name -eq "codebase-memory-mcp.exe" }
[System.IO.Compression.ZipFileExtensions]::ExtractToFile($entry, "codebase-memory-mcp.exe", $true)
$zip.Dispose()
Remove-Item "test.zip"

& .\codebase-memory-mcp.exe install --help 2>&1 | Out-File -FilePath "help_output.txt"
Remove-Item -Force .\codebase-memory-mcp.exe
Get-Content -Path .\help_output.txt | Set-Content -Path .\help_output_utf8.txt -Encoding utf8
