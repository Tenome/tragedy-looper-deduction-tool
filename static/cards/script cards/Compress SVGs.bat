@echo off
rem Compresses every SVG below the given folder (default: this folder) IN PLACE using scour
rem (pip install scour). Safe to re-run; the original is only replaced if scour succeeds.
setlocal enabledelayedexpansion

if "%~1"=="" (
    set "root=%~dp0"
) else (
    set "root=%~1"
)

for /r "%root%" %%F in (*.svg) do (
    set "input=%%~fF"
    set "output=%%~dpnF.compressing.tmp"
    echo Processing: !input!
    scour -i "!input!" -o "!output!" --enable-viewboxing --enable-id-stripping --enable-comment-stripping --shorten-ids --indent=none
    if !errorlevel! equ 0 (
        move /y "!output!" "!input!" >nul
    ) else (
        echo FAILED: !input!
        if exist "!output!" del "!output!"
    )
)

endlocal
