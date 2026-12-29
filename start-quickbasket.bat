@echo off
title QuickBasket — Tests ^& Live Launcher
powershell -ExecutionPolicy Bypass -File "%~dp0start-quickbasket.ps1"
if errorlevel 1 (
  echo.
  echo QuickBasket exited with an error. Press any key to close.
  pause >nul
)
