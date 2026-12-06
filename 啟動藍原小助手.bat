@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo 正在啟動【藍原小助手 — 藍色星原：旅謠 遊戲覆蓋輔助工具】...
powershell -NoProfile -Command "$d='dist\index.html'; if(-not (Test-Path $d)){exit 1}; $t=(Get-Item $d).LastWriteTime; $n=Get-ChildItem -Recurse -File src,index.html,vite.config.ts | Where-Object { $_.LastWriteTime -gt $t } | Select-Object -First 1; if($n){exit 1}else{exit 0}"
if errorlevel 1 (
  echo 偵測到原始碼有更新，正在重新建置前端介面...
  call npm run build
)
start "" cmd /c "npm start"
