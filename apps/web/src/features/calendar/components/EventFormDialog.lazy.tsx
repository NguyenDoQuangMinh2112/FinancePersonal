import { DialogSkeleton } from '@/components/layout/PageSkeleton';
import { LazyDialogError } from '@/lib/lazy-error-boundary';
import {
  createLazyComponent,
  preloadLazyComponent,
  type ComponentLoader,
} from '@/lib/lazy-component';
import type { EventFormDialogProps } from './EventFormDialog';

/** Stable loader shared by calendar/detail prefetch and render. */
export const eventFormDialogLoader: ComponentLoader<EventFormDialogProps> = () =>
  import('./EventFormDialog').then((module) => ({ default: module.EventFormDialog }));

export function preloadEventFormDialog(): Promise<void> {
  return preloadLazyComponent(eventFormDialogLoader);
}

export const LazyEventFormDialog = createLazyComponent<EventFormDialogProps>(
  eventFormDialogLoader,
  {
    displayName: 'LazyEventFormDialog',
    fallback: <DialogSkeleton label="Đang tải biểu mẫu sự kiện" />,
    errorFallback: (retry, props) => (
      <LazyDialogError
        title="Không thể tải biểu mẫu sự kiện"
        description="Biểu mẫu sự kiện chưa tải được. Vui lòng kiểm tra kết nối và thử lại."
        onRetry={retry}
        onClose={props.onClose}
      />
    ),
  },
);
