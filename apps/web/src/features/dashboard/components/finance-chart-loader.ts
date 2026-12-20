import { preloadLazyComponent, type ComponentLoader } from '@/lib/lazy-component';
import type { FinanceChartViewProps } from './FinanceChartView';

/** Stable loader so idle prefetch and render share one Recharts chunk request. */
export const financeChartLoader: ComponentLoader<FinanceChartViewProps> = () =>
  import('./FinanceChartView').then((module) => ({ default: module.FinanceChartView }));

export function preloadFinanceChart(): Promise<void> {
  return preloadLazyComponent(financeChartLoader);
}
