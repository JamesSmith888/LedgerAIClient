/**
 * AuthContext — 离线版
 *
 * 移除服务端认证，提供一个固定的本地用户。
 * 保留 useAuth() 接口以最小化上层代码改动。
 */
import React, { createContext, useContext, useEffect, useCallback } from 'react';
import { User } from '../types/user';
import AsyncStorage from '@react-native-async-storage/async-storage';

interface AuthContextType {
  user: User;
  isLoading: boolean;
  updateUser: (updatedUser: Partial<User>) => Promise<void>;
  /** 离线版始终为 true */
  isAuthenticated: true;
}

const LOCAL_USER_KEY = 'local_user_profile';

/** 默认本地用户 */
const DEFAULT_LOCAL_USER: User = {
  _id: 1,
  userId: 1,
  id: '1',
  username: 'local',
  nickname: '本地用户',
  name: '本地用户',
  email: '',
  role: 'USER',
};

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = React.useState<User>(DEFAULT_LOCAL_USER);
  const [isLoading, setIsLoading] = React.useState<boolean>(true);

  // 从本地加载用户信息（昵称、头像等自定义数据）
  useEffect(() => {
    (async () => {
      try {
        const stored = await AsyncStorage.getItem(LOCAL_USER_KEY);
        if (stored) {
          setUser({ ...DEFAULT_LOCAL_USER, ...JSON.parse(stored) });
        }
      } catch (error) {
        console.error('[AuthContext] Failed to load local user:', error);
      } finally {
        setIsLoading(false);
      }
    })();
  }, []);

  const updateUser = useCallback(async (updatedUser: Partial<User>) => {
    const newUser = { ...user, ...updatedUser };
    setUser(newUser);
    await AsyncStorage.setItem(LOCAL_USER_KEY, JSON.stringify(newUser));
  }, [user]);

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        updateUser,
        isAuthenticated: true,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = (): AuthContextType => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
