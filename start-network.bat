@echo off
setlocal enabledelayedexpansion

REM === Configuration for Network Access ===
set SERVER_IP=192.168.1.19
set FRONTEND_PORT=3000
set BACKEND_PORT=3001
REM Point the frontend to the correct IP for the backend
set API_URL=/api

REM Allow the frontend at the specific IP to talk to the backend
set CORS_ALLOWED_ORIGINS=http://localhost:%FRONTEND_PORT%,http://%SERVER_IP%:%FRONTEND_PORT%

echo ============================================
echo    BOM Management System - Network Restart
echo    Server IP: %SERVER_IP%
echo ============================================
echo.

REM === Ensure PostgreSQL is running ===
echo [1/5] Checking PostgreSQL service...
sc query postgresql-x64-18 | find "RUNNING" >nul 2>&1
if %errorlevel% neq 0 (
    echo      Starting PostgreSQL service...
    net start postgresql-x64-18 >nul 2>&1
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
echo [3/5] Starting Backend on http://%SERVER_IP%:%BACKEND_PORT%
REM Pass CORS_ALLOWED_ORIGINS to the backend
start "BOM Backend" cmd /k "set PORT=%BACKEND_PORT% && set CORS_ALLOWED_ORIGINS=%CORS_ALLOWED_ORIGINS% && node server.js"

REM Wait for backend to start
timeout /t 3 /nobreak >NUL

REM === Start Frontend ===
echo.
echo [4/5] Starting Frontend on http://%SERVER_IP%:%FRONTEND_PORT%
REM Set HOST and API_URL in the current environment so they are inherited by the new process
set HOST=0.0.0.0
set REACT_APP_API_URL=%API_URL%
REM We don't need to set PORT here because package.json script forces it to 3000, 
REM but we'll set it just in case logic changes.
set PORT=%FRONTEND_PORT%

start "BOM Frontend" cmd /k "cd client && npm start"

REM === Open Browser ===
echo.
echo [5/5] Waiting for servers to initialize...
timeout /t 5 /nobreak >NUL

echo.
echo.
echo      Note: Browser might not start automatically on the correct IP.
echo      If not, open: http://%SERVER_IP%:%FRONTEND_PORT%

echo.
echo ============================================
echo    Servers Restarted!
echo ============================================
endlocal
