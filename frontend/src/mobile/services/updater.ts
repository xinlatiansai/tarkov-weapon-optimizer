import { Capacitor, registerPlugin } from '@capacitor/core';
import type { PluginListenerHandle } from '@capacitor/core';
import { App } from '@capacitor/app';
import { Directory, Filesystem } from '@capacitor/filesystem';
import type { ProgressStatus } from '@capacitor/filesystem';
import type { ReleaseInfo } from '../types';

declare const __APP_VERSION__: string;
declare const __GITHUB_REPO__: string;

const MIRROR_STORAGE_KEY = 'tarkov_mobile_gh_mirror';
const REPO_OVERRIDE_STORAGE_KEY = 'tarkov_mobile_gh_repo';
const DEFAULT_CHECK_TIMEOUT_MS = 4000;

interface ApkInstallerPlugin {
  installApk(opts: { filePath: string }): Promise<{ status: 'launched' | 'permission_required' }>;
  canInstallPackages(): Promise<{ granted: boolean }>;
}

const ApkInstaller = registerPlugin<ApkInstallerPlugin>('ApkInstaller');

interface GitHubAsset {
  name?: string;
  browser_download_url?: string;
  size?: number;
}

interface GitHubReleaseResponse {
  tag_name?: string;
  body?: string;
  html_url?: string;
  assets?: GitHubAsset[];
}

export interface UpdateCheckResult {
  hasUpdate: boolean;
  release?: ReleaseInfo;
  currentVersion: string;
  skipped?: boolean;
  error?: string;
}

export interface InstallResult {
  status: 'launched' | 'permission_required' | 'browser_opened';
  filePath?: string;
}

/** Reads the compiled fallback app version synchronously. */
export function getBuildAppVersion(): string {
  try {
    if (typeof __APP_VERSION__ === 'string' && __APP_VERSION__.trim()) {
      return __APP_VERSION__.trim();
    }
  } catch {
    // Fallback below
  }
  return '3.8.0';
}

/** Reads the live native Android versionName when on Capacitor, falling back to build version. */
export async function getCurrentAppVersion(): Promise<string> {
  const fallback = getBuildAppVersion();
  if (!Capacitor.isNativePlatform()) {
    return fallback;
  }
  try {
    const info = await App.getInfo();
    if (info.version && info.version.trim()) {
      return info.version.trim();
    }
  } catch {
    // Ignore native lookup failure and use compiled version
  }
  return fallback;
}

export function getMirrorPrefix(): string {
  try {
    return (localStorage.getItem(MIRROR_STORAGE_KEY) ?? '').trim();
  } catch {
    return '';
  }
}

export function saveMirrorPrefix(prefix: string): string {
  const trimmed = prefix.trim();
  try {
    if (!trimmed) {
      localStorage.removeItem(MIRROR_STORAGE_KEY);
    } else {
      localStorage.setItem(MIRROR_STORAGE_KEY, trimmed);
    }
  } catch {
    // Ignore storage errors
  }
  return trimmed;
}

/**
 * Prepends a normalized GitHub mirror prefix (e.g. `https://gh-proxy.com/`)
 * only when `mirrorPrefix` is non-empty.
 */
export function applyMirrorUrl(url: string, mirrorPrefix: string): string {
  const rawPrefix = mirrorPrefix.trim();
  if (!rawPrefix) return url;
  const withScheme = /^https?:\/\//i.test(rawPrefix) ? rawPrefix : `https://${rawPrefix}`;
  const normalizedPrefix = withScheme.endsWith('/') ? withScheme : `${withScheme}/`;
  if (url.startsWith(normalizedPrefix)) return url;
  return `${normalizedPrefix}${url}`;
}

export function getConfiguredRepo(): string {
  try {
    const override = localStorage.getItem(REPO_OVERRIDE_STORAGE_KEY)?.trim();
    if (override) return override;
  } catch {
    // Ignore storage errors
  }
  try {
    if (typeof __GITHUB_REPO__ === 'string' && __GITHUB_REPO__.trim()) {
      return __GITHUB_REPO__.trim();
    }
  } catch {
    // Ignore undefined define
  }
  const envRepo = (import.meta.env?.VITE_GITHUB_REPO as string | undefined)?.trim();
  return envRepo || 'xinlatiansai/tarkov-weapon-optimizer';
}

interface ParsedVersion {
  major: number;
  minor: number;
  patch: number;
  run: number;
}

function stripLeadingV(raw: string): string {
  return raw.trim().replace(/^v/i, '');
}

function parseVersion(raw: string): ParsedVersion {
  const clean = stripLeadingV(raw);
  const [corePart = '0.0.0', suffixPart = ''] = clean.split('-', 2);
  const coreNums = corePart.split('.').map((part) => {
    const n = Number.parseInt(part, 10);
    return Number.isFinite(n) ? n : 0;
  });
  const runMatch = /^r(\d+)/i.exec(suffixPart);
  const run = runMatch ? Number.parseInt(runMatch[1], 10) : 0;
  return {
    major: coreNums[0] ?? 0,
    minor: coreNums[1] ?? 0,
    patch: coreNums[2] ?? 0,
    run: Number.isFinite(run) ? run : 0,
  };
}

/**
 * Compares two version strings supporting `v` prefix, semver (`3.8.1`),
 * and CI run suffixes (`3.8.0-r2` > `3.8.0-r1` > `3.8.0`).
 * Returns > 0 if `a > b`, < 0 if `a < b`, 0 if equal.
 */
export function compareVersions(a: string, b: string): number {
  const va = parseVersion(a);
  const vb = parseVersion(b);
  if (va.major !== vb.major) return va.major - vb.major;
  if (va.minor !== vb.minor) return va.minor - vb.minor;
  if (va.patch !== vb.patch) return va.patch - vb.patch;
  return va.run - vb.run;
}

