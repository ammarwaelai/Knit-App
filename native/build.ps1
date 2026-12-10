$ErrorActionPreference = "Stop"
$csc = "C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$src = Join-Path $scriptDir "WinBridge.cs"
$out = Join-Path $scriptDir "WinBridge.exe"
$iconRes = Join-Path (Split-Path -Parent $scriptDir) "public\knit-icon-512.png"

$argsList = @(
  "/nologo",
  "/optimize+",
  "/debug-",
  "/unsafe",
  "/platform:x64",
  "/target:exe",
  "/out:$out",
  "/resource:$iconRes,knit-icon-512.png",
  "/r:System.dll",
  "/r:System.Core.dll",
  "/r:System.Drawing.dll",
  "/r:System.Management.dll",
  "/r:System.Windows.Forms.dll",
  "/r:System.Web.Extensions.dll",
  "/r:C:\Windows\Microsoft.NET\Framework64\v4.0.30319\System.Runtime.WindowsRuntime.dll",
  "/r:C:\Windows\Microsoft.NET\Framework64\v4.0.30319\System.Runtime.dll",
  "/r:C:\Windows\Microsoft.NET\Framework64\v4.0.30319\System.Threading.Tasks.dll",
  "/r:C:\Windows\Microsoft.NET\Framework64\v4.0.30319\WPF\UIAutomationClient.dll",
  "/r:C:\Windows\Microsoft.NET\Framework64\v4.0.30319\WPF\UIAutomationTypes.dll",
  "/r:C:\Windows\Microsoft.NET\Framework64\v4.0.30319\WPF\WindowsBase.dll",
  "/r:C:\Windows\System32\WinMetadata\Windows.Media.winmd",
  "/r:C:\Windows\System32\WinMetadata\Windows.Foundation.winmd",
  "/r:C:\Windows\System32\WinMetadata\Windows.Storage.winmd",
  "/r:C:\Windows\System32\WinMetadata\Windows.ApplicationModel.winmd",
  $src
)

& $csc @argsList
if ($LASTEXITCODE -ne 0) {
  throw "Compilation failed with exit code $LASTEXITCODE"
}
Write-Output "Built successfully: $out ($((Get-Item $out).Length) bytes)"
