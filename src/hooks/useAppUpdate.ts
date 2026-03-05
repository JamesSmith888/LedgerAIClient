/**
 * 应用内自动更新 Hook
 *
 * 管理更新状态机、自动检查策略、下载与安装流程。
 *
 * 使用方式：
 * ```tsx
 * const update = useAppUpdate();
 *
 * // 启动时自动检查（在 App 根组件调用一次）
 * useEffect(() => { update.autoCheck(); }, []);
 *
 * // 手动检查（设置页面按钮）
 * <Button onPress={update.manualCheck} />
 *
 * // 渲染对话框
 * <UpdateDialog {...update} />
 * ```
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import {
  AppUpdateInfo,
  UpdateState,
  checkForUpdate,
  isNewerThanCurrent,
  getVersionName,
  startApkDownload,
  installApk,
  cancelDownload,
  getSkippedVersion,
  setSkippedVersion,
  getSnoozeUntil,
  setSnoozeUntil,
  clearUpdatePreferences,
  getInstalledVersion,
} from '../services/appUpdateService';

export interface UseAppUpdateReturn {
  /** 当前更新状态 */
  state: UpdateState;
  /** 待处理的更新信息（即使对话框关闭也保留，用于设置页标记） */
  pendingUpdate: AppUpdateInfo | null;
  /** 手动检查更新 */
  manualCheck: () => void;
  /** 应用启动时的自动静默检查 */
  autoCheck: () => void;
  /** 开始下载 */
  startDownload: (info: AppUpdateInfo) => void;
  /** 安装已下载的 APK */
  install: (downloadId: number) => void;
  /** 关闭对话框 */
  dismiss: () => void;
  /** 稍后提醒（3 天） */
  snooze: () => void;
  /** 跳过此版本 */
  skipVersion: (version: string) => void;
  /** 重试检查 */
  retry: () => void;
  /** 当前安装版本号 */
  currentVersion: string;
}

export function useAppUpdate(): UseAppUpdateReturn {
  const [state, setState] = useState<UpdateState>({ type: 'idle' });
  const [pendingUpdate, setPendingUpdate] = useState<AppUpdateInfo | null>(null);
  const [currentVersion, setCurrentVersion] = useState('1.0');

  const autoCheckDone = useRef(false);
  const cleanupRef = useRef<(() => void) | null>(null);

  // 获取当前版本号
  useEffect(() => {
    if (Platform.OS === 'android') {
      getInstalledVersion().then(v => setCurrentVersion(v.versionName));
    }
  }, []);

  // 组件卸载时清理
  useEffect(() => {
    return () => {
      cleanupRef.current?.();
    };
  }, []);

  /** 手动检查更新 */
  const manualCheck = useCallback(async () => {
    if (state.type === 'checking') return;

    setState({ type: 'checking' });
    try {
      const info = await checkForUpdate();
      if (info) {
        setPendingUpdate(info);
        setState({ type: 'available', info });
      } else {
        setPendingUpdate(null);
        setState({ type: 'upToDate' });
      }
    } catch (e: any) {
      console.error('[AppUpdate] 检查更新失败', e);
      setPendingUpdate(null);
      setState({
        type: 'error',
        message: e?.message || '检查更新失败，请稍后重试',
      });
    }
  }, [state.type]);

  /** 自动静默检查（仅首次调用生效） */
  const autoCheck = useCallback(async () => {
    if (Platform.OS !== 'android') return;
    if (autoCheckDone.current) return;
    autoCheckDone.current = true;

    try {
      const now = Date.now();

      // 0) 版本升级后清除旧的跳过/延迟记录
      const skipped = await getSkippedVersion();
      if (skipped) {
        const isNewer = await isNewerThanCurrent(skipped);
        if (!isNewer) {
          await clearUpdatePreferences();
        }
      }

      // 1) 检查延迟提醒是否仍在生效
      const snoozeUntil = await getSnoozeUntil();
      if (snoozeUntil > 0 && now < snoozeUntil) {
        console.log('[AppUpdate] 延迟提醒中，跳过自动检查弹窗');
        return;
      }

      // 执行检查
      const info = await checkForUpdate();

      if (info) {
        // 安全过滤：如果 pending 版本不严格新于当前版本，忽略
        const actuallyNewer = await isNewerThanCurrent(info.tagName);
        if (!actuallyNewer) {
          console.log('[AppUpdate] 版本号不新于当前版本，忽略');
          return;
        }

        setPendingUpdate(info);

        // 2) 检查该版本是否被用户跳过
        const currentSkipped = await getSkippedVersion();
        if (currentSkipped === getVersionName(info)) {
          console.log(
            `[AppUpdate] 版本 ${getVersionName(info)} 已被用户跳过，不弹窗但保留标记`,
          );
          return;
        }

        // 有新版本且未被跳过 → 弹窗
        setState({ type: 'available', info });
      } else {
        setPendingUpdate(null);
      }
    } catch (e) {
      console.log('[AppUpdate] 自动检查更新失败（静默忽略）', e);
    }
  }, []);

  /** 开始下载 */
  const startDownloadAction = useCallback((info: AppUpdateInfo) => {
    // 清理之前的监听
    cleanupRef.current?.();

    setState({ type: 'downloading', info, progress: 0 });

    const cleanup = startApkDownload(info, {
      onProgress: (progress: number) => {
        setState({ type: 'downloading', info, progress });
      },
      onComplete: (downloadId: number) => {
        setState({ type: 'readyToInstall', info, downloadId });
      },
      onFailed: (error: string) => {
        setState({ type: 'error', message: error });
      },
    });

    cleanupRef.current = cleanup;
  }, []);

  /** 安装已下载的 APK */
  const installAction = useCallback(
    async (downloadId: number) => {
      try {
        const version = pendingUpdate ? getVersionName(pendingUpdate) : undefined;
        await installApk(downloadId, version);
      } catch (e: any) {
        console.error('[AppUpdate] 安装失败', e);
        setState({
          type: 'error',
          message: e?.message || '安装失败',
        });
      }
    },
    [pendingUpdate],
  );

  /** 关闭对话框（保留 pending 标记） */
  const dismiss = useCallback(() => {
    if (state.type === 'downloading') {
      cancelDownload().catch(() => {});
      cleanupRef.current?.();
      cleanupRef.current = null;
    }
    setState({ type: 'idle' });
  }, [state.type]);

  /** 稍后提醒（3 天） */
  const snooze = useCallback(() => {
    if (state.type === 'downloading') {
      cancelDownload().catch(() => {});
      cleanupRef.current?.();
      cleanupRef.current = null;
    }
    setSnoozeUntil().catch(console.error);
    setState({ type: 'idle' });
  }, [state.type]);

  /** 跳过此版本 */
  const skipVersionAction = useCallback(
    (version: string) => {
      if (state.type === 'downloading') {
        cancelDownload().catch(() => {});
        cleanupRef.current?.();
        cleanupRef.current = null;
      }
      setSkippedVersion(version).catch(console.error);
      setPendingUpdate(null);
      setState({ type: 'idle' });
    },
    [state.type],
  );

  /** 重试检查 */
  const retry = useCallback(() => {
    manualCheck();
  }, [manualCheck]);

  return {
    state,
    pendingUpdate,
    manualCheck,
    autoCheck,
    startDownload: startDownloadAction,
    install: installAction,
    dismiss,
    snooze,
    skipVersion: skipVersionAction,
    retry,
    currentVersion,
  };
}
