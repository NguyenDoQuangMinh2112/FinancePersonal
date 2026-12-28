import { tr } from '@/lib/i18n';
import type { AgentEventDraftDto, ConfirmEventDraftResponse } from '@finmate/contracts';
import { Button } from '@/components/ui/button';
import { EventDraftComposer } from './EventDraftComposer';
import { EventDraftReviewCard } from './EventDraftReviewCard';

interface EventDraftPanelProps {
  draft: AgentEventDraftDto | null;
  onDraftChange: (draft: AgentEventDraftDto | null) => void;
  onConfirmed?: (result: ConfirmEventDraftResponse) => void;
}

/** Composer until a draft exists, then its review card (shared by /calendar and /assistant). */
export function EventDraftPanel({ draft, onDraftChange, onConfirmed }: EventDraftPanelProps) {
  if (!draft) return <EventDraftComposer onCreated={onDraftChange} />;
  return (
    <div className="space-y-3">
      <EventDraftReviewCard
        key={draft.id}
        draft={draft}
        onDraftChange={onDraftChange}
        onConfirmed={onConfirmed}
        onDiscarded={() => onDraftChange(null)}
      />
      {draft.status === 'PENDING' ? null : (
        <Button type="button" variant="secondary" onClick={() => onDraftChange(null)}>
          {tr('Soạn bản nháp mới')}
        </Button>
      )}
    </div>
  );
}
