@echo off
setlocal enabledelayedexpansion

REM === Configuration ===
set FRONTEND_PORT=3000
set BACKEND_PORT=3001
set API_URL=/api

echo ============================================
echo    BOM Management System - Restarting
echo ============================================
echo.

REM === Ensure PostgreSQL is running ===
echo [1/5] Checking PostgreSQL service...
sc query postgresql-x64-17 | find "RUNNING" >nul 2>&1
if %errorlevel% neq 0 (
    echo      Starting PostgreSQL service...
    net start postgresql-x64-17 >nul 2>&1
    if %errorlevel% neq 0 (
        echo      [!] Could not start PostgreSQL. Trying alternate service names...
        net start postgresql >nul 2>&1
    )
    timeout /t 3 /nobreak >NUL
) else (
    echo      PostgreSQL is already running.
)

REM === Kill any existing processes ===
echo.
echo [2/5] Killing any process using ports %FRONTEND_PORT% and %BACKEND_PORT%...
taskkill /F /IM node.exe >nul 2>&1

REM === Check and Install Dependencies ===
echo.
echo [2a/5] Checking dependencies...
if not exist "node_modules" (
    echo      Root node_modules missing. Installing backend dependencies...
    call npm install --legacy-peer-deps
    if !errorlevel! neq 0 (
        echo      [!] Backend dependency installation failed!
        pause
        exit /b !errorlevel!
    )
    echo      Backend dependencies found.
)

if not exist "client\node_modules" (
    echo      Client node_modules missing. Installing frontend dependencies...
    cd client
    call npm install --legacy-peer-deps
    if !errorlevel! neq 0 (
        echo      [!] Frontend dependency installation failed!
        cd ..
        pause
        exit /b !errorlevel!
    )
    cd ..
) else (
    echo      Frontend dependencies found.
)

REM === Start Backend ===
echo.
echo [3/5] Starting Backend on http://localhost:%BACKEND_PORT%
start "BOM Backend" cmd /k "set PORT=%BACKEND_PORT% && node server.js"

REM Wait for backend to start
timeout /t 3 /nobreak >NUL

REM === Start Frontend ===
echo.
echo [4/5] Starting Frontend on http://localhost:%FRONTEND_PORT%
start "BOM Frontend" cmd /k "cd client && set PORT=%FRONTEND_PORT% && set REACT_APP_API_URL=%API_URL% && npm start"

REM === Open Browser ===
echo.
echo [5/5] Waiting for servers to initialize...
timeout /t 5 /nobreak >NUL

echo.
echo.
echo      Browser should open automatically by react-scripts.
echo      If not, open: http://localhost:%FRONTEND_PORT%

echo.
echo ============================================
echo    Servers Restarted!
echo ============================================
endlocal
