import { tr } from '@/lib/i18n';
import { DialogSkeleton } from '@/components/layout/PageSkeleton';
import { LazyDialogError } from '@/lib/lazy-error-boundary';
import {
  createLazyComponent,
  preloadLazyComponent,
  type ComponentLoader,
} from '@/lib/lazy-component';
import type { MarkPurchasedDialogProps } from './MarkPurchasedDialog';

/** Stable loader shared by intent prefetch and render. */
export const markPurchasedDialogLoader: ComponentLoader<MarkPurchasedDialogProps> = () =>
  import('./MarkPurchasedDialog').then((module) => ({ default: module.MarkPurchasedDialog }));

export function preloadMarkPurchasedDialog(): Promise<void> {
  return preloadLazyComponent(markPurchasedDialogLoader);
}

export const LazyMarkPurchasedDialog = createLazyComponent<MarkPurchasedDialogProps>(
  markPurchasedDialogLoader,
  {
    displayName: 'LazyMarkPurchasedDialog',
    fallback: <DialogSkeleton label={tr('Đang tải biểu mẫu mua hàng')} />,
    errorFallback: (retry, props) => (
      <LazyDialogError
        title={tr('Không thể tải biểu mẫu mua hàng')}
        description={tr(
          'Biểu mẫu đánh dấu đã mua chưa tải được. Vui lòng kiểm tra kết nối và thử lại.',
        )}
        onRetry={retry}
        onClose={props.onClose}
      />
    ),
  },
);
