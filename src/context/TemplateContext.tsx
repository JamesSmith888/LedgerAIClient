import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { TransactionTemplate } from '../types/template';
import { templateRepository } from '../database/repositories';

interface TemplateContextType {
  templates: TransactionTemplate[];
  quickPanelTemplates: TransactionTemplate[];
  isLoading: boolean;
  refreshTemplates: () => Promise<void>;
  refreshQuickPanelTemplates: () => Promise<void>;
}

const TemplateContext = createContext<TemplateContextType | undefined>(undefined);

export const TemplateProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [templates, setTemplates] = useState<TransactionTemplate[]>([]);
  const [quickPanelTemplates, setQuickPanelTemplates] = useState<TransactionTemplate[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const refreshTemplates = useCallback(async () => {
    try {
      setIsLoading(true);
      const data = templateRepository.getAll();
      setTemplates(data);
    } catch (error) {
      console.error('加载模板失败:', error);
    } finally {
      setIsLoading(false);
    }
  }, []);

  const refreshQuickPanelTemplates = useCallback(async () => {
    try {
      const data = templateRepository.getQuickPanelTemplates();
      setQuickPanelTemplates(data);
    } catch (error) {
      console.error('加载快捷面板模板失败:', error);
    }
  }, []);

  useEffect(() => {
    refreshTemplates();
    refreshQuickPanelTemplates();
  }, [refreshTemplates, refreshQuickPanelTemplates]);

  return (
    <TemplateContext.Provider
      value={{
        templates,
        quickPanelTemplates,
        isLoading,
        refreshTemplates,
        refreshQuickPanelTemplates,
      }}
    >
      {children}
    </TemplateContext.Provider>
  );
};

export const useTemplate = () => {
  const context = useContext(TemplateContext);
  if (!context) {
    throw new Error('useTemplate must be used within TemplateProvider');
  }
  return context;
};
