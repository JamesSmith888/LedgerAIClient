/**
 * 应用更新 Context
 *
 * 在组件树顶层提供更新状态和操作，使得：
 * - App.tsx 可以渲染 UpdateDialog
 * - SettingsScreen 可以访问 pendingUpdate 和 manualCheck
 */
import React, { createContext, useContext, useEffect } from 'react';
import { useAppUpdate, UseAppUpdateReturn } from '../hooks/useAppUpdate';

const UpdateContext = createContext<UseAppUpdateReturn | null>(null);

export const UpdateProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const update = useAppUpdate();

  // 应用启动时自动静默检查
  useEffect(() => {
    update.autoCheck();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <UpdateContext.Provider value={update}>{children}</UpdateContext.Provider>
  );
};

export function useUpdateContext(): UseAppUpdateReturn {
  const context = useContext(UpdateContext);
  if (!context) {
    throw new Error('useUpdateContext must be used within UpdateProvider');
  }
  return context;
}
