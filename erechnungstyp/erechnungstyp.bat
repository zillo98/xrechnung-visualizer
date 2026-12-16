@echo off
rem E-Rechnungstyp je Datei eines Ordners ermitteln.
rem   Doppelklick          : Ordnerauswahl erscheint
rem   Ordner daraufziehen  : dieser Ordner wird gelesen
rem   erechnungstyp.bat "C:\Rechnungen" [--ohne-unterordner] [--ohne-zip] [--ohne-liste] [--csv Datei]
setlocal
set "HOME_DIR=%~dp0"
set "JAVA=%HOME_DIR%runtime\bin\java.exe"
if not exist "%JAVA%" goto notbuilt
if not exist "%HOME_DIR%classes\ERechnungTyp.class" goto notbuilt

rem Ordner mit ^& im Namen, aber ohne Leerzeichen: Explorer und PowerShell uebergeben ihn ohne
rem Anfuehrungszeichen, cmd trennt dann am ^&. Der volle Pfad steht noch in CMDCMDLINE.
setlocal EnableDelayedExpansion
set "REST=!CMDCMDLINE!"
set "REST=!REST:*%~nx0" =!"
set "REST=!REST:~0,-1!"
if "!REST:~-1!"=="\" set "REST=!REST:~0,-1!"
rem Steht der Pfad in Anfuehrungszeichen, ist er schon richtig angekommen.
set "OHNEQ=!REST:"=!"
if not "!OHNEQ!"=="!REST!" goto normal
if "!REST:&=!"=="!REST!" goto normal
if not exist "!REST!" goto normal
"!JAVA!" "-Dapp.home=!HOME_DIR!." -cp "!HOME_DIR!classes;!HOME_DIR!lib\pdfbox-app-3.0.8.jar" ERechnungTyp --oeffnen "!REST!"
echo.
pause
rem exit ohne /b: sonst fuehrt cmd den Text hinter dem ^& noch als Befehl aus.
exit

:normal
endlocal
rem "C:\Ordner\" --option: Java liest \" als Anfuehrungszeichen im Text, daher den Backslash davor verdoppeln.
set ERT_ARGS=--oeffnen %*
set ERT_ARGS=%ERT_ARGS:\\"=\"%
set ERT_ARGS=%ERT_ARGS:\"=\\"%
"%JAVA%" "-Dapp.home=%HOME_DIR%." -cp "%HOME_DIR%classes;%HOME_DIR%lib\pdfbox-app-3.0.8.jar" ERechnungTyp %ERT_ARGS%
echo.
pause
exit /b

:notbuilt
echo Das Werkzeug ist noch nicht gebaut. Bitte zuerst build.bat ausfuehren (siehe README.md).
pause
exit /b 1
