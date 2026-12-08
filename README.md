# 藍原小助手 — 《藍色星原：旅謠》遊戲覆蓋工具箱

專為《藍色星原：旅謠》（Azur Promilia）打造的 Windows 桌面遊戲覆蓋（Always-on-Top Overlay）綜合工具箱，採用 **Electron + React + TypeScript + Windows 原生 WinRT OCR + WGC（Windows Graphics Capture）GPU 擷取** 打造，100% 本地運行，不讀取遊戲記憶體、不注入 DLL。

---

## ✨ 核心功能

- **📖 官方 204 種星臨圖志追蹤 & 自動連掃**
  - 內建完整 204 種官方奇波固定圖鑑（含元素／家族／進化階段），自動對齊並杜絕 OCR 雜訊。
  - 支援 **「未滿 5 隻」優先補抓清單**、**7×3 總覽自動找未捕獲黑影**、以及背景自動連掃同步捕獲數與立繪。
- **🏠 奇波小屋全箱連掃 & 智慧鎖定／解鎖管理**
  - 支援自動掃描全部箱子（自動辨識箱號，繞回起始箱自動結束），實機校準 6×5 網格與六維潛能雷達（精準區分 `S / SS / SSS`）。
  - **自動上鎖**：可自由選擇 `S / SS / SSS` 極品潛能、**40 種官方稀有種（含恆光之蛋孵蛋稀有種、A 變體、完全體霸主）**與視覺化 204 圖鑑「額外必鎖奇波」。
  - **🚫 不練／不鎖名單 ＋ 自動解鎖**：透過搜尋式 204 奇波點選器指定不想練的奇波，普通個體即使有 `S～SSS` 也不鎖，已鎖的自動解鎖方便放生。
  - **🌟 閃光／異色／星彩最高優先保留**：內建實機校準的 6×5 格 `✦` 閃光星芒偵測＋星彩／異色辨識，即使在「不練名單」中也會強制保留上鎖、絕不誤解。
- **⚡ 星原體力（原初之流）自動辨識**
  - 自動讀取右上角體力上限（支援 300 體與溢出值）並即時計算回滿時間，顯示於總覽、養成規劃與迷你 HUD。
- **📡 全域背景自動監看 & 家園定時收菜**
  - 升級 **WGC（Windows Graphics Capture）GPU 後台擷取**（自動降級 DWM `PrintWindow`）與小圖基準模板匹配（~3ms 免 OCR）。
  - 打開遊戲內大地圖自動彈出透明「未捕獲奇波標記層」，並支援家園中樞定時收菜。
- **🧮 養成日常・抽卡保底・3+3 配隊傷害試算**
  - 完整支援限定／恆常／始源三池保底計算、角色突破素材缺口試算、3 星臨者 + 3 奇波配隊模擬與 A/B 傷害對比。
- **🧹 嚴格系統資源回收**
  - 停止監看／掃描時即時歸還 WGC GPU 擷取工作階段；關閉程式時完整銷毀系統匣、解除全域熱鍵、停止所有螢幕串流與 OCR Worker、並確保背景 PowerShell 子行程零殘留。

---

## 🚀 快速開始

### 方式一：直接下載完整工具箱（推薦給一般玩家）
1. 前往本專案的 **GitHub Releases** 下載最新 `藍原小助手-完整工具箱-v*.zip`。
2. 解壓縮至任意資料夾，雙擊 **`一鍵啟動藍原小助手.bat`** 或進入資料夾雙擊 **`藍原小助手.exe`**。
3. 建議將遊戲顯示模式設為 **「16:9 無邊框視窗化」**，並允許系統管理員權限（UAC）以支援背景點擊與全域熱鍵。

### 方式二：從原始碼建置與開發
需求：**Windows 10 (2004+) / Windows 11**、**Node.js 18+**。

```bash
# 1. 安裝相依套件
npm install

# 2. 開發模式（熱重載）
npm run dev

# 3. 建置並打包獨立 Windows .exe
npm run build:exe

# 4. 匯出完整可攜式工具箱資料夾與 .zip（可直接上傳 GitHub Releases）
npm run export:toolbox
```

---

## ⌨️ 全域快捷鍵

| 快捷鍵 | 功能 |
| --- | --- |
| `Alt + X` | 顯示 / 隱藏輔助視窗 |
| `Alt + M` | 切換 **精簡迷你 HUD 懸浮條**（體力 / 未滿 5 隻 / 保底水位） |
| `Alt + L` | 切換 **滑鼠穿透鎖定**（鎖定後不阻擋遊戲操作） |
| `Alt + S` | 一鍵避開視窗擷取遊戲畫面並進入 OCR 框選計算 |
| `Alt + G` | 開啟 / 關閉遊戲內大地圖透明覆蓋層 |
| `F10` / `Alt + Q` | 自動連掃腳本**緊急停止** |
| `Ctrl + V` | 於單張截圖框選頁直接貼上剪貼簿圖片 |

---

## 📁 專案結構

```text
.
├── electron/                  # Electron 主行程與 Windows 原生後端
│   ├── main.cjs               # 視窗管理、覆蓋層、IPC、全域熱鍵與資源回收
│   ├── preload.cjs            # 安全 ContextBridge API
│   ├── autoInput.cjs          # 後台輸入與 WGC 擷取服務管理
│   ├── win-input-worker.ps1   # Win32 PostMessage/Seize 輸入 + WGC GPU 擷取引擎
│   ├── winOcr.cjs             # Windows 原生 OCR 服務管理
│   └── win-ocr-worker.ps1     # WinRT OcrEngine 背景工作行程
├── src/                       # React + TypeScript 前端介面與核心演算法
│   ├── components/            # 各功能分頁與 UI 元件（總覽/奇波/自動掃描/抽卡/配隊）
│   ├── data/                  # 官方 204 隻固定圖鑑、40 種稀有種定義與空初始範本
│   ├── hooks/                 # 全域背景自動監看 Hook
│   └── utils/                 # 圖志/小屋/體力掃描器、跨頁導航、模板匹配與傷害計算
├── scripts/
│   ├── gen-icon.ps1           # 多解析度應用程式圖示產生器
│   ├── package-win.mjs        # 獨立 Windows .exe 封裝腳本
│   └── export-toolbox.mjs     # 完整可攜式工具箱資料夾 & .zip 匯出腳本
├── build/icon.ico             # 應用程式圖示
├── docs/ui-coordinates.md     # 遊戲 16:9 客戶區 UI 座標校準對照表
└── package.json
```

---

## 🔒 安全性與使用須知

- 本工具僅使用 Windows 標準畫面擷取（WGC / DWM / DXGI）與本地端 OCR（Windows WinRT OCR / Tesseract.js），**不修改遊戲檔案、不讀取遊戲記憶體、不連網回傳任何個人資料**。
- 所有圖鑑、小屋與設定皆儲存於本機，支援一鍵匯出／匯入 JSON 備份。
- 詳細 UI 座標與頁面導航對照請見 [docs/ui-coordinates.md](docs/ui-coordinates.md)。

## 📄 License

[MIT License](LICENSE)
