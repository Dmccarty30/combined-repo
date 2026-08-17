[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12 -bor [Net.SecurityProtocolType]::Tls13
Invoke-WebRequest -Uri "https://github.com/DeusData/codebase-memory-mcp/releases/latest/download/codebase-memory-mcp-windows-amd64.zip" -OutFile "test.zip"
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = [System.IO.Compression.ZipFile]::OpenRead("test.zip")
$entry = $zip.Entries | Where-Object { $_.Name -eq "codebase-memory-mcp.exe" }
[System.IO.Compression.ZipFileExtensions]::ExtractToFile($entry, "codebase-memory-mcp.exe", $true)
$zip.Dispose()
Remove-Item "test.zip"

$InstallDir = "$env:USERPROFILE\test-cbm-install"
if (Test-Path $InstallDir) { Remove-Item -Recurse -Force $InstallDir }
New-Item -ItemType Directory -Path $InstallDir | Out-Null

$log = @()
$log += "Running install..."
$stdout = & .\codebase-memory-mcp.exe install -y --force --dir=$InstallDir 2>&1
$log += "Exit Code: $LASTEXITCODE"
$log += "Output:"
$log += $stdout

$log += "Checking if binary exists in $InstallDir..."
if (Test-Path "$InstallDir\codebase-memory-mcp.exe") {
    $log += "Binary exists!"
    $ver = & "$InstallDir\codebase-memory-mcp.exe" --version 2>&1
    $log += "Installed version output:"
    $log += $ver
} else {
    $log += "Binary does NOT exist in $InstallDir!"
}

# Clean hook
Remove-Item -Force .\codebase-memory-mcp.exe
$log | Out-File -FilePath "install_output.txt"
