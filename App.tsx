/**
 * LedgerAI Client App — 离线版
 * 所有数据存储在本地 SQLite，无需后端服务
 *
 * @format
 */
// Polyfills for LangChain compatibility
import 'react-native-get-random-values';
import 'react-native-url-polyfill/auto';
import React, { useEffect, useState } from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider } from './src/context/AuthContext';
import { AgentProvider } from './src/context/AgentContext';
import { AgentFloatingButton } from './src/components/agent/AgentFloatingButton';
import { BottomTabNavigator } from './src/navigation/BottomTabNavigator';
import {
  AddTransactionScreen,
  LedgerManagementScreen,
  LedgerDetailScreen,
  CreateLedgerScreen,
  PaymentMethodManagementScreen,
  CategoryManagementScreen,
  TemplateManagementScreen,
  SettingsScreen,
  DataExportScreen,
  APIKeySettingsScreen,
  UserPreferenceMemoryScreen,
  AgentConfigScreen,
  BudgetSettingScreen,
} from './src/screens';
import { EditProfileScreen } from './src/screens/EditProfileScreen';
import { ActivityIndicator, StatusBar, View } from 'react-native';
import { Colors } from './src/constants/theme';
import { createStackNavigator } from '@react-navigation/stack';
import { CategoryProvider } from './src/context/CategoryContext';
import { LedgerProvider } from './src/context/LedgerContext';
import { PaymentMethodProvider } from './src/context/PaymentMethodContext';
import { TemplateProvider } from './src/context/TemplateContext';
import { UpdateProvider } from './src/context/UpdateContext';
import Toast from 'react-native-toast-message';
import { initDatabase } from './src/database';

// 主应用 Stack
const MainStack = createStackNavigator();

const MainNavigator = () => {
  return (
    <MainStack.Navigator screenOptions={{
      headerShown: false,
      cardStyleInterpolator: ({ current }) => ({
        cardStyle: { opacity: current.progress },
      }),
    }}>
      <MainStack.Screen name="MainTabs" component={BottomTabNavigator} />

      {/* 记账 */}
      <MainStack.Screen name="AddTransaction" component={AddTransactionScreen} options={{ presentation: 'modal' }} />

      {/* 账本管理 */}
      <MainStack.Screen name="LedgerManagement" component={LedgerManagementScreen} />
      <MainStack.Screen name="LedgerDetail" component={LedgerDetailScreen} />
      <MainStack.Screen name="BudgetSetting" component={BudgetSettingScreen} />
      <MainStack.Screen name="CreateLedger" component={CreateLedgerScreen} />

      {/* 支付方式 / 分类 / 模板 */}
      <MainStack.Screen name="PaymentMethodManagement" component={PaymentMethodManagementScreen} />
      <MainStack.Screen name="CategoryManagement" component={CategoryManagementScreen} />
      <MainStack.Screen name="TemplateManagement" component={TemplateManagementScreen} />

      {/* 用户 */}
      <MainStack.Screen name="EditProfile" component={EditProfileScreen} />

      {/* 设置 */}
      <MainStack.Screen name="Settings" component={SettingsScreen} />
      <MainStack.Screen name="DataExport" component={DataExportScreen} />
      <MainStack.Screen name="APIKeySettings" component={APIKeySettingsScreen} />
      <MainStack.Screen name="UserPreferenceMemory" component={UserPreferenceMemoryScreen} />
      <MainStack.Screen name="AgentConfig" component={AgentConfigScreen} />
    </MainStack.Navigator>
  );
};

function App() {
  const [dbReady, setDbReady] = useState(false);

  useEffect(() => {
    initDatabase()
      .then(() => setDbReady(true))
      .catch((err) => {
        console.error('[App] Database init failed:', err);
        setDbReady(true); // 降级：仍然渲染 UI
      });
  }, []);

  if (!dbReady) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#F2F2F7' }}>
        <ActivityIndicator size="large" color={Colors.primary} />
      </View>
    );
  }

  return (
    <SafeAreaProvider>
      <KeyboardProvider>
        <AuthProvider>
          <LedgerProvider>
            <CategoryProvider>
              <PaymentMethodProvider>
                <TemplateProvider>
                  <AgentProvider>
                    <UpdateProvider>
                      <NavigationContainer>
                        <StatusBar barStyle="dark-content" backgroundColor="#F2F2F7" />
                        <MainNavigator />
                        <AgentFloatingButton />
                      </NavigationContainer>
                    </UpdateProvider>
                  </AgentProvider>
                </TemplateProvider>
              </PaymentMethodProvider>
            </CategoryProvider>
          </LedgerProvider>
        </AuthProvider>
        <Toast />
      </KeyboardProvider>
    </SafeAreaProvider>
  );
}

export default App;
