@echo off
setlocal EnableExtensions DisableDelayedExpansion
cd /d "%~dp0" || exit /b 1
title EC - Archivo Fiscal
where.exe node.exe >nul 2>&1 || goto instalar
where.exe npm.cmd >nul 2>&1 || goto instalar
node.exe -e "const [a,b]=process.versions.node.split('.').map(Number);process.exit((a>24||(a===24&&b>=12))&&typeof require('node:crypto').argon2==='function'?0:1)" || goto instalar
if not exist package-lock.json goto fallo
if not exist node_modules\vite\package.json (
  echo Preparando las dependencias del proyecto...
  call npm.cmd ci --no-audit --no-fund || goto fallo
)
call npm.cmd run build || goto fallo
set "PORT=3737"
set "FOLIO_ORIGIN="
set "FOLIO_BIND=127.0.0.1"
set "FOLIO_PROXY="
set "FOLIO_DATOS=%LOCALAPPDATA%\Folio\datos"
echo Deja esta ventana abierta. Pulsa Ctrl+C para cerrar el portal.
if /i "%~1"=="acceso" goto acceso
node.exe --disable-warning=ExperimentalWarning folio.cjs --abrir
if errorlevel 1 goto fallo
exit /b 0

:acceso
if not exist ".env.acceso" goto config
set "FOLIO_PROXY=cloudflare"
set "PORT=3738"
node.exe --env-file=.env.acceso --disable-warning=ExperimentalWarning folio.cjs --abrir
if errorlevel 1 goto fallo
exit /b 0

:config
echo Revisa ACCESO.md y prepara tu archivo .env.acceso.
pause
exit /b 1
:instalar
echo Instala Node.js LTS 24.12 o posterior desde https://nodejs.org/es/download
pause
exit /b 1
:fallo
echo Revisa el mensaje anterior y las instrucciones en README.md.
pause
exit /b 1
