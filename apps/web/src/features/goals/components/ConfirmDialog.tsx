import { tr } from '@/lib/i18n';
import { Button } from '@/components/ui/button';
import { Modal } from './Modal';

interface ConfirmDialogProps {
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel?: string;
  pending?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/** Destructive confirmation (sign-out, unlink…): Esc/backdrop cancel, focus starts on cancel. */
export function ConfirmDialog({
  title,
  description,
  confirmLabel,
  cancelLabel = tr('Hủy'),
  pending = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  return (
    <Modal title={title} description={description} onClose={onCancel} role="alertdialog">
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="secondary" autoFocus onClick={onCancel}>
          {cancelLabel}
        </Button>
        <Button type="button" variant="destructive" disabled={pending} onClick={onConfirm}>
          {confirmLabel}
        </Button>
      </div>
    </Modal>
  );
}
