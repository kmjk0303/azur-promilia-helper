import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { execFileSync } from 'child_process';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const asar = require('@electron/asar');
const { rcedit } = require('rcedit');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PKG = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));

const APP_NAME = '藍原小助手';
const EXE_NAME = `${APP_NAME}.exe`;
const ELECTRON_DIST = path.join(ROOT, 'node_modules', 'electron', 'dist');
const RELEASE_DIR = path.join(ROOT, 'release', APP_NAME);
const STAGE_DIR = path.join(ROOT, 'release', '_stage_app');
const ICON_PATH = path.join(ROOT, 'build', 'icon.ico');
const KEEP_LOCALES = new Set(['zh-TW.pak', 'zh-CN.pak', 'en-US.pak']);

function copyDirFiltered(src, dst, filterFn = null) {
  fs.mkdirSync(dst, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const sPath = path.join(src, entry.name);
    const dPath = path.join(dst, entry.name);
    if (filterFn && !filterFn(sPath, entry)) continue;
    if (entry.isDirectory()) {
      copyDirFiltered(sPath, dPath, filterFn);
    } else {
      fs.copyFileSync(sPath, dPath);
    }
  }
}

async function main() {
  const t0 = Date.now();
  if (!fs.existsSync(path.join(ROOT, 'dist', 'index.html'))) {
    throw new Error('找不到 dist/index.html，請先執行 npm run build:web');
  }
  if (!fs.existsSync(ELECTRON_DIST)) {
    throw new Error('找不到 node_modules/electron/dist，請先執行 npm install');
  }

  // 1. 產生多解析度專屬圖示 build/icon.ico
  if (!fs.existsSync(ICON_PATH)) {
    console.log('[1/5] 產生專屬圖示 build/icon.ico...');
    execFileSync(
      'powershell.exe',
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(ROOT, 'scripts', 'gen-icon.ps1'), '-OutPath', ICON_PATH],
      { stdio: 'inherit' }
    );
  } else {
    console.log('[1/5] 使用現有圖示 build/icon.ico');
  }

  // 2. 準備精簡 app 暫存目錄（不含任何 devDependencies 與多餘原始碼）
  console.log('[2/5] 整理精簡應用程式內容...');
  fs.rmSync(STAGE_DIR, { recursive: true, force: true });
  fs.mkdirSync(STAGE_DIR, { recursive: true });

  const prodPkg = {
    name: PKG.name,
    productName: APP_NAME,
    version: PKG.version,
    description: PKG.description,
    main: PKG.main,
  };
  fs.writeFileSync(path.join(STAGE_DIR, 'package.json'), JSON.stringify(prodPkg, null, 2), 'utf8');
  copyDirFiltered(path.join(ROOT, 'dist'), path.join(STAGE_DIR, 'dist'));
  copyDirFiltered(path.join(ROOT, 'electron'), path.join(STAGE_DIR, 'electron'));
  fs.mkdirSync(path.join(STAGE_DIR, 'build'), { recursive: true });
  fs.copyFileSync(ICON_PATH, path.join(STAGE_DIR, 'build', 'icon.ico'));

  // 3. 複製本機 Electron 執行期並精簡多餘語系檔（省下 ~28MB）
  console.log('[3/5] 建立 Windows 執行期目錄...');
  fs.rmSync(RELEASE_DIR, { recursive: true, force: true });
  copyDirFiltered(ELECTRON_DIST, RELEASE_DIR, (fullPath, entry) => {
    const rel = path.relative(ELECTRON_DIST, fullPath).replace(/\\/g, '/');
    if (rel === 'resources/default_app.asar') return false;
    if (rel.startsWith('locales/') && !entry.isDirectory()) {
      return KEEP_LOCALES.has(entry.name);
    }
    return true;
  });

  // 4. 打包 app.asar 並自動解包 *.ps1 / *.ico（讓 PowerShell 與 Windows 圖示可直接讀取）
  console.log('[4/5] 封裝 app.asar（自動解包 PowerShell 引擎）...');
  const asarOut = path.join(RELEASE_DIR, 'resources', 'app.asar');
  await asar.createPackageWithOptions(STAGE_DIR, asarOut, {
    unpack: '*.{ps1,ico}',
  });
  fs.rmSync(STAGE_DIR, { recursive: true, force: true });

  // 5. 更名為「藍原小助手.exe」並寫入專屬圖示、版本資訊與 UAC 最高權限清單
  console.log('[5/5] 封裝藍原小助手.exe 圖示與 Windows 中繼資料...');
  const oldExe = path.join(RELEASE_DIR, 'electron.exe');
  const newExe = path.join(RELEASE_DIR, EXE_NAME);
  fs.renameSync(oldExe, newExe);

  await rcedit(newExe, {
    icon: ICON_PATH,
    'file-version': PKG.version,
    'product-version': PKG.version,
    'requested-execution-level': 'highestAvailable',
    'version-string': {
      CompanyName: APP_NAME,
      FileDescription: '藍色星原：旅謠 遊戲覆蓋輔助工具',
      ProductName: APP_NAME,
      OriginalFilename: EXE_NAME,
      InternalName: APP_NAME,
    },
  });

  // 在專案根目錄建立乾淨捷徑（雙擊直接啟動 .exe，無命令提示字元黑框）
  const lnkPath = path.join(ROOT, `${APP_NAME}.lnk`);
  const psCreateLnk = `
    $ws = New-Object -ComObject WScript.Shell;
    $sc = $ws.CreateShortcut('${lnkPath.replace(/'/g, "''")}');
    $sc.TargetPath = '${newExe.replace(/'/g, "''")}';
    $sc.WorkingDirectory = '${RELEASE_DIR.replace(/'/g, "''")}';
    $sc.IconLocation = '${newExe.replace(/'/g, "''")},0';
    $sc.Description = '藍原小助手 - 藍色星原：旅謠 覆蓋工具';
    $sc.Save();
  `;
  execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', psCreateLnk]);

  const asarSizeKB = Math.round(fs.statSync(asarOut).size / 1024);
  const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
  console.log(`✅ 打包完成 (${elapsed}s)！`);
  console.log(`   執行檔：${newExe}`);
  console.log(`   快速捷徑：${lnkPath}`);
  console.log(`   app.asar 大小：${asarSizeKB} KB`);
}

main().catch((err) => {
  console.error('❌ 打包失敗：', err);
  process.exit(1);
});
