import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { execFileSync } from 'child_process';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PKG = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));

const APP_NAME = '藍原小助手';
const VERSION = PKG.version || '1.0.0';
const BUNDLE_NAME = `${APP_NAME}-完整工具箱-v${VERSION}`;
const SRC_RELEASE = path.join(ROOT, 'release', APP_NAME);
const EXPORT_ROOT = path.join(ROOT, 'export');
const BUNDLE_DIR = path.join(EXPORT_ROOT, BUNDLE_NAME);
const ZIP_PATH = path.join(EXPORT_ROOT, `${BUNDLE_NAME}.zip`);

function copyDir(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dst, entry.name);
    if (entry.isDirectory()) {
      copyDir(s, d);
    } else {
      fs.copyFileSync(s, d);
    }
  }
}

function main() {
  const t0 = Date.now();
  const exeCheck = path.join(SRC_RELEASE, `${APP_NAME}.exe`);
  if (!fs.existsSync(exeCheck)) {
    throw new Error(`找不到 ${exeCheck}，請先執行 npm run build:exe`);
  }

  console.log(`[1/3] 建立可攜式工具箱目錄：${BUNDLE_DIR}`);
  fs.rmSync(BUNDLE_DIR, { recursive: true, force: true });
  fs.mkdirSync(BUNDLE_DIR, { recursive: true });

  // 直接將完整免安裝執行期放在工具箱第一層（打開壓縮檔馬上看到 藍原小助手.exe，不再多包一層子資料夾）
  copyDir(SRC_RELEASE, BUNDLE_DIR);
  fs.rmSync(path.join(BUNDLE_DIR, 'data'), { recursive: true, force: true });
  fs.writeFileSync(
    path.join(BUNDLE_DIR, 'portable.flag'),
    'Portable mode enabled: stores all user data locally inside ./data/ with zero pre-filled initial data.\r\n',
    'utf8'
  );

  // 建立給玩家看的使用說明
  const guideContent = [
    `==========================================================`,
    `  ${APP_NAME} v${VERSION} — 《藍色星原：旅謠》完整工具箱`,
    `==========================================================`,
    ``,
    `【一、快速啟動】`,
    `1. 建議將整個資料夾解壓縮到非系統碟或桌面任意位置。`,
    `2. 直接雙擊資料夾內的「${APP_NAME}.exe」即可啟動。`,
    `3. 跳出系統管理員權限（UAC）提示時請按「是」，否則遊戲視窗會擋掉背景自動點擊與全域熱鍵。`,
    `4. 建議遊戲顯示模式設為「16:9 無邊框視窗化」以獲得最佳辨識與覆蓋體驗。`,
    ``,
    `【二、全域快捷鍵】`,
    `- Alt + X  ：顯示 / 隱藏輔助視窗`,
    `- Alt + M  ：切換精簡迷你 HUD 懸浮條`,
    `- Alt + L  ：切換滑鼠穿透鎖定（鎖定後不卡遊戲操作）`,
    `- Alt + S  ：一鍵抓圖並進入 OCR 框選計算`,
    `- Alt + G  ：開啟 / 關閉遊戲內大地圖未捕獲奇波覆蓋層`,
    `- F10 / Alt + Q ：自動連掃腳本緊急停止`,
    ``,
    `【三、常用功能提示】`,
    `- 星臨圖志：內建官方 204 種固定圖鑑，可在「自動掃描」一鍵連掃更新捕獲進度。`,
    `- 奇波小屋：在「自動掃描 → 小屋鎖定／名單」可自由選擇 S / SS / SSS 鎖定門檻、40 種稀有種自動鎖、`,
    `  不練名單（普通個體不上鎖且已鎖自動解鎖），並預設保留所有閃光／異色／星彩個體。`,
    `- 背景監看：點擊視窗右上角「自動監看」即可邊玩邊同步圖志、小屋、體力與大地圖。`,
    `- 資源回收：停止監看／連掃時即歸還 GPU 擷取資源；點右上角 X 或系統匣「離開」將完整釋放所有背景程序。`,
    ``,
    `【四、備份與安全】`,
    `- 預設 0 初始資料（完全空白啟動），所有掃描與紀錄獨立存放於本資料夾內的「data\\」，刪除該資料夾即可恢復全新狀態。`,
    `- 100% 本地運行，僅使用 Windows 標準畫面擷取與 WinRT OCR，不讀記憶體、不注入 DLL。`,
    `- 可於「資料設定」分頁隨時匯出 / 匯入 JSON 備份。`,
    ``,
  ].join('\r\n');
  fs.writeFileSync(path.join(BUNDLE_DIR, '使用說明.txt'), guideContent, 'utf8');

  if (fs.existsSync(path.join(ROOT, 'LICENSE'))) {
    fs.copyFileSync(path.join(ROOT, 'LICENSE'), path.join(BUNDLE_DIR, 'LICENSE.txt'));
  }

  console.log(`[2/3] 壓縮完整工具箱 ZIP（供 GitHub Releases 或直接分享）...`);
  if (fs.existsSync(ZIP_PATH)) fs.rmSync(ZIP_PATH, { force: true });
  const psZip = `
    Add-Type -AssemblyName System.IO.Compression.FileSystem;
    [System.IO.Compression.ZipFile]::CreateFromDirectory(
      '${BUNDLE_DIR.replace(/'/g, "''")}',
      '${ZIP_PATH.replace(/'/g, "''")}',
      [System.IO.Compression.CompressionLevel]::Optimal,
      $true
    );
  `;
  execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', psZip], {
    stdio: 'inherit',
  });

  const zipSizeMB = (fs.statSync(ZIP_PATH).size / (1024 * 1024)).toFixed(1);

  // 同步更新純淨的 GitHub 上傳用原始碼資料夾（自動排除 node_modules/dist/release/export/.lnk）
  const ghDir = path.join(EXPORT_ROOT, 'github-upload-source');
  fs.rmSync(ghDir, { recursive: true, force: true });
  fs.mkdirSync(ghDir, { recursive: true });
  for (const dir of ['src', 'electron', 'scripts', 'docs', 'build']) {
    const s = path.join(ROOT, dir);
    if (fs.existsSync(s)) copyDir(s, path.join(ghDir, dir));
  }
  for (const file of [
    '.gitignore',
    'LICENSE',
    'README.md',
    'index.html',
    'package.json',
    'package-lock.json',
    'tsconfig.json',
    'vite.config.ts',
    '啟動藍原小助手.bat',
    '以系統管理員啟動藍原小助手.bat',
  ]) {
    const s = path.join(ROOT, file);
    if (fs.existsSync(s)) fs.copyFileSync(s, path.join(ghDir, file));
  }

  const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
  console.log(`[3/3] ✅ 完整工具箱與 GitHub 純淨原始碼匯出完成 (${elapsed}s)！`);
  console.log(`   可攜式資料夾：${BUNDLE_DIR}`);
  console.log(`   壓縮發布檔：  ${ZIP_PATH} (${zipSizeMB} MB)`);
  console.log(`   GitHub 原始碼：${ghDir}`);
}

main();
