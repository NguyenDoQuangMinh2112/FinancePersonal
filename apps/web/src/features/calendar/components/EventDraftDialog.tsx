import { useState } from 'react';
import type { AgentEventDraftDto } from '@finmate/contracts';
import { EventDraftPanel } from '@/features/assistant/components/EventDraftPanel';
import { Modal } from '@/features/goals/components/Modal';

interface EventDraftDialogProps {
  onClose: () => void;
  onConfirmed: () => void;
}

/**
 * “Tạo bằng trợ lý” on /calendar (D20). Closing keeps a PENDING draft on the
 * server (it stays in the assistant's draft history); only confirm creates an event.
 */
export function EventDraftDialog({ onClose, onConfirmed }: EventDraftDialogProps) {
  const [draft, setDraft] = useState<AgentEventDraftDto | null>(null);

  return (
    <Modal
      title="Tạo sự kiện bằng trợ lý"
      description="Sự kiện chỉ được tạo khi bạn bấm xác nhận bản nháp."
      onClose={onClose}
      size="lg"
    >
      <EventDraftPanel draft={draft} onDraftChange={setDraft} onConfirmed={onConfirmed} />
    </Modal>
  );
}
