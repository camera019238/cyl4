@echo off
setlocal EnableExtensions
cd /d "%~dp0"
title Generando ejecutable de Cifras y Letras TV (.exe)...

if exist "..\dist\index.html" goto :use_repo_layout
goto :check_kit_layout

:use_repo_layout
echo [INFO] Modo repositorio detectado. Usando carpeta ..\dist
set "APP_DIR=..\dist"
set "CS_SRC=CifrasYLetrasLauncher.cs"
set "OUT_EXE=..\release\CifrasYLetrasTV-Portable.exe"
if not exist "..\release" mkdir "..\release"
goto :compile

:check_kit_layout
set "APP_DIR=app"
set "CS_SRC=src\CifrasYLetrasLauncher.cs"
set "OUT_EXE=CifrasYLetrasTV.exe"

:compile
set "CSC="
set "CSC_DIR="
for /f "delims=" %%C in ('where csc.exe 2^>nul') do (
  if not defined CSC (
    set "CSC=%%C"
    for %%D in ("%%C") do set "CSC_DIR=%%~dpD"
  )
)
if "%CSC%"=="" if exist "%SystemRoot%\Microsoft.NET\Framework64\v4.0.30319\csc.exe" (
  set "CSC=%SystemRoot%\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
  set "CSC_DIR=%SystemRoot%\Microsoft.NET\Framework64\v4.0.30319"
)
if "%CSC%"=="" if exist "%SystemRoot%\Microsoft.NET\Framework\v4.0.30319\csc.exe" (
  set "CSC=%SystemRoot%\Microsoft.NET\Framework\v4.0.30319\csc.exe"
  set "CSC_DIR=%SystemRoot%\Microsoft.NET\Framework\v4.0.30319"
)

if "%CSC%"=="" (
  echo [ERROR] No se encontro csc.exe (.NET Framework v4.0^) en Windows.
  echo Puedes iniciar el juego sin compilar ejecutando EJECUTAR_SIN_COMPILAR.bat.
  pause
  exit /b 1
)

if not exist "%APP_DIR%\index.html" (
  echo [ERROR] No se encontro "%APP_DIR%\index.html". Ejecuta "npm run build" primero.
  pause
  exit /b 1
)

if not exist "%CS_SRC%" (
  echo [ERROR] No se encontro el codigo fuente "%CS_SRC%".
  pause
  exit /b 1
)

echo [1/3] Empaquetando aplicacion, cabecera de video y recursos...
if exist "app.zip" del /f /q "app.zip"
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$ErrorActionPreference = 'Stop';" ^
  "$src = (Resolve-Path -LiteralPath $env:APP_DIR).Path;" ^
  "$dst = Join-Path $PWD 'app.zip';" ^
  "try { Add-Type -AssemblyName System.IO.Compression.FileSystem; [System.IO.Compression.ZipFile]::CreateFromDirectory($src, $dst, [System.IO.Compression.CompressionLevel]::Optimal, $false) } catch { Compress-Archive -Path (Join-Path $src '*') -DestinationPath $dst -Force }"
if errorlevel 1 (
  echo [ERROR] No se pudo crear el paquete temporal app.zip.
  pause
  exit /b 1
)
if not exist "app.zip" (
  echo [ERROR] app.zip no se genero correctamente.
  pause
  exit /b 1
)

echo [2/3] Compilando "%OUT_EXE%" con csc.exe...
set ICON_ARG=
if exist "%APP_DIR%\icon.ico" set ICON_ARG=/win32icon:"%APP_DIR%\icon.ico"

set WEB_EXT_ARG=/r:System.Web.Extensions.dll
if exist "%CSC_DIR%\System.Web.Extensions.dll" set WEB_EXT_ARG=/r:"%CSC_DIR%\System.Web.Extensions.dll"

"%CSC%" /nologo /target:winexe /optimize+ /platform:anycpu /codepage:65001 /utf8output %ICON_ARG% /resource:app.zip,app.zip /r:System.dll /r:System.IO.Compression.dll /r:System.IO.Compression.FileSystem.dll /r:System.Windows.Forms.dll /r:System.Drawing.dll %WEB_EXT_ARG% /out:"%OUT_EXE%" "%CS_SRC%"
set "BUILD_ERR=%errorlevel%"

if not "%BUILD_ERR%"=="0" if not "%ICON_ARG%"=="" (
  echo [AVISO] Reintentando compilacion sin icono embebido...
  "%CSC%" /nologo /target:winexe /optimize+ /platform:anycpu /codepage:65001 /utf8output /resource:app.zip,app.zip /r:System.dll /r:System.IO.Compression.dll /r:System.IO.Compression.FileSystem.dll /r:System.Windows.Forms.dll /r:System.Drawing.dll %WEB_EXT_ARG% /out:"%OUT_EXE%" "%CS_SRC%"
  set "BUILD_ERR=%errorlevel%"
)

if exist "app.zip" del /f /q "app.zip"

if not "%BUILD_ERR%"=="0" (
  echo [ERROR] Fallo la compilacion del ejecutable (codigo %BUILD_ERR%^).
  pause
  exit /b 1
)

echo [3/3] Ejecutable generado correctamente: "%OUT_EXE%"
for %%F in ("%OUT_EXE%") do echo       Tamano final: %%~zF bytes
pause