async function fetchReleaseWithDeadline(url: string, deadline: number): Promise<GitHubReleaseResponse> {
  const remaining = deadline - Date.now();
  if (remaining <= 50) {
    throw new Error('检查更新超时');
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), remaining);
  try {
    const response = await fetch(url, {
      method: 'GET',
      signal: controller.signal,
      headers: {
        Accept: 'application/vnd.github+json',
      },
      cache: 'no-store',
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    return (await response.json()) as GitHubReleaseResponse;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Queries GitHub Releases `/latest` within a strict 4-second total timeout budget.
 */
export async function checkLatestRelease(
  options: { mirrorPrefix?: string; timeoutMs?: number } = {},
): Promise<UpdateCheckResult> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_CHECK_TIMEOUT_MS;
  const deadline = Date.now() + timeoutMs;
  const currentVersion = await getCurrentAppVersion();
  const repo = getConfiguredRepo();

  if (!repo) {
    return {
      hasUpdate: false,
      currentVersion,
      skipped: true,
    };
  }

  const apiUrl = `https://api.github.com/repos/${repo}/releases/latest`;
  const mirrorPrefix = (options.mirrorPrefix ?? getMirrorPrefix()).trim();

  let data: GitHubReleaseResponse;
  try {
    data = await fetchReleaseWithDeadline(apiUrl, deadline);
  } catch (directErr) {
    if (mirrorPrefix && deadline - Date.now() > 350) {
      try {
        data = await fetchReleaseWithDeadline(applyMirrorUrl(apiUrl, mirrorPrefix), deadline);
      } catch (mirrorErr) {
        const message = mirrorErr instanceof Error ? mirrorErr.message : '网络请求失败';
        return {
          hasUpdate: false,
          currentVersion,
          error: message === 'The operation was aborted.' || message.includes('abort') ? '检查更新超时 (4s)' : message,
        };
      }
    } else {
      const message = directErr instanceof Error ? directErr.message : '网络请求失败';
      return {
        hasUpdate: false,
        currentVersion,
        error: message === 'The operation was aborted.' || message.includes('abort') ? '检查更新超时 (4s)' : message,
      };
    }
  }

  const tagName = (data.tag_name ?? '').trim();
  if (!tagName) {
    return { hasUpdate: false, currentVersion, skipped: true };
  }

  const apkAsset = (data.assets ?? []).find(
    (asset) =>
      typeof asset.name === 'string' &&
      asset.name.toLowerCase().endsWith('.apk') &&
      typeof asset.browser_download_url === 'string' &&
      asset.browser_download_url.length > 0,
  );

  if (!apkAsset || !apkAsset.browser_download_url || !apkAsset.name) {
    return { hasUpdate: false, currentVersion, skipped: true };
  }

  const version = stripLeadingV(tagName);
  const release: ReleaseInfo = {
    tagName,
    version,
    notes: typeof data.body === 'string' ? data.body : '',
    apkUrl: apkAsset.browser_download_url,
    apkName: apkAsset.name,
    apkSize: typeof apkAsset.size === 'number' ? apkAsset.size : 0,
    htmlUrl: typeof data.html_url === 'string' ? data.html_url : '',
  };

  return {
    hasUpdate: compareVersions(version, currentVersion) > 0,
    release,
    currentVersion,
  };
}

/**
 * Downloads the APK into Capacitor Cache (with live progress events) and triggers
 * the Android system installer via the native `ApkInstaller` plugin.
 * On web browsers, opens the download URL in a new tab.
 */
export async function downloadAndInstallApk(
  release: ReleaseInfo,
  mirrorPrefix: string,
  onProgress: (pct: number) => void,
): Promise<InstallResult> {
  const downloadUrl = applyMirrorUrl(release.apkUrl, mirrorPrefix);

  if (!Capacitor.isNativePlatform()) {
    window.open(downloadUrl, '_blank', 'noopener,noreferrer');
    return { status: 'browser_opened' };
  }

  const safeName = (release.apkName || 'update.apk').replace(/[^a-zA-Z0-9._-]/g, '_');
  let progressHandle: PluginListenerHandle | null = null;

  try {
    onProgress(0);
    progressHandle = await Filesystem.addListener('progress', (ev: ProgressStatus) => {
      if (ev.contentLength > 0) {
        const pct = Math.min(100, Math.max(0, Math.round((ev.bytes / ev.contentLength) * 100)));
        onProgress(pct);
      } else if (release.apkSize > 0 && ev.bytes > 0) {
        const pct = Math.min(99, Math.max(0, Math.round((ev.bytes / release.apkSize) * 100)));
        onProgress(pct);
      }
    });

    const result = await Filesystem.downloadFile({
      url: downloadUrl,
      path: safeName,
      directory: Directory.Cache,
      progress: true,
    });

    onProgress(100);
    if (!result.path) {
      throw new Error('APK 下载完成但未返回本地路径');
    }

    const installRes = await ApkInstaller.installApk({ filePath: result.path });
    return {
      status: installRes.status,
      filePath: result.path,
    };
  } finally {
    if (progressHandle) {
      try {
        await progressHandle.remove();
      } catch {
        // Ignore listener removal errors
      }
    }
  }
}

/**
 * Retries launching the native APK installer after the user returns from
 * Android's "Install unknown apps" permission settings.
 */
export async function retryInstallApk(
  filePath: string,
): Promise<{ status: 'launched' | 'permission_required' }> {
  return ApkInstaller.installApk({ filePath });
}

export async function canInstallApkPackages(): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return true;
  try {
    const res = await ApkInstaller.canInstallPackages();
    return res.granted;
  } catch {
    return false;
  }
}
