import React, {
    createContext,
    useContext,
    useState,
    useEffect,
    useCallback,
    ReactNode,
} from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { toast } from '../utils/toast';
import type { Ledger, CreateLedgerRequest, UpdateLedgerRequest } from '../types/ledger';
import { ledgerRepository } from '../database/repositories';

/**
 * LedgerContext 的类型定义
 */
interface LedgerContextType {
    // 状态
    ledgers: Ledger[];
    currentLedger: Ledger | null;
    defaultLedgerId: number | null;
    isLoading: boolean;

    // 方法
    setCurrentLedger: (ledger: Ledger) => void;
    setDefaultLedger: (ledger: Ledger | null) => Promise<void>;
    refreshLedgers: () => Promise<void>;
    createLedger: (data: any) => Promise<Ledger | null>;
    updateLedger: (id: number, data: any) => Promise<void>;
    deleteLedger: (id: number) => Promise<void>;
}

const LedgerContext = createContext<LedgerContextType | undefined>(undefined);

interface LedgerProviderProps {
    children: ReactNode;
}

export const LedgerProvider: React.FC<LedgerProviderProps> = ({ children }) => {
    const [ledgers, setLedgers] = useState<Ledger[]>([]);
    const [currentLedger, setCurrentLedgerState] = useState<Ledger | null>(null);
    const [defaultLedgerId, setDefaultLedgerId] = useState<number | null>(null);
    const [isLoading, setIsLoading] = useState<boolean>(true);

    // ========== 辅助：同步当前账本到 AsyncStorage ==========
    const syncLedgerToStorage = async (ledger: Ledger | null) => {
        try {
            if (ledger) {
                await AsyncStorage.setItem('currentLedger', JSON.stringify(ledger));
            } else {
                await AsyncStorage.removeItem('currentLedger');
            }
        } catch (error) {
            console.error('[LedgerContext] 同步 currentLedger 失败:', error);
        }
    };

    const setCurrentLedgerWithSync = async (ledger: Ledger | null) => {
        setCurrentLedgerState(ledger);
        await syncLedgerToStorage(ledger);
    };

    // ========== 初始化加载 ==========
    useEffect(() => {
        loadInitialData();
    }, []);

    const loadInitialData = async () => {
        try {
            setIsLoading(true);
            const ledgersData = ledgerRepository.getAll();
            const storedDefaultId = await AsyncStorage.getItem('defaultLedgerId');
            const defaultId = storedDefaultId ? Number(storedDefaultId) : null;

            setLedgers(ledgersData);
            setDefaultLedgerId(defaultId);

            // 选择默认账本
            if (defaultId) {
                const defaultLedger = ledgersData.find(l => l.id === defaultId);
                if (defaultLedger) {
                    await setCurrentLedgerWithSync(defaultLedger);
                    return;
                }
            }
            // 没有默认 → 选第一个
            if (ledgersData.length > 0) {
                await setCurrentLedgerWithSync(ledgersData[0]);
            }
        } catch (error) {
            console.error('加载初始数据失败:', error);
            toast.error('加载账本数据失败');
        } finally {
            setIsLoading(false);
        }
    };

    // ========== 刷新 ==========
    const loadLedgers = () => {
        try {
            setIsLoading(true);
            const data = ledgerRepository.getAll();
            setLedgers(data);

            if (currentLedger) {
                const updated = data.find(l => l.id === currentLedger.id);
                if (updated) {
                    setCurrentLedgerWithSync(updated);
                } else if (data.length > 0) {
                    const defaultLedger = defaultLedgerId ? data.find(l => l.id === defaultLedgerId) : null;
                    setCurrentLedgerWithSync(defaultLedger || data[0]);
                } else {
                    setCurrentLedgerWithSync(null);
                }
            } else if (data.length > 0) {
                const defaultLedger = defaultLedgerId ? data.find(l => l.id === defaultLedgerId) : null;
                setCurrentLedgerWithSync(defaultLedger || data[0]);
            }
        } catch (error) {
            console.error('加载账本列表失败:', error);
            toast.error('加载账本列表失败');
        } finally {
            setIsLoading(false);
        }
    };

    const refreshLedgers = useCallback(async () => {
        loadLedgers();
    }, []);

    const setCurrentLedger = useCallback(async (ledger: Ledger) => {
        await setCurrentLedgerWithSync(ledger);
    }, []);

    const setDefaultLedger = useCallback(async (ledger: Ledger | null) => {
        const ledgerId = ledger?.id ?? null;
        if (ledgerId) {
            await AsyncStorage.setItem('defaultLedgerId', String(ledgerId));
        } else {
            await AsyncStorage.removeItem('defaultLedgerId');
        }
        setDefaultLedgerId(ledgerId);

        if (ledger) {
            await setCurrentLedgerWithSync(ledger);
        }
        toast.success(ledger ? `已设置「${ledger.name}」为默认账本` : '已清除默认账本');
    }, []);

    const createLedger = useCallback(async (data: CreateLedgerRequest): Promise<Ledger | null> => {
        try {
            const newLedger = ledgerRepository.create(data);
            loadLedgers();
            return newLedger;
        } catch (error) {
            console.error('创建账本失败:', error);
            toast.error('创建账本失败');
            return null;
        }
    }, []);

    const updateLedger = useCallback(async (id: number, data: UpdateLedgerRequest) => {
        try {
            ledgerRepository.update(id, data);
            loadLedgers();
        } catch (error) {
            console.error('更新账本失败:', error);
            toast.error('更新账本失败');
        }
    }, []);

    const deleteLedger = useCallback(async (id: number) => {
        try {
            ledgerRepository.delete(id);
            if (currentLedger?.id === id) {
                const remaining = ledgers.filter(l => l.id !== id);
                await setCurrentLedgerWithSync(remaining.length > 0 ? remaining[0] : null);
            }
            loadLedgers();
        } catch (error) {
            console.error('删除账本失败:', error);
            toast.error('删除账本失败');
        }
    }, [currentLedger, ledgers]);

    const value: LedgerContextType = {
        ledgers,
        currentLedger,
        defaultLedgerId,
        isLoading,
        setCurrentLedger,
        setDefaultLedger,
        refreshLedgers,
        createLedger,
        updateLedger,
        deleteLedger,
    };

    return (
        <LedgerContext.Provider value={value}>
            {children}
        </LedgerContext.Provider>
    );
};

export const useLedger = (): LedgerContextType => {
    const context = useContext(LedgerContext);
    if (context === undefined) {
        throw new Error('useLedger must be used within a LedgerProvider');
    }
    return context;
};