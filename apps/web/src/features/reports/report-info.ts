import { tr } from '@/lib/i18n';
/**
 * (i) explanations shared by /financial and /reports, verified against the API:
 * LedgerMetricsService.summary counts only INCOME/EXPENSE/REFUND transactions (transfers and
 * savings deposits are transfers, never transactions), budgets.service.ts `budgetStatus`
 * thresholds, ReportingMetricsService.plannedSavingsByMonth and reports.service.ts
 * `buildCategories`.
 */
export const KPI_INFO = {
  income: tr(
    'Tổng các khoản thu bạn đã ghi trong kỳ. Chuyển khoản giữa các tài khoản và tiền rút từ quỹ tiết kiệm không tính là thu.',
  ),
  netExpenses: tr(
    'Tổng các khoản chi trừ đi tiền được hoàn lại. Tiền nạp vào quỹ tiết kiệm là chuyển khoản nên không tính là chi.',
  ),
  netCashFlow: tr(
    'Thu nhập − Chi tiêu ròng. Số dương là phần bạn thực sự để dành được; số âm nghĩa là bạn đã chi nhiều hơn thu.',
  ),
  budgetUtilization: tr(
    'Chi tiêu ròng ở các danh mục có hạn mức ÷ tổng hạn mức của tháng. Dưới 80%: Ổn; từ 80% đến 100%: Gần giới hạn; trên 100%: Vượt.',
  ),
  plannedSavings: tr(
    'Số tiền cần để dành trong kỳ cho các mục tiêu năm theo số tiền đang thực hiện (phân bổ mỗi tháng, mặc định = số tiền mục tiêu ÷ số tháng). Chênh lệch = thực tế − kế hoạch.',
  ),
} as const;

export const CATEGORY_TABLE_INFO = tr(
  'Chi tiêu ròng của mỗi danh mục = khoản chi − tiền được hoàn lại. Tỷ trọng cho biết danh mục chiếm bao nhiêu phần trong tổng chi tiêu ròng, không tính danh mục “Hoàn tiền ròng” (được hoàn nhiều hơn đã chi).',
);

/** For the 12-month `NetCashFlowBars` chart. */
export const NET_CASH_FLOW_BARS_INFO = tr(
  'Mỗi cột là dòng tiền ròng (thu nhập − chi tiêu ròng) của một tháng: cột hướng lên là tháng dư tiền, cột hướng xuống là tháng chi nhiều hơn thu. Bấm vào một cột để xem tháng đó.',
);
