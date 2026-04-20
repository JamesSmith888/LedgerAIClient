import React, { createContext, useContext, useState, useEffect, useCallback, ReactNode } from 'react';
import { Category } from '../types/transaction';
import { categoryRepository } from '../database/repositories';
import { appEventEmitter, AppEvents } from '../utils/eventEmitter';

interface CategoryContextType {
    categories: Category[];
    expenseCategories: Category[];
    incomeCategories: Category[];
    isLoading: boolean;
    error: string | null;
    refreshCategories: () => Promise<void>;
}

const CategoryContext = createContext<CategoryContextType | undefined>(undefined);

export const CategoryProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
    const [categories, setCategories] = useState<Category[]>([]);
    const [isLoading, setIsLoading] = useState<boolean>(true);
    const [error, setError] = useState<string | null>(null);

    const loadCategories = useCallback(async () => {
        try {
            setIsLoading(true);
            setError(null);
            const data = categoryRepository.getAll();
            setCategories(data);
        } catch (err: any) {
            console.error('加载分类数据时出错:', err);
            setError('加载分类数据时出错');
        } finally {
            setIsLoading(false);
        }
    }, []);

    useEffect(() => {
        loadCategories();
    }, [loadCategories]);

    // 监听分类变更事件
    useEffect(() => {
        const unsubscribe = appEventEmitter.on(AppEvents.CATEGORY_CHANGED, () => {
            loadCategories();
        });
        return () => { unsubscribe(); };
    }, [loadCategories]);

    const expenseCategories = categories.filter(c => c.type === 'EXPENSE');
    const incomeCategories = categories.filter(c => c.type === 'INCOME');

    const value: CategoryContextType = {
        categories,
        expenseCategories,
        incomeCategories,
        isLoading,
        error,
        refreshCategories: loadCategories,
    };

    return (
        <CategoryContext.Provider value={value}>
            {children}
        </CategoryContext.Provider>
    );
};

export const useCategories = (): CategoryContextType => {
    const context = useContext(CategoryContext);
    if (!context) {
        throw new Error('useCategories must be used within a CategoryProvider');
    }
    return context;
};