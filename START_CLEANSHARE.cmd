@echo off
cd /d "%~dp0"
where py >nul 2>nul
if %errorlevel%==0 (
  py -3 -u serve.py --launch
) else (
  where python >nul 2>nul
  if errorlevel 1 (
    echo Python 3 is required. Install from https://www.python.org/downloads/windows/
    pause
    exit /b 1
  )
  python -u serve.py --launch
)
pause
