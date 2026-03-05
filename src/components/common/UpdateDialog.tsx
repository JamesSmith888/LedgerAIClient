/**
 * 版本更新对话框
 *
 * 根据 UpdateState 自动切换显示 4 种状态：
 * - available: 展示更新日志 + "立即更新" 按钮
 * - downloading: 下载进度条
 * - readyToInstall: "立即安装" 按钮
 * - error: 错误提示 + 重试
 */
import React from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  Dimensions,
  ActivityIndicator,
} from 'react-native';
import { Colors, FontSizes, FontWeights, BorderRadius, Spacing } from '../../constants/theme';
import { AppUpdateInfo, getVersionName } from '../../services/appUpdateService';
import { UpdateState } from '../../services/appUpdateService';

interface UpdateDialogProps {
  state: UpdateState;
  onDownload: (info: AppUpdateInfo) => void;
  onInstall: (downloadId: number) => void;
  onRetry: () => void;
  onDismiss: () => void;
  onSnooze: () => void;
  onSkipVersion: (version: string) => void;
}

export const UpdateDialog: React.FC<UpdateDialogProps> = ({
  state,
  onDownload,
  onInstall,
  onRetry,
  onDismiss,
  onSnooze,
  onSkipVersion,
}) => {
  const shouldShow =
    state.type === 'available' ||
    state.type === 'downloading' ||
    state.type === 'readyToInstall' ||
    state.type === 'error';

  if (!shouldShow) return null;

  const isDownloading = state.type === 'downloading';

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      onRequestClose={isDownloading ? undefined : onDismiss}
    >
      <View style={styles.overlay}>
        <View style={styles.card}>
          {state.type === 'available' && (
            <AvailableContent
              info={state.info}
              onDownload={() => onDownload(state.info)}
              onSnooze={onSnooze}
              onSkipVersion={() => onSkipVersion(getVersionName(state.info))}
            />
          )}

          {state.type === 'downloading' && (
            <DownloadingContent
              info={state.info}
              progress={state.progress}
              onCancel={onDismiss}
            />
          )}

          {state.type === 'readyToInstall' && (
            <ReadyToInstallContent
              info={state.info}
              onInstall={() => onInstall(state.downloadId)}
              onDismiss={onDismiss}
            />
          )}

          {state.type === 'error' && (
            <ErrorContent
              message={state.message}
              onRetry={onRetry}
              onDismiss={onDismiss}
            />
          )}
        </View>
      </View>
    </Modal>
  );
};

// ==================== 新版本可用 ====================

const AvailableContent: React.FC<{
  info: AppUpdateInfo;
  onDownload: () => void;
  onSnooze: () => void;
  onSkipVersion: () => void;
}> = ({ info, onDownload, onSnooze, onSkipVersion }) => (
  <>
    <Text style={styles.title}>发现新版本</Text>
    <Text style={styles.versionTag}>v{getVersionName(info)}</Text>

    {info.body.trim().length > 0 && (
      <>
        <Text style={styles.sectionLabel}>更新内容</Text>
        <View style={styles.changelogBox}>
          <ScrollView
            style={styles.changelogScroll}
            nestedScrollEnabled
          >
            <Text style={styles.changelogText}>{info.body.trim()}</Text>
          </ScrollView>
        </View>
      </>
    )}

    <TouchableOpacity style={styles.primaryButton} onPress={onDownload}>
      <Text style={styles.primaryButtonText}>立即更新</Text>
    </TouchableOpacity>

    <View style={styles.secondaryRow}>
      <TouchableOpacity onPress={onSkipVersion}>
        <Text style={styles.secondaryText}>跳过此版本</Text>
      </TouchableOpacity>
      <TouchableOpacity onPress={onSnooze}>
        <Text style={styles.linkText}>稍后提醒</Text>
      </TouchableOpacity>
    </View>
  </>
);

// ==================== 下载中 ====================

const DownloadingContent: React.FC<{
  info: AppUpdateInfo;
  progress: number;
  onCancel: () => void;
}> = ({ info, progress, onCancel }) => (
  <>
    <Text style={styles.titleMedium}>
      正在下载 v{getVersionName(info)}
    </Text>

    <View style={styles.progressContainer}>
      {progress >= 0 && progress <= 100 ? (
        <>
          <View style={styles.progressBarBackground}>
            <View
              style={[styles.progressBarFill, { width: `${progress}%` }]}
            />
          </View>
          <Text style={styles.progressText}>{progress}%</Text>
        </>
      ) : (
        <>
          <ActivityIndicator size="small" color={Colors.primary} />
          <Text style={styles.progressText}>正在下载…</Text>
        </>
      )}
    </View>

    <View style={styles.rightAlignRow}>
      <TouchableOpacity onPress={onCancel}>
        <Text style={styles.linkText}>取消下载</Text>
      </TouchableOpacity>
    </View>
  </>
);

// ==================== 下载完成 ====================

