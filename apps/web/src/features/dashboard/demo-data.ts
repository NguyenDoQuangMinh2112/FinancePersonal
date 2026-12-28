import { tr } from '@/lib/i18n';
import type { DashboardData, MonthlyFinancePoint } from './types';

/**
 * PREVIEW DATA ONLY: mirrors the D16 Dashboard reference mockup.
 *
 * This dataset is deliberately isolated in one file behind `DashboardData`.
 * Every card reads from the `DashboardData` view model so it can be swapped to
 * real API responses (`GET /dashboard`, reports, goals, events, shopping) from
 * Increment 6 onward without rewriting presentational components.
 */

const MONTHLY_FINANCE: MonthlyFinancePoint[] = [
  { month: '2027-01', label: 'T1', income: 32_500_000, expense: 24_300_000, savings: 8_200_000 },
  { month: '2027-02', label: 'T2', income: 31_600_000, expense: 25_000_000, savings: 6_600_000 },
  { month: '2027-03', label: 'T3', income: 33_000_000, expense: 26_500_000, savings: 6_500_000 },
  { month: '2027-04', label: 'T4', income: 29_000_000, expense: 34_000_000, savings: -5_000_000 },
  { month: '2027-05', label: 'T5', income: 31_000_000, expense: 24_800_000, savings: 6_200_000 },
  { month: '2027-06', label: 'T6', income: 33_200_000, expense: 24_500_000, savings: 8_700_000 },
  { month: '2027-07', label: 'T7', income: 32_400_000, expense: 26_000_000, savings: 6_400_000 },
  { month: '2027-08', label: 'T8', income: 33_500_000, expense: 25_400_000, savings: 8_100_000 },
  { month: '2027-09', label: 'T9', income: 32_000_000, expense: 27_000_000, savings: 5_000_000 },
  { month: '2027-10', label: 'T10', income: 31_500_000, expense: 26_200_000, savings: 5_300_000 },
  { month: '2027-11', label: 'T11', income: 33_000_000, expense: 26_800_000, savings: 6_200_000 },
  { month: '2027-12', label: 'T12', income: 32_500_000, expense: 26_200_000, savings: 6_300_000 },
];

