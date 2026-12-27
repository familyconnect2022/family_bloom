@echo off
setlocal
cd /d "%~dp0"
node -e "const a=require('./app.json').expo;if(a.android.package!=='com.familybloom.android.bcs.test'||a.android.googleServicesFile)process.exit(1)"
if errorlevel 1 goto fail
node verify-entry.cjs
if errorlevel 1 goto fail
if exist package-lock.json (
 call npm ci --no-audit --no-fund
) else (
 call npm install --no-audit --no-fund
)
if errorlevel 1 goto fail
call npx --no-install expo prebuild --platform android --clean
if errorlevel 1 goto fail
cd android
call gradlew.bat :app:assembleRelease
if errorlevel 1 goto fail
echo APK output: %CD%\app\build\outputs\apk\release
echo Verify the APK is signed for TEST and package com.familybloom.android.bcs.test before installing.
echo Never sign with the production Family Bloom key. If unsigned, sign with a dedicated TEST key.
exit /b 0
:fail
echo BCS Test build failed. Production app was not selected. Check the error above.
exit /b 1
