import { AssistantPanelSkeleton } from '@/components/layout/PageSkeleton';
import { LazyErrorFallback } from '@/lib/lazy-error-boundary';
import {
  createLazyComponent,
  preloadLazyComponent,
  type ComponentLoader,
} from '@/lib/lazy-component';
import type { AssistantWorkspaceProps } from './AssistantWorkspace';

/** Stable loader shared by the quick dock, assistant page and intent prefetch. */
export const assistantWorkspaceLoader: ComponentLoader<AssistantWorkspaceProps> = () =>
  import('./AssistantWorkspace').then((module) => ({ default: module.AssistantWorkspace }));

export function preloadAssistantWorkspace(): Promise<void> {
  return preloadLazyComponent(assistantWorkspaceLoader);
}

export const LazyAssistantWorkspace = createLazyComponent<AssistantWorkspaceProps>(
  assistantWorkspaceLoader,
  {
    displayName: 'LazyAssistantWorkspace',
    fallback: <AssistantPanelSkeleton />,
    errorFallback: (retry, props) => (
      <div className="flex h-full min-h-[280px] flex-col items-center justify-center bg-[#fafbff] p-4">
        <LazyErrorFallback
          compact
          title="Không thể tải trợ lý"
          description="Không gian trợ lý chưa tải được. Vui lòng thử lại."
          onRetry={retry}
        />
        {props.onClose ? (
          <button
            type="button"
            onClick={props.onClose}
            className="mt-2 rounded-control px-3 py-1.5 text-[12px] font-semibold text-text-secondary transition-colors hover:bg-surface-hover hover:text-navy-950"
          >
            Đóng trợ lý
          </button>
        ) : null}
      </div>
    ),
  },
);
