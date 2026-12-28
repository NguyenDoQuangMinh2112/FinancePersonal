import { tr } from '@/lib/i18n';
import { MiloMascot } from '@/components/milo/MiloMascot';
import { Button } from '@/components/ui/button';
import { formatVnd } from '@/features/dashboard/format';
import { Modal } from '@/features/goals/components/Modal';

export interface SavingsGoalCelebrationModalProps {
  goalName: string;
  targetAmount?: number;
  onClose: () => void;
}

/**
 * Example integration #3: celebration modal shown when a savings goal is
 * reached.
 */
export function SavingsGoalCelebrationModal({
  goalName,
  targetAmount,
  onClose,
}: SavingsGoalCelebrationModalProps) {
  return (
    <Modal title={tr('Chúc mừng! Mục tiêu tiết kiệm đã hoàn thành')} onClose={onClose}>
      <div className="rounded-inner border border-success/25 bg-success-bg px-4 py-6 text-center sm:px-6">
        <div className="flex justify-center">
          <MiloMascot
            mood="celebration"
            size="xl"
            speechBubble={tr('Chạm đích rồi! Mình tự hào về bạn lắm!')}
            className="justify-center"
          />
        </div>

        <p className="mx-auto mt-4 max-w-[380px] text-[13px] leading-5 text-text-secondary">
          {tr('Quỹ ')}
          <span className="font-semibold text-navy-950">“{goalName}”</span>
          {tr(' đã đạt mục tiêu')}
          {targetAmount !== undefined ? (
            <>
              {' '}
              <span className="font-semibold text-navy-950">{formatVnd(targetAmount)}</span>
            </>
          ) : null}
          {tr('. Ăn mừng một chút rồi tiếp tục với mục tiêu tiếp theo nhé!')}
        </p>

        <Button
          type="button"
          variant="brand"
          className="mt-5 w-full sm:w-auto sm:min-w-[180px]"
          onClick={onClose}
        >
          {tr('Tuyệt vời!')}
        </Button>
      </div>
    </Modal>
  );
}
