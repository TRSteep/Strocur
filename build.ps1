param(
 [string]$AndroidSdk = "$env:USERPROFILE/AppData/Local/Android/Sdk",
 [string]$JavaHome = 'C:/Program Files/Android/Android Studio/jbr'
)
$ErrorActionPreference='Stop'
Set-Location $PSScriptRoot
$root=$PWD.Path
$env:JAVA_HOME=$JavaHome
$tools=Join-Path $AndroidSdk 'build-tools/36.0.0'
$jar=Join-Path $AndroidSdk 'platforms/android-36/android.jar'
function Check { if ($LASTEXITCODE -ne 0) { throw 'Android build command failed' } }
& node --test test/core.test.js; Check
& node --check assets/app.js; Check
& node --check assets/sources.js; Check
$out=Join-Path $root ".cache/compile-$([guid]::NewGuid())"
New-Item -ItemType Directory -Force "$out/classes","$out/dex",'build' | Out-Null
$manifest=Get-Content AndroidManifest.xml -Raw
if($manifest -notmatch 'android:versionName="(\d+\.\d+)(?:\.(\d+))?"'){throw 'Invalid Android version'}
$version="$($Matches[1]).$([int]$Matches[2]+1)"
if($manifest -notmatch 'android:versionCode="(\d+)"'){throw 'Invalid versionCode'}
$code=[int]$Matches[1]+1
$manifest=$manifest -replace 'android:versionName="[^"]+"', ('android:versionName="'+$version+'"')
$manifest=$manifest -replace 'android:versionCode="\d+"', ('android:versionCode="'+$code+'"')
[IO.File]::WriteAllText("$out/AndroidManifest.xml",$manifest)
& "$JavaHome/bin/javac.exe" -encoding UTF-8 -source 8 -target 8 -classpath $jar -d "$out/classes" src/MainActivity.java; Check
& "$JavaHome/bin/jar.exe" cf "$out/classes.jar" -C "$out/classes" .; Check
& "$tools/d8.bat" --lib $jar --min-api 26 --output "$out/dex" "$out/classes.jar"; Check
& "$tools/aapt.exe" package -f -S res -M "$out/AndroidManifest.xml" -I $jar -A assets -F "$out/unsigned.apk"; Check
Push-Location "$out/dex"
try { & "$tools/aapt.exe" add "$out/unsigned.apk" classes.dex; Check } finally { Pop-Location }
& "$tools/zipalign.exe" -f -p 4 "$out/unsigned.apk" "$out/aligned.apk"; Check
$dir="$HOME/.strocur-signing"
$key="$dir/release.jks"
$secret="$dir/password.dpapi"
if (!(Test-Path $key) -or !(Test-Path $secret)) { throw 'Restore original Strocur signing key and DPAPI password. See README.' }
try {
 $env:STROCUR_KEY_PASSWORD=[Net.NetworkCredential]::new('',(Get-Content $secret | ConvertTo-SecureString)).Password
 $apk=Join-Path $root "build/Strocur-$version.apk"
 & "$tools/apksigner.bat" sign --ks $key --ks-key-alias strocur --ks-pass env:STROCUR_KEY_PASSWORD --out "$out/signed.apk" "$out/aligned.apk"; Check
 & "$tools/apksigner.bat" verify --verbose "$out/signed.apk"; Check
 $cert=& "$tools/apksigner.bat" verify --print-certs "$out/signed.apk"; Check
 if(!($cert -match '^Signer #1 certificate SHA-256 digest: 3629a15b6118dcd8b5d311a6aece6f0f241270b8edf183c61b7fe25ab09a1fbd$')) { throw 'Unexpected signing certificate' }
 Copy-Item -LiteralPath "$out/signed.apk" -Destination $apk
 $hash=(Get-FileHash $apk -Algorithm SHA256).Hash.ToLowerInvariant()
 "$hash  Strocur-$version.apk" | Set-Content build/SHA256SUMS.txt -Encoding ascii
 Copy-Item -LiteralPath "$out/AndroidManifest.xml" -Destination "$root/AndroidManifest.xml" -Force
 Write-Output "Strocur $version ($code)"
} finally {
 $env:STROCUR_KEY_PASSWORD=$null
 $path=(Resolve-Path -LiteralPath $out).Path
 if ([IO.Path]::GetDirectoryName($path) -eq (Join-Path $root '.cache') -and [IO.Path]::GetFileName($path) -match '^compile-[a-f0-9-]{36}$') {
  Remove-Item -LiteralPath $path -Recurse -Force
 }
}
