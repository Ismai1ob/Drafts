$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')
$archive = Join-Path $PWD 'release\Drafts.zip'
$exe = Join-Path $PWD 'release\Drafts-0.3-Setup.exe'
if (Test-Path -LiteralPath $archive) { throw 'Move the prior release\Drafts.zip before packaging.' }
Add-Type -AssemblyName System.IO.Compression.FileSystem
[IO.Compression.ZipFile]::CreateFromDirectory((Join-Path $PWD 'release\Drafts-0.3.0-win-x64'),$archive,[IO.Compression.CompressionLevel]::Optimal,$false)
$compiler = "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
& $compiler /nologo /codepage:65001 /target:winexe /platform:x64 /optimize+ /win32icon:assets\drafts.ico "/out:$exe" /r:System.Windows.Forms.dll /r:System.Drawing.dll /r:System.IO.Compression.dll /r:System.IO.Compression.FileSystem.dll /r:Microsoft.CSharp.dll "/resource:$archive,Drafts.zip" scripts\Setup.cs
if ($LASTEXITCODE -ne 0) { throw 'Setup compilation failed' }
$check = Start-Process -WindowStyle Hidden -FilePath $exe -ArgumentList '--verify' -PassThru -Wait
if ($check.ExitCode -ne 0) { throw 'Package check failed.' }
Write-Output "Verified $exe"
