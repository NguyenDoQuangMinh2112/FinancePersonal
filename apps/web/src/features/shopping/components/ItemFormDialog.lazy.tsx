import { tr } from '@/lib/i18n';
import { DialogSkeleton } from '@/components/layout/PageSkeleton';
import { LazyDialogError } from '@/lib/lazy-error-boundary';
import {
  createLazyComponent,
  preloadLazyComponent,
  type ComponentLoader,
} from '@/lib/lazy-component';
import type { ItemFormDialogProps } from './ItemFormDialog';

/** Stable loader shared by shopping prefetch and render. */
export const itemFormDialogLoader: ComponentLoader<ItemFormDialogProps> = () =>
  import('./ItemFormDialog').then((module) => ({ default: module.ItemFormDialog }));

export function preloadItemFormDialog(): Promise<void> {
  return preloadLazyComponent(itemFormDialogLoader);
}

export const LazyItemFormDialog = createLazyComponent<ItemFormDialogProps>(itemFormDialogLoader, {
  displayName: 'LazyItemFormDialog',
  fallback: <DialogSkeleton label={tr('Đang tải biểu mẫu món đồ')} />,
  errorFallback: (retry, props) => (
    <LazyDialogError
      title={tr('Không thể tải biểu mẫu món đồ')}
      description={tr('Biểu mẫu món đồ chưa tải được. Vui lòng kiểm tra kết nối và thử lại.')}
      onRetry={retry}
      onClose={props.onClose}
    />
  ),
});
