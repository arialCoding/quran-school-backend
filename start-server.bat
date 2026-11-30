@echo off
setlocal

REM Remove any existing container with the same name (ignore errors if none exists)
docker rm -f backend-api >nul 2>&1

REM Build the image and tag it (-t) with a name
docker build -t quran-school-backend .
if errorlevel 1 (
    echo Build failed.
    exit /b 1
)

docker rm -f backend-api >nul 2>&1 || ver >nul

REM Run the container in the background (-d) and map host port to container port (-p)
docker run -d -p 3000:3000 ^
  --env-file .env ^
  -v quran-school-data:/app/data ^
  --name backend-api ^
  quran-school-backend
if errorlevel 1 (
    echo Failed to start container.
    exit /b 1
)

echo.
echo Server started at http://localhost:3000
echo View logs with: docker logs -f backend-api

endlocal
