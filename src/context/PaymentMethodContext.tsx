import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { PaymentMethod } from '../types/paymentMethod';
import { paymentMethodRepository } from '../database/repositories';

interface PaymentMethodContextType {
  paymentMethods: PaymentMethod[];
  defaultPaymentMethod: PaymentMethod | null;
  isLoading: boolean;
  refreshPaymentMethods: () => Promise<void>;
  setDefaultPaymentMethod: (id: number) => Promise<void>;
}

const PaymentMethodContext = createContext<PaymentMethodContextType | undefined>(undefined);

export const PaymentMethodProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethod[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const refreshPaymentMethods = useCallback(async () => {
    try {
      setIsLoading(true);
      const methods = paymentMethodRepository.getAll();
      setPaymentMethods(methods);
    } catch (error) {
      console.error('加载支付方式失败:', error);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshPaymentMethods();
  }, [refreshPaymentMethods]);

  const defaultPaymentMethod = paymentMethods.find(method => method.isDefault) || null;

  const setDefaultPaymentMethod = async (id: number) => {
    try {
      paymentMethodRepository.setDefault(id);
      await refreshPaymentMethods();
    } catch (error) {
      console.error('设置默认支付方式失败:', error);
      throw error;
    }
  };

  return (
    <PaymentMethodContext.Provider
      value={{
        paymentMethods,
        defaultPaymentMethod,
        isLoading,
        refreshPaymentMethods,
        setDefaultPaymentMethod,
      }}
    >
      {children}
    </PaymentMethodContext.Provider>
  );
};

export const usePaymentMethod = () => {
  const context = useContext(PaymentMethodContext);
  if (!context) {
    throw new Error('usePaymentMethod must be used within PaymentMethodProvider');
  }
  return context;
};
