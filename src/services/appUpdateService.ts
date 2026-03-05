/**
 * 应用内自动更新服务
 *
 * 通过 Gitee Releases API 检查新版本，使用原生 DownloadManager 下载 APK 并安装。
 *
 * 功能：
 * - 版本检查（Gitee Releases API）
 * - 语义化版本比较
 * - 跳过版本 / 稍后提醒策略
 * - APK 下载与安装（通过原生模块）
 */
import { NativeModules, NativeEventEmitter, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

// ---------- 类型定义 ----------

/** Release 附件（APK 文件等） */
export interface ReleaseAsset {
  name: string;
  browser_download_url: string;
}

/** 从远端 Release API 解析出的版本更新信息 */
export interface AppUpdateInfo {
  /** Release 标签，如 "v1.1" */
  tagName: string;
  /** Release 标题 */
  name: string;
  /** 更新日志（Markdown 格式） */
  body: string;
  /** Release 附件列表 */
  assets: ReleaseAsset[];
}

/** 更新状态 */
export type UpdateState =
  | { type: 'idle' }
  | { type: 'checking' }
  | { type: 'upToDate' }
  | { type: 'available'; info: AppUpdateInfo }
  | { type: 'downloading'; info: AppUpdateInfo; progress: number }
  | { type: 'readyToInstall'; info: AppUpdateInfo; downloadId: number }
  | { type: 'error'; message: string };

// ---------- 常量 ----------

/** Gitee 仓库配置 */
const REPO_OWNER = 'orgYangxin';
const REPO_NAME = 'LedgerAIClient';

/** Gitee Releases API 地址 */
const RELEASES_URL = `https://gitee.com/api/v5/repos/${REPO_OWNER}/${REPO_NAME}/releases?page=1&per_page=100&direction=desc`;

/** 请求超时（毫秒） */
const REQUEST_TIMEOUT = 15_000;

/** "稍后提醒"延迟（3 天） */
const SNOOZE_DURATION_MS = 3 * 24 * 60 * 60 * 1000;

/** AsyncStorage 键名 */
const STORAGE_KEYS = {
  SKIPPED_VERSION: '@update_skipped_version',
  SNOOZE_UNTIL: '@update_snooze_until',
  LAST_INSTALLED_VERSION: '@update_last_installed_version',
} as const;

// ---------- 原生模块 ----------

const { AppUpdateModule } = NativeModules;
const updateEmitter = Platform.OS === 'android'
  ? new NativeEventEmitter(AppUpdateModule)
  : null;

// ---------- Gitee API 响应类型 ----------

interface GiteeRelease {
  tag_name: string;
  name: string | null;
  body: string | null;
  prerelease: boolean;
  assets: Array<{
    name: string;
    browser_download_url: string;
  }>;
}

// ---------- 工具函数 ----------

/**
 * 语义化版本比较。
 * 支持格式：`1.0`、`1.0.1`、`1.0.0.1` 等任意长度的 dot-separated 数字。
 *
 * @returns 正数表示 v1 > v2；0 表示相等；负数表示 v1 < v2
 */
export function compareVersions(v1: string, v2: string): number {
  const parts1 = v1.split('.').map(s => parseInt(s, 10) || 0);
  const parts2 = v2.split('.').map(s => parseInt(s, 10) || 0);
  const maxLen = Math.max(parts1.length, parts2.length);

  for (let i = 0; i < maxLen; i++) {
    const p1 = parts1[i] ?? 0;
    const p2 = parts2[i] ?? 0;
    if (p1 !== p2) return p1 - p2;
  }
  return 0;
}

/**
 * 去掉版本号前缀 "v" / "V"。
 */
function stripVersionPrefix(version: string): string {
  return version.replace(/^[vV]/, '').trim();
}

/**
 * 从 assets 中找到第一个 .apk 文件的下载链接。
 */
export function findApkDownloadUrl(info: AppUpdateInfo): string | null {
  const apkAsset = info.assets.find(a =>
    a.name.toLowerCase().endsWith('.apk'),
  );
  return apkAsset?.browser_download_url ?? null;
}

/**
 * 提取纯版本号（去掉 "v" 前缀）。
 */
export function getVersionName(info: AppUpdateInfo): string {
  return stripVersionPrefix(info.tagName);
}

// ---------- 版本信息 ----------

/**
 * 获取当前安装的版本号。
 */
export async function getInstalledVersion(): Promise<{
  versionName: string;
  versionCode: number;
}> {
  if (Platform.OS !== 'android' || !AppUpdateModule) {
    return { versionName: '1.0', versionCode: 1 };
  }
  return await AppUpdateModule.getInstalledVersion();
}

// ---------- 版本检查 ----------

/**
 * 请求 Gitee Release API，获取最新可用版本。
 *
 * @returns AppUpdateInfo 如果有更新可用；null 如果已是最新。
 * @throws Error 网络或解析错误。
 */
export async function checkForUpdate(): Promise<AppUpdateInfo | null> {
  if (Platform.OS !== 'android') {
    return null; // iOS 使用 App Store 更新机制
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT);

  try {
    const response = await fetch(RELEASES_URL, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'User-Agent': 'LedgerAIClient-Android',
      },
      signal: controller.signal as any,
    });

    if (!response.ok) {
      const errorBody = await response.text().catch(() => '');
      throw new Error(`服务器返回 ${response.status}: ${errorBody}`);
    }

    const releases: GiteeRelease[] = (await response.json()) as GiteeRelease[];

    if (!releases || releases.length === 0) {
      throw new Error('未找到任何 Release');
    }

    // 过滤掉 prerelease，按版本号找最高的
    const best = releases
      .filter(r => !r.prerelease)
      .reduce<GiteeRelease | null>((best, release) => {
        if (!best) return release;
        const bestVer = stripVersionPrefix(best.tag_name);
        const curVer = stripVersionPrefix(release.tag_name);
        return compareVersions(curVer, bestVer) > 0 ? release : best;
      }, null) ?? releases[0];

    const remoteVersion = stripVersionPrefix(best.tag_name);

    // 检查上次通过应用内更新安装的版本
    const lastInstalled = await AsyncStorage.getItem(STORAGE_KEYS.LAST_INSTALLED_VERSION);
    if (lastInstalled) {
      const lastInstalledClean = stripVersionPrefix(lastInstalled);
      if (compareVersions(remoteVersion, lastInstalledClean) <= 0) {
        console.log(
          `[AppUpdate] 远端版本 '${remoteVersion}' <= 上次安装版本 '${lastInstalledClean}'，视为已是最新`,
        );
        return null;
      }
    }

    // 与当前安装版本比较
    const { versionName: installedVersion } = await getInstalledVersion();
    const currentVersion = stripVersionPrefix(installedVersion);

    if (compareVersions(remoteVersion, currentVersion) > 0) {
      console.log(
        `[AppUpdate] 发现新版本: '${remoteVersion}' > '${currentVersion}'`,
      );
      return {
        tagName: best.tag_name,
        name: best.name ?? best.tag_name,
        body: best.body ?? '',
        assets: best.assets.map(a => ({
          name: a.name,
          browser_download_url: a.browser_download_url,
        })),
      };
    }

    console.log(
      `[AppUpdate] 已是最新版本: '${remoteVersion}' <= '${currentVersion}'`,
    );
    return null;
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * 判断给定版本号是否严格新于当前安装版本。
 */
export async function isNewerThanCurrent(versionName: string): Promise<boolean> {
  const remote = stripVersionPrefix(versionName);
  const { versionName: installed } = await getInstalledVersion();
  const current = stripVersionPrefix(installed);
  return compareVersions(remote, current) > 0;
}

// ---------- 下载 ----------

export interface DownloadCallbacks {
  onProgress: (progress: number) => void;
  onComplete: (downloadId: number) => void;
  onFailed: (error: string) => void;
}

/**
 * 启动 APK 下载并监听进度。
 *
 * @returns 清理函数，调用以取消事件监听
 */
export function startApkDownload(
  info: AppUpdateInfo,
  callbacks: DownloadCallbacks,
): () => void {
  const url = findApkDownloadUrl(info);
  if (!url) {
    callbacks.onFailed('未找到可下载的 APK 文件');
    return () => {};
  }

  const fileName = `LedgerAI-${getVersionName(info)}.apk`;

  // 注册事件监听
  const progressSub = updateEmitter?.addListener(
    'onDownloadProgress',
    (event: { progress: number; downloadId: number }) => {
      callbacks.onProgress(event.progress);
    },
  );

  const completeSub = updateEmitter?.addListener(
    'onDownloadComplete',
    (event: { downloadId: number }) => {
      callbacks.onComplete(event.downloadId);
    },
  );

  const failedSub = updateEmitter?.addListener(
    'onDownloadFailed',
    (event: { error: string }) => {
      callbacks.onFailed(event.error);
    },
  );

  // 启动原生下载
  AppUpdateModule.startDownload(url, fileName).catch((error: Error) => {
    callbacks.onFailed(error.message || '下载失败');
  });

  // 返回清理函数
  return () => {
    progressSub?.remove();
    completeSub?.remove();
    failedSub?.remove();
  };
}

// ---------- 安装 ----------

/**
 * 触发 APK 安装。
 * 如果没有安装未知来源权限，会先引导用户前往设置页面。
 */
export async function installApk(
  downloadId: number,
  versionName?: string,
): Promise<void> {
  if (!AppUpdateModule) {
    throw new Error('原生更新模块不可用');
  }

  const canInstall = await AppUpdateModule.canInstallPackages();
  if (!canInstall) {
    await AppUpdateModule.requestInstallPermission();
    return;
  }

  // 记录即将安装的版本
  if (versionName) {
    await AsyncStorage.setItem(
      STORAGE_KEYS.LAST_INSTALLED_VERSION,
      versionName,
    );
  }

  await AppUpdateModule.installApk(downloadId);
}

/**
 * 取消当前下载任务。
 */
export async function cancelDownload(): Promise<void> {
  if (AppUpdateModule) {
    await AppUpdateModule.cancelDownload();
  }
}

// ---------- 偏好管理 ----------

/**
 * 获取用户跳过的版本号。
 */
export async function getSkippedVersion(): Promise<string> {
  return (await AsyncStorage.getItem(STORAGE_KEYS.SKIPPED_VERSION)) ?? '';
}

/**
 * 设置跳过指定版本。
 */
export async function setSkippedVersion(version: string): Promise<void> {
  await AsyncStorage.setItem(STORAGE_KEYS.SKIPPED_VERSION, version);
}

/**
 * 获取"稍后提醒"截止时间戳。
 */
export async function getSnoozeUntil(): Promise<number> {
  const val = await AsyncStorage.getItem(STORAGE_KEYS.SNOOZE_UNTIL);
  return val ? parseInt(val, 10) : 0;
}

/**
 * 设置"稍后提醒"：当前时间 + 3 天。
 */
export async function setSnoozeUntil(): Promise<void> {
  const until = Date.now() + SNOOZE_DURATION_MS;
  await AsyncStorage.setItem(STORAGE_KEYS.SNOOZE_UNTIL, until.toString());
}

/**
 * 清除跳过和稍后提醒记录。
 */
export async function clearUpdatePreferences(): Promise<void> {
  await AsyncStorage.multiRemove([
    STORAGE_KEYS.SKIPPED_VERSION,
    STORAGE_KEYS.SNOOZE_UNTIL,
  ]);
}

/**
 * 清除上次安装记录。
 */
export async function clearLastInstalledVersion(): Promise<void> {
  await AsyncStorage.removeItem(STORAGE_KEYS.LAST_INSTALLED_VERSION);
}
