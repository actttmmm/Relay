param([switch]$Portable)
$env:PSModulePath="$PSHOME\Modules;"+$env:PSModulePath
$ErrorActionPreference="Stop"
$ProgressPreference="SilentlyContinue"
Set-Location (Split-Path -Parent $PSScriptRoot)
$cache=New-Item -ItemType Directory -Force desktop/cache
$bin=New-Item -ItemType Directory -Force desktop/bin
$ver='1.0.4402.50'
function Get-RelayDependency([string]$Url,[string]$File,[string]$Sha) {
    if (!(Test-Path -LiteralPath $File)) {
        Invoke-WebRequest -UseBasicParsing -Uri $Url -OutFile $File
    }
    if((Get-FileHash -LiteralPath $File).Hash -ne $Sha) {throw "Incorrect hash: $File"}
}
Get-RelayDependency "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/$ver/microsoft.web.webview2.$ver.nupkg" "$cache/webview.zip" 'CE932A5FC2E49A050839434EEC3D31F8FF0B7CB8E2FFCC79CB541B256F4B1F2B'
$sdk="$cache/WebView2-$ver"
Expand-Archive -LiteralPath "$cache/webview.zip" -DestinationPath $sdk -Force
$lib="$sdk/lib/net462"
$csc="$env:windir\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
& $csc /nologo /target:winexe /platform:x64 /optimize+ /codepage:65001 /out:desktop\bin\Relay.exe /win32icon:public\relay.ico /win32manifest:desktop\app.manifest /reference:System.Net.Http.dll /reference:"$lib/Microsoft.Web.WebView2.Core.dll" /reference:"$lib/Microsoft.Web.WebView2.WinForms.dll" desktop\Relay.cs
if($LASTEXITCODE){throw 'Desktop compilation failed'}
Copy-Item "$lib/Microsoft.Web.WebView2.Core.dll","$lib/Microsoft.Web.WebView2.WinForms.dll","$sdk/runtimes/win-x64/native/WebView2Loader.dll" $bin -Force
if(!$Portable){return}
if((node -p 'process.version+process.arch') -ne 'v26.13.1x64'){throw 'Portable packaging requires Node.js 26.13.1 x64'}
Get-RelayDependency 'https://raw.githubusercontent.com/nodejs/node/v26.13.1/LICENSE' "$cache/node-license.txt" '8E603AA87C70D36E497004F0DEC63111511CB61B7D65ACE12E10EA791599286C'
$node=(Get-Command node.exe).Source
if((Get-AuthenticodeSignature $node).Status -ne 'Valid'){throw 'Expected signed node.exe'}
$base=New-Item -ItemType Directory -Force release
$build=New-Item -ItemType Directory (Join-Path $base ([guid]::NewGuid().ToString()))
$app=New-Item -ItemType Directory "$build/Relay"
$res=New-Item -ItemType Directory "$app/resources"
$licenses=New-Item -ItemType Directory "$app/licenses"
$modules=New-Item -ItemType Directory "$res/node_modules"
$tools=New-Item -ItemType Directory "$res/tools"
Copy-Item "$bin/Relay.exe","$bin/WebView2Loader.dll","$bin/Microsoft.Web.WebView2.Core.dll","$bin/Microsoft.Web.WebView2.WinForms.dll","desktop/Install-Agents.cmd","LICENSE","README.md","ARCHITECTURE.md","TEST-REPORT.md" $app
Copy-Item "$cache/node-license.txt","$sdk/LICENSE.txt","$sdk/NOTICE.txt" $licenses
Copy-Item package.json,package-lock.json $tools
Copy-Item $node,activity.mjs,adapters.mjs,approvals.mjs,codex-info.mjs,context.mjs,extensions.mjs,protocol.mjs,schedule.mjs,server.mjs,start.mjs,workspace.mjs,dsh-acp.yml,dsh-account.yml $res
Copy-Item node_modules/diff $modules -Recurse
node desktop/portable.mjs "$res/dist"
if($LASTEXITCODE){throw 'Portable UI build failed'}
Copy-Item "$res/dist/third-party-licenses.md" $licenses
$zip="$base/Relay-1.1.0-win-x64.zip"
Compress-Archive -LiteralPath $app.FullName -DestinationPath $zip -Force
Write-Output $app.FullName
Get-FileHash $zip | Format-List Hash
