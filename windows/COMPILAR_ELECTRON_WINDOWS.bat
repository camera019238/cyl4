@echo off
setlocal
cd /d "%~dp0.."
title Compilar Cifras y Letras TV con Electron (.exe)

echo [1/3] Instalando dependencias del proyecto y Electron...
call npm install
if errorlevel 1 goto :fail
call npm install --no-save electron electron-builder
if errorlevel 1 goto :fail

echo [2/3] Compilando bundle de produccion y ejecutables Windows (.exe)...
call npm run desktop:win
if errorlevel 1 goto :fail

echo [3/3] Completado. Busca los .exe en la carpeta "release".
pause
exit /b 0

:fail
echo [ERROR] Asegurate de tener Node.js instalado en Windows.
pause
exit /b 1