export const dashboardDemoData: DashboardData = {
  profile: { displayName: 'Minh' },
  asOfDate: '2026-12-15',
  kpis: {
    income: { amount: 32_500_000, deltaPct: 8 },
    expense: { amount: 26_200_000, deltaPct: 5 },
    savings: { amount: 6_300_000, deltaPct: 12 },
    budget: { remaining: 3_700_000, usedPct: 68 },
  },
  financeYear: {
    year: 2027,
    months: MONTHLY_FINANCE,
    highlightMonth: '2027-04',
  },
  upcomingEvents: [
    {
      id: 'tet-2027',
      title: tr('Tết Nguyên Đán'),
      dateLabel: tr('06/02/2027 · Sum họp gia đình'),
      daysUntil: 53,
      icon: 'tree',
    },
    {
      id: 'da-lat',
      title: tr('Du lịch Đà Lạt'),
      dateLabel: '20/03 – 22/03/2027',
      daysUntil: 95,
      icon: 'plane',
    },
    {
      id: 'sinh-nhat-minh',
      title: tr('Sinh nhật Minh'),
      dateLabel: '08/08/2027',
      daysUntil: 236,
      icon: 'gift',
    },
    {
      id: 'giang-sinh',
      title: tr('Giáng sinh'),
      dateLabel: '25/12/2027',
      daysUntil: 358,
      icon: 'heart',
    },
  ],
  annualGoal: {
    year: 2027,
    saved: 30_000_000,
    target: 120_000_000,
    progressPct: 25,
    monthsLeft: 10,
    averageMonthly: 3_000_000,
    statusTitle: tr('Bạn đang đi đúng hướng!'),
    statusNote: tr('Tiết kiệm trung bình 3.0tr/tháng'),
  },
  categories: {
    total: 26_200_000,
    periodLabel: tr('Tháng này'),
    items: [
      { id: 'food', label: tr('Ăn uống'), amount: 8_384_000, sharePct: 32, color: 'food' },
      { id: 'fun', label: tr('Đi chơi'), amount: 7_336_000, sharePct: 28, color: 'fun' },
      { id: 'shopping', label: tr('Mua sắm'), amount: 5_240_000, sharePct: 20, color: 'shopping' },
      {
        id: 'transport',
        label: tr('Di chuyển'),
        amount: 3_144_000,
        sharePct: 12,
        color: 'transport',
      },
      { id: 'other', label: tr('Khác'), amount: 2_096_000, sharePct: 8, color: 'other' },
    ],
  },
  shoppingPlan: [
    {
      id: 'iphone-16',
      name: 'iPhone 16',
      price: 25_000_000,
      plannedMonth: tr('Tháng 5'),
      status: 'waiting',
      icon: 'phone',
    },
    {
      id: 'may-giat',
      name: tr('Máy giặt'),
      price: 8_000_000,
      plannedMonth: tr('Tháng 7'),
      status: 'planned',
      icon: 'washer',
    },
    {
      id: 'qua-sinh-nhat',
      name: tr('Quà sinh nhật'),
      price: 2_000_000,
      plannedMonth: tr('Tháng 8'),
      status: 'notStarted',
      icon: 'gift',
    },
  ],
  alert: {
    title: tr('Tháng này chi tiêu cao hơn dự kiến 8%'),
    body: tr(
      'Chủ yếu do chi phí đi chơi và mua sắm tăng. Hãy cân nhắc cắt giảm các khoản không cần thiết nhé!',
    ),
    linkPath: '/budgets',
  },
  notifications: [
    {
      id: 'n1',
      title: tr('Ngân sách Ăn uống đã dùng 82%'),
      body: tr('Còn 1.120.000đ cho đến hết tháng 12.'),
      timeLabel: tr('2 giờ trước'),
      tone: 'warning',
      linkPath: '/budgets',
    },
    {
      id: 'n2',
      title: tr('Sự kiện “Du lịch Đà Lạt” sắp tới'),
      body: tr('Còn 95 ngày, xem lại kế hoạch chi phí cho chuyến đi nhé.'),
      timeLabel: tr('Hôm qua'),
      tone: 'info',
      linkPath: '/calendar',
    },
    {
      id: 'n3',
      title: tr('Mục tiêu năm đã đạt 25%'),
      body: tr('Tiết kiệm thêm 3.0tr mỗi tháng để đúng hẹn.'),
      timeLabel: tr('3 ngày trước'),
      tone: 'success',
      linkPath: '/goals',
    },
  ],
  recentActivity: [
    {
      id: 'demo-3',
      actor: { userId: 'demo', displayName: 'Minh' },
      action: 'ai_proposal.approve',
      entityType: 'ai_action_proposal',
      entityId: 'demo-proposal',
      summary: tr('Milo: Ăn trưa 45.000đ'),
      metadata: null,
      createdAt: '2026-12-15T05:10:00.000Z',
    },
    {
      id: 'demo-2',
      actor: { userId: 'demo', displayName: 'Minh' },
      action: 'goal.contributed',
      entityType: 'savings_contribution',
      entityId: 'demo-contribution',
      summary: tr('Contributed 3000000.00 to Quỹ khẩn cấp'),
      metadata: { goalId: 'sg-emergency', transferId: 'demo-transfer' },
      createdAt: '2026-12-14T02:00:00.000Z',
    },
    {
      id: 'demo-1',
      actor: { userId: 'demo', displayName: 'Minh' },
      action: 'budget.created',
      entityType: 'budget',
      entityId: 'demo-budget',
      summary: 'Created budget for 2026-12',
      metadata: null,
      createdAt: '2026-12-01T01:00:00.000Z',
    },
  ],
};
