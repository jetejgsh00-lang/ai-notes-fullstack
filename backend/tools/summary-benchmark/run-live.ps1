param([ValidateSet("groq","gemini")][string]$Provider="groq")
$ErrorActionPreference="Stop"
$key=Read-Host "$Provider API key (2 calls)" -AsSecureString
if (!$key.Length) {throw "Missing key"}
$start=New-Object System.Diagnostics.ProcessStartInfo
$start.FileName=(Get-Command node.exe).Source
$start.WorkingDirectory=$PSScriptRoot
$start.Arguments="live.cjs"
$start.UseShellExecute=$false
$start.EnvironmentVariables.Remove("GROQ_API_KEY")
$start.EnvironmentVariables.Remove("GEMINI_API_KEY")
try {
  $start.EnvironmentVariables[$Provider.ToUpperInvariant()+"_API_KEY"]=[System.Net.NetworkCredential]::new("",$key).Password
  $proc=[System.Diagnostics.Process]::Start($start)
} finally {
  $start.EnvironmentVariables.Remove($Provider.ToUpperInvariant()+"_API_KEY")
  $key.Dispose()
}
$proc.WaitForExit()
exit $proc.ExitCode
