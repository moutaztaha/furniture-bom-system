@echo off
echo ========================================================
echo   Configuring Windows Firewall for BOM System
echo   Ports: 3000 (Frontend), 3001 (Backend)
echo ========================================================
echo.

REM Check for Administrator privileges
net session >nul 2>&1
if %errorLevel% == 0 (
    echo Success: Running with Administrator privileges.
) else (
    echo Error: PROMOTION REQUIRED.
    echo This script must be run as Administrator to change firewall settings.
    echo.
    echo Right-click this file and select "Run as administrator".
    pause
    exit
)

echo.
echo [1/2] Allowing Port 3000 (Frontend)...
netsh advfirewall firewall delete rule name="BOM Frontend" >nul 2>&1
netsh advfirewall firewall add rule name="BOM Frontend" dir=in action=allow protocol=TCP localport=3000
if %errorLevel% == 0 (
    echo      [OK] Port 3000 allowed.
) else (
    echo      [!] Failed to allow Port 3000.
)

echo.
echo [2/2] Allowing Port 3001 (Backend)...
netsh advfirewall firewall delete rule name="BOM Backend" >nul 2>&1
netsh advfirewall firewall add rule name="BOM Backend" dir=in action=allow protocol=TCP localport=3001
if %errorLevel% == 0 (
    echo      [OK] Port 3001 allowed.
) else (
    echo      [!] Failed to allow Port 3001.
)

echo.
echo ========================================================
echo   Firewall Configuration Complete!
echo   You may now need to restart the server (start-network.bat).
echo ========================================================
pause
