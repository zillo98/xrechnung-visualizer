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
"%JAVA%" "-Dapp.home=%HOME_DIR%." -cp "%HOME_DIR%classes;%HOME_DIR%lib\pdfbox-app-3.0.8.jar" ERechnungTyp --oeffnen %*
echo.
pause
exit /b

:notbuilt
echo Das Werkzeug ist noch nicht gebaut. Bitte zuerst build.bat ausfuehren (siehe README.md).
pause
exit /b 1
