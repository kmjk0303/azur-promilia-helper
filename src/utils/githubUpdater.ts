import { GithubUpdateResult } from '../types';

export const DEFAULT_GITHUB_REPO = 'kmjk0303/azur-promilia-helper';
export const FALLBACK_APP_VERSION = '1.0.0';

const UPDATE_CFG_KEY = 'azur_promilia_github_update_cfg_v1';

export interface UpdatePreferences {
  autoCheckOnLaunch: boolean;
  dismissedVersion: string;
}

const DEFAULT_PREFS: UpdatePreferences = {
  autoCheckOnLaunch: true,
  dismissedVersion: '',
};

export function loadUpdatePreferences(): UpdatePreferences {
  try {
    const raw = localStorage.getItem(UPDATE_CFG_KEY);
    if (raw) {
      return { ...DEFAULT_PREFS, ...JSON.parse(raw) };
    }
  } catch {
    // ignore
  }
  return { ...DEFAULT_PREFS };
}

export function saveUpdatePreferences(patch: Partial<UpdatePreferences>): UpdatePreferences {
  const next = { ...loadUpdatePreferences(), ...patch };
  try {
    localStorage.setItem(UPDATE_CFG_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

function parseSemver(v: string): [number, number, number] {
  const clean = String(v || '')
    .trim()
    .replace(/^v/i, '')
    .split(/[-+]/)[0];
  const parts = clean.split('.').map((n) => {
    const val = parseInt(n, 10);
    return Number.isFinite(val) ? val : 0;
  });
  return [parts[0] || 0, parts[1] || 0, parts[2] || 0];
}

export function isNewerVersion(latest: string, current: string): boolean {
  const a = parseSemver(latest);
  const b = parseSemver(current);
  for (let i = 0; i < 3; i++) {
    if (a[i] !== b[i]) return a[i] > b[i];
  }
  return false;
}

export async function checkGithubUpdateNow(
  repo: string = DEFAULT_GITHUB_REPO
): Promise<GithubUpdateResult> {
  if (window.overlayAPI?.checkGithubUpdate) {
    return window.overlayAPI.checkGithubUpdate({ repo });
  }

  // 瀏覽器預覽模式備援（直接使用公開 GitHub API）
  const checkedAt = Date.now();
  const currentVersion = FALLBACK_APP_VERSION;
  try {
    const res = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
      headers: { Accept: 'application/vnd.github+json' },
    });
    if (res.status === 404) {
      return {
        ok: true,
        repo,
        currentVersion,
        latestVersion: currentVersion,
        hasUpdate: false,
        releaseUrl: `https://github.com/${repo}/releases`,
        checkedAt,
        note: '倉庫目前尚未發布 Release 版本',
      };
    }
    if (!res.ok) {
      return {
        ok: false,
        repo,
        currentVersion,
        latestVersion: currentVersion,
        hasUpdate: false,
        checkedAt,
        error: `GitHub API HTTP ${res.status}`,
      };
    }
    const rel = await res.json();
    const tag = String(rel.tag_name || rel.name || '');
    const latestVersion = tag.replace(/^v/i, '') || currentVersion;
    const assets: { name?: string; browser_download_url?: string; size?: number }[] = Array.isArray(
      rel.assets
    )
      ? rel.assets
      : [];
    const preferred =
      assets.find((a) => /\.zip$/i.test(String(a?.name || ''))) ||
      assets.find((a) => /\.exe$/i.test(String(a?.name || ''))) ||
      assets[0];
    return {
      ok: true,
      repo,
      currentVersion,
      latestVersion,
      hasUpdate: isNewerVersion(latestVersion, currentVersion),
      releaseName: String(rel.name || tag || `v${latestVersion}`),
      releaseNotes: String(rel.body || '').slice(0, 2000),
      publishedAt: String(rel.published_at || ''),
      releaseUrl: String(rel.html_url || `https://github.com/${repo}/releases`),
      downloadUrl: String(preferred?.browser_download_url || ''),
      assetName: String(preferred?.name || ''),
      assetSizeBytes: Number(preferred?.size) || 0,
      checkedAt,
    };
  } catch (err) {
    return {
      ok: false,
      repo,
      currentVersion,
      latestVersion: currentVersion,
      hasUpdate: false,
      checkedAt,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function openExternalSafe(url: string): Promise<void> {
  if (!url) return;
  if (window.overlayAPI?.openExternal) {
    await window.overlayAPI.openExternal(url);
  } else {
    window.open(url, '_blank', 'noopener,noreferrer');
  }
}

export function formatAssetSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.round(bytes / 1024)} KB`;
}