const ReadyToInstallContent: React.FC<{
  info: AppUpdateInfo;
  onInstall: () => void;
  onDismiss: () => void;
}> = ({ info, onInstall, onDismiss }) => (
  <>
    <Text style={styles.titleMedium}>下载完成</Text>
    <Text style={styles.bodyText}>
      v{getVersionName(info)} 已准备就绪，可以安装。
    </Text>

    <View style={styles.actionRow}>
      <TouchableOpacity onPress={onDismiss}>
        <Text style={styles.linkText}>稍后安装</Text>
      </TouchableOpacity>
      <TouchableOpacity style={styles.primaryButtonSmall} onPress={onInstall}>
        <Text style={styles.primaryButtonText}>立即安装</Text>
      </TouchableOpacity>
    </View>
  </>
);

// ==================== 错误 ====================

const ErrorContent: React.FC<{
  message: string;
  onRetry: () => void;
  onDismiss: () => void;
}> = ({ message, onRetry, onDismiss }) => (
  <>
    <Text style={styles.errorTitle}>检查更新失败</Text>
    <Text style={styles.errorMessage} numberOfLines={4}>
      {message}
    </Text>

    <View style={styles.actionRow}>
      <TouchableOpacity onPress={onDismiss}>
        <Text style={styles.secondaryText}>关闭</Text>
      </TouchableOpacity>
      <TouchableOpacity style={styles.tonalButton} onPress={onRetry}>
        <Text style={styles.tonalButtonText}>重试</Text>
      </TouchableOpacity>
    </View>
  </>
);

// ==================== 样式 ====================

const { width: SCREEN_WIDTH } = Dimensions.get('window');

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 32,
  },
  card: {
    width: SCREEN_WIDTH - 64,
    maxWidth: 400,
    backgroundColor: Colors.surface,
    borderRadius: 24,
    padding: 24,
    elevation: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 12,
  },

  // 标题
  title: {
    fontSize: FontSizes.xl || 20,
    fontWeight: FontWeights.bold || '700',
    color: Colors.text,
    marginBottom: 4,
  },
  titleMedium: {
    fontSize: FontSizes.lg || 18,
    fontWeight: FontWeights.bold || '700',
    color: Colors.text,
    marginBottom: 8,
  },
  versionTag: {
    fontSize: FontSizes.sm || 14,
    fontWeight: FontWeights.medium || '500',
    color: Colors.primary,
    marginBottom: 4,
  },

  // 更新日志
  sectionLabel: {
    fontSize: FontSizes.xs || 12,
    fontWeight: FontWeights.medium || '500',
    color: Colors.textSecondary,
    marginTop: 16,
    marginBottom: 8,
  },
  changelogBox: {
    backgroundColor: (Colors as any).backgroundSecondary || '#F5F5F5',
    borderRadius: BorderRadius.md || 12,
    maxHeight: 200,
    overflow: 'hidden',
  },
  changelogScroll: {
    padding: 12,
  },
  changelogText: {
    fontSize: FontSizes.sm || 14,
    color: Colors.textSecondary,
    lineHeight: 20,
  },

  // 按钮
  primaryButton: {
    backgroundColor: Colors.primary,
    borderRadius: BorderRadius.lg || 12,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 20,
  },
  primaryButtonSmall: {
    backgroundColor: Colors.primary,
    borderRadius: BorderRadius.md || 8,
    paddingVertical: 10,
    paddingHorizontal: 20,
    alignItems: 'center',
  },
  primaryButtonText: {
    color: '#FFFFFF',
    fontSize: FontSizes.md || 16,
    fontWeight: FontWeights.semibold || '600',
  },
  tonalButton: {
    backgroundColor: (Colors as any).primaryLight || Colors.primary + '20',
    borderRadius: BorderRadius.md || 8,
    paddingVertical: 10,
    paddingHorizontal: 20,
    alignItems: 'center',
  },
  tonalButtonText: {
    color: Colors.primary,
    fontSize: FontSizes.md || 16,
    fontWeight: FontWeights.semibold || '600',
  },

  // 次要操作行
  secondaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 8,
    paddingHorizontal: 4,
  },
  secondaryText: {
    fontSize: FontSizes.sm || 14,
    color: Colors.textSecondary,
  },
  linkText: {
    fontSize: FontSizes.sm || 14,
    color: Colors.primary,
    fontWeight: FontWeights.medium || '500',
  },

  // 操作行（右对齐）
  actionRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    marginTop: 20,
    gap: 12,
  },
  rightAlignRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    marginTop: 16,
  },

  // 进度条
  progressContainer: {
    marginTop: 20,
    gap: 8,
  },
  progressBarBackground: {
    height: 6,
    backgroundColor: Colors.border || '#E0E0E0',
    borderRadius: 3,
    overflow: 'hidden',
  },
  progressBarFill: {
    height: '100%',
    backgroundColor: Colors.primary,
    borderRadius: 3,
  },
  progressText: {
    fontSize: FontSizes.xs || 12,
    color: Colors.textSecondary,
    textAlign: 'right',
  },

  // 文本
  bodyText: {
    fontSize: FontSizes.md || 16,
    color: Colors.textSecondary,
    lineHeight: 22,
  },

  // 错误
  errorTitle: {
    fontSize: FontSizes.lg || 18,
    fontWeight: FontWeights.bold || '700',
    color: Colors.error || '#E53935',
    marginBottom: 12,
  },
  errorMessage: {
    fontSize: FontSizes.sm || 14,
    color: Colors.textSecondary,
    lineHeight: 20,
  },
});
