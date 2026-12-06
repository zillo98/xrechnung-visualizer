@echo off
rem XRechnung Viewer bauen: App kompilieren und schlanke Java-Laufzeit (runtime\) erzeugen.
rem Aufruf:  build.bat [C:\Pfad\zum\jdk-21] [--mit-beispielen]
rem   ohne JDK-Pfad wird JAVA_HOME genutzt
rem   --mit-beispielen  zeigt die Beispielrechnungen auf der Startseite an (Standard: ausgeblendet)
setlocal
cd /d "%~dp0"

set "JDK="
set "SAMPLES=false"
:args
if "%~1"=="" goto argsdone
if /i "%~1"=="--ohne-beispiele" (set "SAMPLES=false" & goto nextarg)
if /i "%~1"=="--mit-beispielen" (set "SAMPLES=true" & goto nextarg)
set "JDK=%~1"
:nextarg
shift
goto args
:argsdone

if "%JDK%"=="" set "JDK=%JAVA_HOME%"
if "%JDK%"=="" (
  echo Bitte den Pfad zu einem JDK 21 angeben: build.bat C:\Pfad\zum\jdk-21 [--mit-beispielen]
  echo Download z.B. von https://adoptium.net/ ^(Temurin 21, Windows x64, ZIP^)
  exit /b 1
)
if not exist "%JDK%\bin\javac.exe" (
  echo Kein javac gefunden unter "%JDK%\bin" - ist das ein JDK ^(nicht nur ein JRE^)?
  exit /b 1
)
if not exist "%JDK%\jmods\java.base.jmod" (
  echo Keine jmods unter "%JDK%\jmods" - fuer jlink wird ein vollstaendiges JDK 21 benoetigt.
  exit /b 1
)

set "CP=vendor\validator\validator-1.6.3-standalone.jar;lib\pdfbox-app-3.0.8.jar"

echo [1/2] Kompiliere app\XRechnungViewer.java ...
"%JDK%\bin\javac.exe" -nowarn -encoding UTF-8 -d app -cp "%CP%" app\XRechnungViewer.java
if errorlevel 1 (
  echo Kompilieren fehlgeschlagen.
  exit /b 1
)
> app\viewer.properties echo samples=%SAMPLES%
if "%SAMPLES%"=="true" (echo       Beispielrechnungen: eingeblendet) else (echo       Beispielrechnungen: ausgeblendet)

rem Modulliste: jdeps --print-module-deps plus reflektiv geladene Module und Zeichensaetze
rem (java.xml, java.logging, java.management, jdk.charsets, jdk.unsupported).
set "MODULES=java.base,java.compiler,java.desktop,java.naming,java.prefs,java.sql,java.xml,java.logging,java.management,jdk.httpserver,jdk.charsets,jdk.unsupported"

echo [2/2] Erzeuge Laufzeit in runtime\ ...
if exist runtime rmdir /s /q runtime
"%JDK%\bin\jlink.exe" --module-path "%JDK%\jmods" --add-modules %MODULES% --strip-debug --no-header-files --no-man-pages --compress=zip-6 --output runtime
if errorlevel 1 (
  echo jlink fehlgeschlagen.
  exit /b 1
)

echo Fertig. Starten mit start.bat
