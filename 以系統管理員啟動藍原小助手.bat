@echo off
chcp 65001 >nul
cd /d "%~dp0"
net session >nul 2>&1
if %errorlevel% neq 0 (
  echo 正在請求系統管理員權限以支援對遊戲視窗連掃與全域熱鍵...
  powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
  exit /b
)
powershell -NoProfile -Command "$d='dist\index.html'; if(-not (Test-Path $d)){exit 1}; $t=(Get-Item $d).LastWriteTime; $n=Get-ChildItem -Recurse -File src,index.html,vite.config.ts | Where-Object { $_.LastWriteTime -gt $t } | Select-Object -First 1; if($n){exit 1}else{exit 0}"
if errorlevel 1 (
  echo 偵測到原始碼有更新，正在重新建置前端介面...
  call npm run build
)
start "" cmd /c "npm start"
