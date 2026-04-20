/**
 * 账本详情页面
 * 展示账本信息、成员列表（共享账本）、统计数据等
 */
import React, { useCallback, useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  RefreshControl,
} from 'react-native';
import { toast, showConfirm } from '../utils/toast';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { Card, Icon } from '../components/common';
import {
  BorderRadius,
  Colors,
  FontSizes,
  FontWeights,
  Shadows,
  Spacing,
} from '../constants/theme';
import { useLedger } from '../context/LedgerContext';
import type { Ledger } from '../types/ledger';
import { LedgerType } from '../types/ledger';
import { ledgerRepository, budgetRepository } from '../database/repositories';
import { BudgetOverview } from '../types/budget';
import { BudgetProgressCard } from '../components/budget/BudgetProgressCard';

export const LedgerDetailScreen: React.FC = () => {
  const navigation = useNavigation();
  const route = useRoute();
  const params = route.params as { ledgerId: number } | undefined;
  const { refreshLedgers, deleteLedger } = useLedger();

  const [ledger, setLedger] = useState<Ledger | null>(null);
  const [budgetOverview, setBudgetOverview] = useState<BudgetOverview | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const ledgerId = params?.ledgerId;

  // 加载账本详情
  const loadLedgerDetail = () => {
    if (!ledgerId) return;

    try {
      setIsLoading(true);
      const data = ledgerRepository.getById(ledgerId);
      if (!data) {
        toast.error('账本不存在');
        navigation.goBack();
        return;
      }
      setLedger(data);

      const budgetData = budgetRepository.getBudgetOverview(ledgerId);
      setBudgetOverview(budgetData);
    } catch (error) {
      console.error('加载账本详情失败:', error);
      toast.error('加载账本详情失败');
      navigation.goBack();
    } finally {
      setIsLoading(false);
    }
  };

  // 页面聚焦时加载
  useFocusEffect(
    useCallback(() => {
      loadLedgerDetail();
    }, [ledgerId])
  );

  // 下拉刷新
  const onRefresh = () => {
    setIsRefreshing(true);
    loadLedgerDetail();
    setIsRefreshing(false);
  };

  // 处理删除账本
  const handleDelete = () => {
    if (!ledger) return;

    showConfirm(
      '确认删除',
      `确定要删除账本「${ledger.name}」吗？删除后将无法恢复。`,
      async () => {
        await deleteLedger(ledger.id);
        navigation.goBack();
      }
    );
  };



  if (!ledger) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.loadingContainer}>
          <Text style={styles.loadingText}>加载中...</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <View style={styles.container}>
        {/* 头部 */}
        <View style={styles.header}>
          <TouchableOpacity
            style={styles.backButton}
            onPress={() => navigation.goBack()}
          >
            <Text style={styles.backButtonText}>←</Text>
          </TouchableOpacity>
          <Text style={styles.headerTitle}>账本详情</Text>
          <TouchableOpacity style={styles.editButton} onPress={() => {}}>
            <Text style={styles.editButtonText}>编辑</Text>
          </TouchableOpacity>
        </View>

        <ScrollView
          style={styles.scrollView}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={isRefreshing}
              onRefresh={onRefresh}
              tintColor={Colors.primary}
            />
          }
        >
          {/* 预算卡片或设置按钮 */}
          {budgetOverview ? (
            <BudgetProgressCard 
              budget={budgetOverview} 
              onPress={() => {
                if (ledgerId) {
                  (navigation as any).navigate('BudgetSetting', { ledgerId });
                }
              }} 
            />
          ) : (
            <TouchableOpacity
              style={styles.budgetPlaceholder}
              onPress={() => {
                if (ledgerId) {
                  (navigation as any).navigate('BudgetSetting', { ledgerId });
                }
              }}
            >
              <Icon name="pie-chart-outline" size={24} color={Colors.primary} />
              <Text style={styles.budgetPlaceholderText}>还未设置预算</Text>
              <Text style={styles.budgetPlaceholderSubText}>点击设置月度预算</Text>
            </TouchableOpacity>
          )}

          {/* 基本信息卡片 */}
          <Card style={styles.infoCard}>
            <View style={styles.ledgerHeader}>
              <View
                style={[
                  styles.ledgerIconContainer,
                  {
                    backgroundColor:
                      ledger.type === LedgerType.PERSONAL ? '#667eea20' : '#f6ad5520',
                  },
                ]}
              >
                <Icon
                  name={ledger.type === LedgerType.PERSONAL ? 'book' : 'people'}
                  size={30}
                  color={ledger.type === LedgerType.PERSONAL ? Colors.primary : Colors.accent.orange}
                />
              </View>
              <View style={styles.ledgerHeaderText}>
                <Text style={styles.ledgerName}>{ledger.name}</Text>
                <Text style={styles.ledgerType}>{ledger.typeName}</Text>
              </View>
            </View>

            {ledger.description && (
              <View style={styles.descriptionContainer}>
                <Text style={styles.descriptionLabel}>账本描述</Text>
                <Text style={styles.descriptionText}>{ledger.description}</Text>
              </View>
            )}

            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>创建时间</Text>
              <Text style={styles.infoValue}>
                {new Date(ledger.createTime).toLocaleDateString()}
              </Text>
            </View>
          </Card>

          {/* 设置区域 */}
          <Card style={styles.settingsCard}>
            <Text style={styles.sectionTitle}>设置</Text>
          </Card>

          {/* 危险操作 */}
          <Card style={styles.dangerCard}>
            <TouchableOpacity style={styles.dangerButton} onPress={handleDelete}>
              <Text style={styles.dangerButtonText}>删除账本</Text>
            </TouchableOpacity>
          </Card>
        </ScrollView>
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  container: {
    flex: 1,
  },
  loadingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingText: {
    fontSize: FontSizes.md,
    color: Colors.textSecondary,
  },

  // 头部
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    backgroundColor: Colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: Colors.divider,
  },
  backButton: {
    padding: Spacing.xs,
  },
  backButtonText: {
    fontSize: FontSizes.xxl,
    color: Colors.text,
  },
  headerTitle: {
    fontSize: FontSizes.xl,
    fontWeight: FontWeights.bold,
    color: Colors.text,
  },
  editButton: {
    padding: Spacing.xs,
  },
  editButtonText: {
    fontSize: FontSizes.md,
    color: Colors.primary,
    fontWeight: FontWeights.semibold,
  },

  // 滚动区域
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    padding: Spacing.lg,
  },

  // 基本信息卡片
  infoCard: {
    padding: Spacing.lg,
    marginBottom: Spacing.md,
  },
  ledgerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: Spacing.md,
  },
  ledgerIconContainer: {
    width: 64,
    height: 64,
    borderRadius: BorderRadius.lg,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: Spacing.md,
  },
  ledgerIcon: {
    fontSize: 32,
  },
  ledgerHeaderText: {
    flex: 1,
  },
  ledgerName: {
    fontSize: FontSizes.xl,
    fontWeight: FontWeights.bold,
    color: Colors.text,
    marginBottom: Spacing.xs / 2,
  },
  ledgerType: {
    fontSize: FontSizes.md,
    color: Colors.textSecondary,
  },
  descriptionContainer: {
    marginBottom: Spacing.md,
    paddingTop: Spacing.md,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
  },
  descriptionLabel: {
    fontSize: FontSizes.sm,
    color: Colors.textSecondary,
    marginBottom: Spacing.xs,
  },
  descriptionText: {
    fontSize: FontSizes.md,
    color: Colors.text,
    lineHeight: 22,
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingTop: Spacing.sm,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
  },
  infoLabel: {
    fontSize: FontSizes.md,
    color: Colors.textSecondary,
  },
  infoValue: {
    fontSize: FontSizes.md,
    color: Colors.text,
    fontWeight: FontWeights.semibold,
  },

  // 成员卡片
  membersCard: {
    padding: Spacing.lg,
    marginBottom: Spacing.md,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.md,
  },
  sectionTitle: {
    fontSize: FontSizes.lg,
    fontWeight: FontWeights.bold,
    color: Colors.text,
  },
  inviteButton: {
    fontSize: FontSizes.md,
    color: Colors.primary,
    fontWeight: FontWeights.semibold,
  },
  membersList: {
    gap: Spacing.sm,
  },
  memberItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: Spacing.md,
    backgroundColor: Colors.background,
    borderRadius: BorderRadius.md,
  },
  memberAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: Spacing.md,
  },
  memberAvatarText: {
    fontSize: FontSizes.lg,
    color: Colors.surface,
    fontWeight: FontWeights.bold,
  },
  memberInfo: {
    flex: 1,
  },
  memberNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    marginBottom: Spacing.xs / 2,
  },
  memberName: {
    fontSize: FontSizes.md,
    fontWeight: FontWeights.semibold,
    color: Colors.text,
  },
  currentUserBadge: {
    backgroundColor: Colors.primary,
    paddingHorizontal: Spacing.xs,
    paddingVertical: 2,
    borderRadius: BorderRadius.sm,
  },
  currentUserText: {
    fontSize: FontSizes.xs,
    color: Colors.surface,
    fontWeight: FontWeights.bold,
  },
  memberJoinDate: {
    fontSize: FontSizes.sm,
    color: Colors.textSecondary,
  },
  roleBadge: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.xs / 2,
    borderRadius: BorderRadius.sm,
  },
  roleBadgeText: {
    fontSize: FontSizes.sm,
    fontWeight: FontWeights.semibold,
  },
  emptyText: {
    textAlign: 'center',
    fontSize: FontSizes.md,
    color: Colors.textSecondary,
    paddingVertical: Spacing.lg,
  },

  // 设置卡片
  settingsCard: {
    padding: Spacing.lg,
    marginBottom: Spacing.md,
  },
  settingItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: Spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  settingLabel: {
    fontSize: FontSizes.md,
    color: Colors.textSecondary,
  },
  settingValue: {
    fontSize: FontSizes.md,
    color: Colors.text,
    fontWeight: FontWeights.semibold,
  },

  // 危险操作
  dangerCard: {
    padding: Spacing.lg,
  },
  dangerButton: {
    paddingVertical: Spacing.md,
    alignItems: 'center',
  },
  dangerButtonText: {
    fontSize: FontSizes.md,
    color: Colors.expense,
    fontWeight: FontWeights.semibold,
  },

  // 预算占位符
  budgetPlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: Spacing.lg,
    backgroundColor: Colors.surface,
    borderRadius: BorderRadius.md,
    marginBottom: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.border,
    borderStyle: 'dashed',
  },
  budgetPlaceholderText: {
    fontSize: FontSizes.md,
    fontWeight: FontWeights.medium,
    color: Colors.text,
    marginTop: Spacing.sm,
  },
  budgetPlaceholderSubText: {
    fontSize: FontSizes.xs,
    color: Colors.textSecondary,
    marginTop: Spacing.xs,
  },
});
