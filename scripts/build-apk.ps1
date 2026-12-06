$ErrorActionPreference = 'Stop'
$project = Split-Path -Parent $PSScriptRoot
$previousJavaHome = $env:JAVA_HOME
$previousJavaOptions = $env:JAVA_TOOL_OPTIONS

try {
    if (-not $env:JAVA_HOME) {
        $java = (Get-Command java -ErrorAction Stop).Source
        $env:JAVA_HOME = Split-Path -Parent (Split-Path -Parent $java)
    }
    # Some Windows hosts cannot create Java's temporary Unix-domain socket.
    # A deliberately absent socket directory makes the JDK use TCP loopback.
    $socketFallback = "C:\__finora_socket_fallback_$($PID)__"
    if (Test-Path -LiteralPath $socketFallback) { throw "Unexpected socket fallback path exists: $socketFallback" }
    $env:JAVA_TOOL_OPTIONS = (($previousJavaOptions + " -Djdk.net.unixdomain.tmpdir=$socketFallback").Trim())

    Push-Location $project
    try {
        & npm run build
        if ($LASTEXITCODE -ne 0) { throw 'Web build failed.' }
        & npx cap sync android
        if ($LASTEXITCODE -ne 0) { throw 'Capacitor sync failed.' }
        Push-Location (Join-Path $project 'android')
        try {
            & .\gradlew.bat assembleDebug
            if ($LASTEXITCODE -ne 0) { throw 'Android build failed.' }
        } finally { Pop-Location }
        $destination = Join-Path $project 'artifacts\Finora-debug.apk'
        New-Item -ItemType Directory -Path (Split-Path -Parent $destination) -Force | Out-Null
        Copy-Item -LiteralPath (Join-Path $project 'android\app\build\outputs\apk\debug\app-debug.apk') -Destination $destination -Force
        Write-Output "APK ready: $destination"
    } finally { Pop-Location }
} finally {
    $env:JAVA_HOME = $previousJavaHome
    $env:JAVA_TOOL_OPTIONS = $previousJavaOptions
}
