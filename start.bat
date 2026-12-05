@echo off
rem XRechnung Viewer starten (Browser oeffnet automatisch)
setlocal
cd /d "%~dp0"
rem Schlanke Java-Laufzeit (jlink), erzeugt von build.bat
set "JAVA=%~dp0runtime\bin\java.exe"
if not exist "%JAVA%" goto notbuilt
if not exist "%~dp0app\XRechnungViewer.class" goto notbuilt
rem Saxon-HE 12.9 + XMLResolver stecken im Validator-JAR (eine einzige Saxon-Version)
set "CP=%~dp0vendor\validator\validator-1.6.3-standalone.jar;%~dp0lib\pdfbox-app-3.0.8.jar;%~dp0app"
"%JAVA%" -Dfile.encoding=UTF-8 "-Dapp.home=%~dp0." -Dopen=1 -cp "%CP%" XRechnungViewer
if errorlevel 1 pause
exit /b

:notbuilt
echo Der Viewer ist noch nicht gebaut. Bitte zuerst build.bat ausfuehren (siehe README, Abschnitt "Start").
pause
exit /b 1
