import React, { useEffect, useRef, useState } from 'react';
import {
  Download,
  ExternalLink,
  FileJson,
  Keyboard,
  Monitor,
  RefreshCw,
  RotateCcw,
  Upload,
} from 'lucide-react';
import { AppData, GithubUpdateResult } from '../types';
import { createEmptyData } from '../data/seedData';
import { exportDataToJson, mergeImportedJson } from '../utils/storage';
import {
  DEFAULT_GITHUB_REPO,
  FALLBACK_APP_VERSION,
  formatAssetSize,
  openExternalSafe,
} from '../utils/githubUpdater';

interface SettingsTabProps {
  data: AppData;
  onReplaceData: (next: AppData) => void;
  onToast: (msg: string) => void;
  updateInfo?: GithubUpdateResult | null;
  isCheckingUpdate?: boolean;
  autoCheckUpdate?: boolean;
  onToggleAutoCheckUpdate?: (enabled: boolean) => void;
  onCheckUpdateNow?: () => void;
  onOpenUpdatePrompt?: () => void;
}

export const SettingsTab: React.FC<SettingsTabProps> = ({
  data,
  onReplaceData,
  onToast,
  updateInfo,
  isCheckingUpdate = false,
  autoCheckUpdate = true,
  onToggleAutoCheckUpdate,
  onCheckUpdateNow,
  onOpenUpdatePrompt,
}) => {
  const [appVersion, setAppVersion] = useState<string>(FALLBACK_APP_VERSION);
  useEffect(() => {
    window.overlayAPI?.getAppVersion?.().then((v) => {
      if (v) setAppVersion(v);
    }).catch(() => {});
  }, []);
  const [importMode, setImportMode] = useState<'merge' | 'replace'>('merge');
  const [pasteText, setPasteText] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const handleExport = async () => {
    const ok = await exportDataToJson(data);
    if (ok) onToast('已成功匯出 JSON 備份檔案！');
  };

  const processJsonString = (raw: string) => {
    try {
      const parsed = JSON.parse(raw);
      const res = mergeImportedJson(data, parsed, importMode);
      if (!res.ok || !res.data) {
        onToast(`匯入失敗：${res.error}`);
        return;
      }
      onReplaceData(res.data);
      onToast(res.summary || '資料匯入成功！');
    } catch {
      onToast('JSON 語法解析失敗，請確認格式是否正確');
    }
  };

  const handleImportFile = async () => {
    if (window.overlayAPI?.importJson) {
      const res = await window.overlayAPI.importJson();
      if (res.ok && res.content) {
        processJsonString(res.content);
      }
      return;
    }
    fileRef.current?.click();
  };

  const onBrowserFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        processJsonString(reader.result);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleClearAll = () => {
    if (!confirmClear) {
      setConfirmClear(true);
      onToast('請再點一次「確認清空」以刪除所有資料');
      window.setTimeout(() => setConfirmClear(false), 4500);
      return;
    }
    setConfirmClear(false);
    onReplaceData(createEmptyData());
    onToast('已清空所有資料，恢復為空白狀態！');
  };

  return (
    <div className="col">
      {/* GitHub 資源自動檢查更新 */}
      <div className="card col" style={{ gap: 9 }}>
        <div className="row-between wrap" style={{ gap: 8 }}>
          <div className="card-title" style={{ marginBottom: 0 }}>
            <RefreshCw size={15} color="#38bdf8" />
            GitHub 資源自動更新檢查
            <span className="tag" style={{ fontSize: 10.5, fontWeight: 600 }}>
              目前 v{updateInfo?.currentVersion || appVersion}
            </span>
            {updateInfo?.hasUpdate && (
              <span className="tag tag-gold" style={{ fontSize: 10.5 }}>
                🚀 有新版 v{updateInfo.latestVersion}
              </span>
            )}
          </div>
          <div className="row wrap" style={{ gap: 6 }}>
            <button
              className="btn btn-secondary btn-sm"
              onClick={() => openExternalSafe(`https://github.com/${DEFAULT_GITHUB_REPO}/releases`)}
            >
              <ExternalLink size={12} /> GitHub Releases
            </button>
            <button
              className="btn btn-primary btn-sm"
              disabled={isCheckingUpdate}
              onClick={() => onCheckUpdateNow?.()}
            >
              <RefreshCw size={12} /> {isCheckingUpdate ? '檢查中...' : '立即檢查更新'}
            </button>
            {updateInfo?.hasUpdate && (
              <button
                className="btn btn-success btn-sm"
                onClick={() => onOpenUpdatePrompt?.()}
              >
                <Download size={12} /> 更新 v{updateInfo.latestVersion}
              </button>
            )}
          </div>
        </div>

        <div className="row-between wrap" style={{ gap: 8, fontSize: 12 }}>
          <label className="row" style={{ gap: 6, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={autoCheckUpdate}
              onChange={(e) => onToggleAutoCheckUpdate?.(e.target.checked)}
            />
            啟動時自動檢查 GitHub 最新版本（發現新版時自動彈窗詢問是否更新）
          </label>
          <span className="muted" style={{ fontSize: 11 }}>
            {updateInfo
              ? updateInfo.ok
                ? updateInfo.hasUpdate
                  ? `最新 v${updateInfo.latestVersion}${
                      updateInfo.assetSizeBytes ? ` (${formatAssetSize(updateInfo.assetSizeBytes)})` : ''
                    }・檢查於 ${new Date(updateInfo.checkedAt).toLocaleTimeString('zh-TW')}`
                  : `${updateInfo.note || '已是最新版本'}・檢查於 ${new Date(
                      updateInfo.checkedAt
                    ).toLocaleTimeString('zh-TW')}`
                : `檢查失敗：${updateInfo.error || '無法連線'}`
              : `來源：${DEFAULT_GITHUB_REPO}`}
          </span>
        </div>
      </div>

      {/* 遊戲覆蓋使用教學與快捷鍵 */}
      <div className="grid-2">
        <div className="card col">
          <div className="card-title" style={{ marginBottom: 4 }}>
            <Monitor size={15} color="#38bdf8" />
            如何覆蓋在《藍色星原：旅謠》遊戲上方顯示？
          </div>
          <ol style={{ paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 5, fontSize: 12, color: '#cbd5e1' }}>
            <li>
              在《藍色星原》遊戲內「畫面設定」中，將顯示模式設為{' '}
              <strong style={{ color: '#fde047' }}>「無邊框視窗化」</strong>（Borderless Windowed）。
            </li>
            <li>
              本工具已預設啟用最高層級置頂（Always-on-Top），開啟後即可直接漂浮在遊戲畫面上方。
            </li>
            <li>
              拖曳頂部列可移動視窗，調整上方<strong>透明度滑桿</strong>可依遊戲亮度微調遮擋程度。
            </li>
            <li>
              戰鬥或跑圖時按 <span className="kbd">Alt+M</span> 縮小為迷你懸浮條，或按{' '}
              <span className="kbd">Alt+L</span> 開啟滑鼠穿透模式，操作完全不卡鍵盤滑鼠！
            </li>
          </ol>
        </div>

        <div className="card col">
          <div className="card-title" style={{ marginBottom: 4 }}>
            <Keyboard size={15} color="#fde047" />
            全域快捷鍵一覽（遊戲中直接有效）
          </div>
          <div className="col" style={{ gap: 7, fontSize: 12.5 }}>
            <div className="row-between">
              <span>顯示 / 隱藏輔助視窗</span>
              <span className="kbd">Alt + X</span>
            </div>
            <div className="row-between">
              <span>切換精簡迷你 HUD 懸浮條</span>
              <span className="kbd">Alt + M</span>
            </div>
            <div className="row-between">
              <span>切換滑鼠穿透鎖定（防誤點）</span>
              <span className="kbd">Alt + L</span>
            </div>
            <div className="row-between">
              <span>一鍵自動避開視窗擷取遊戲畫面並 OCR 計算</span>
              <span className="kbd">Alt + S</span>
            </div>
            <div className="row-between">
              <span>開啟 / 關閉遊戲內地圖透明覆蓋層（未捕獲奇波標記＋素素全圖）</span>
              <span className="kbd">Alt + G</span>
            </div>
            <div className="row-between">
              <span>腳本自動連掃緊急停止</span>
              <span className="kbd">F10 / Alt + Q</span>
            </div>
            <div className="row-between">
              <span>抓圖工作台內貼上剪貼簿截圖</span>
              <span className="kbd">Ctrl + V</span>
            </div>
          </div>
        </div>
      </div>

      {/* JSON 匯出 / 匯入與改版資料擴充 */}
      <div className="card col">
        <div className="row-between wrap">
          <div className="card-title" style={{ marginBottom: 0 }}>
            <FileJson size={15} color="#34d399" />
            資料管理與 JSON 備份 / 改版更新匯入
          </div>
          <span className="muted" style={{ fontSize: 11.5 }}>
            目前內存：圖志 {data.kibos.length} 種・小屋個體 {data.cabinSpecimens.length} 隻・角色{' '}
            {data.characters.length} 位・抽卡 {data.gacha.records.length} 筆
          </span>
        </div>

        <div className="row wrap" style={{ gap: 8 }}>
          <button className="btn btn-primary" onClick={handleExport}>
            <Download size={14} /> 匯出完整備份 (.json)
          </button>

          <select
            value={importMode}
            onChange={(e) => setImportMode(e.target.value as 'merge' | 'replace')}
          >
            <option value="merge">匯入模式：智慧合併（保留較高奇波捕獲數）</option>
            <option value="replace">匯入模式：完整覆蓋現有資料</option>
          </select>

          <button className="btn btn-success" onClick={handleImportFile}>
            <Upload size={14} /> 從檔案匯入 JSON
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            style={{ display: 'none' }}
            onChange={onBrowserFileSelected}
          />

          <button
            className="btn btn-danger"
            style={{ marginLeft: 'auto' }}
            onClick={handleClearAll}
          >
            <RotateCcw size={13} /> {confirmClear ? '確定清空？（再點一次）' : '清空全部資料'}
          </button>
        </div>

        <div className="col" style={{ gap: 6, marginTop: 4 }}>
          <label className="field-label">
            快速貼上 JSON 擴充（支援貼上完整備份，或單獨貼上新奇波陣列，例如{' '}
            <code>{`[{"name":"新奇波","dexNo":"NO.201","elements":["風"],"region":"青華鄉","capturedCount":0,"targetCount":5}]`}</code>
            ）：
          </label>
          <textarea
            rows={5}
            value={pasteText}
            onChange={(e) => setPasteText(e.target.value)}
            placeholder="在此貼上 JSON 內容..."
            style={{ width: '100%', fontFamily: 'Consolas, monospace' }}
          />
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button
              className="btn btn-secondary"
              disabled={!pasteText.trim()}
              onClick={() => {
                processJsonString(pasteText);
                setPasteText('');
              }}
            >
              解析並套用貼上的 JSON
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
