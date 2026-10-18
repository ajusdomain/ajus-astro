@echo off
rem Rebuild dist/ from source files and deploy to ajus-astro.netlify.app
cd /d "%~dp0"
copy /y index.html styles.css app.js astro-core.js dist\ >nul
xcopy /y /q vendor\*.* dist\vendor\ >nul
npx netlify-cli deploy --dir=dist --prod
