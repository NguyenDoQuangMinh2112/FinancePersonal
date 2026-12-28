import { tr } from '@/lib/i18n';
import { AssistantPanelSkeleton } from '@/components/layout/PageSkeleton';
import { LazyErrorFallback } from '@/lib/lazy-error-boundary';
import {
  createLazyComponent,
  preloadLazyComponent,
  type ComponentLoader,
} from '@/lib/lazy-component';
import type { MiloChatWorkspaceProps } from './MiloChatWorkspace';

export const miloChatWorkspaceLoader: ComponentLoader<MiloChatWorkspaceProps> = () =>
  import('./MiloChatWorkspace').then((module) => ({ default: module.MiloChatWorkspace }));

export function preloadMiloChatWorkspace(): Promise<void> {
  return preloadLazyComponent(miloChatWorkspaceLoader);
}

export const LazyMiloChatWorkspace = createLazyComponent<MiloChatWorkspaceProps>(
  miloChatWorkspaceLoader,
  {
    displayName: 'LazyMiloChatWorkspace',
    fallback: <AssistantPanelSkeleton />,
    errorFallback: (retry) => (
      <div className="flex h-full min-h-[280px] flex-col items-center justify-center rounded-card border border-border bg-card p-4">
        <LazyErrorFallback
          compact
          title={tr('Không thể tải Milo')}
          description={tr('Không gian trò chuyện với Milo chưa tải được. Vui lòng thử lại.')}
          onRetry={retry}
        />
      </div>
    ),
  },
);
