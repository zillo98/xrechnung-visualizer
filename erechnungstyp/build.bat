@echo off
rem E-Rechnungstyp-Werkzeug bauen: kompilieren und eigene schlanke Java-Laufzeit (runtime\) erzeugen.
rem Unabhaengig vom XRechnung Viewer; nur PDFBox wird aus ..\lib uebernommen.
rem Aufruf:  build.bat [C:\Pfad\zum\jdk-21]     (ohne Pfad wird JAVA_HOME genutzt)
setlocal
cd /d "%~dp0"

set "JDK=%~1"
if "%JDK%"=="" set "JDK=%JAVA_HOME%"
if "%JDK%"=="" (
  echo Bitte den Pfad zu einem JDK 21 angeben: build.bat C:\Pfad\zum\jdk-21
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

set "PDFBOX=pdfbox-app-3.0.8.jar"
if not exist "lib\%PDFBOX%" (
  if not exist "..\lib\%PDFBOX%" (
    echo PDFBox fehlt: weder lib\%PDFBOX% noch ..\lib\%PDFBOX% gefunden.
    exit /b 1
  )
  if not exist lib mkdir lib
  copy /y "..\lib\%PDFBOX%" "lib\" >nul
)

echo [1/2] Kompiliere ERechnungTyp.java ...
if exist classes rmdir /s /q classes
"%JDK%\bin\javac.exe" -nowarn -encoding UTF-8 -d classes -cp "lib\%PDFBOX%" ERechnungTyp.java
if errorlevel 1 (
  echo Kompilieren fehlgeschlagen.
  exit /b 1
)

rem java.desktop: PDFBox und Ordnerauswahl; java.xml: StAX; der Rest fuer PDFBox/commons-logging.
set "MODULES=java.base,java.desktop,java.xml,java.logging,java.naming,java.management,jdk.charsets,jdk.unsupported"

echo [2/2] Erzeuge Laufzeit in runtime\ ...
if exist runtime rmdir /s /q runtime
"%JDK%\bin\jlink.exe" --module-path "%JDK%\jmods" --add-modules %MODULES% --strip-debug --no-header-files --no-man-pages --compress=zip-6 --output runtime
if errorlevel 1 (
  echo jlink fehlgeschlagen.
  exit /b 1
)

echo Fertig. Starten mit erechnungstyp.bat (oder einen Ordner darauf ziehen).
