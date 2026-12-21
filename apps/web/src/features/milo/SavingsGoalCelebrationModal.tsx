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
 * Example integration #3 — celebration modal shown when a savings goal is
 * reached. Milo bounces and tilts in the CoupleOS celebration palette.
 */
export function SavingsGoalCelebrationModal({
  goalName,
  targetAmount,
  onClose,
}: SavingsGoalCelebrationModalProps) {
  return (
    <Modal title="Chúc mừng! Mục tiêu tiết kiệm đã hoàn thành" onClose={onClose}>
      <div className="relative overflow-hidden rounded-inner border border-[#cdeee1] bg-[linear-gradient(135deg,#FFF8EC_0%,#F1FCF7_52%,#EEF4FF_100%)] px-4 py-6 text-center sm:px-6">
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -left-10 -top-12 size-36 rounded-full bg-[#72CDB1]/25 blur-2xl"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-14 -right-8 size-40 rounded-full bg-[#a78bfa]/20 blur-2xl"
        />

        <div className="relative flex justify-center">
          <MiloMascot
            mood="celebration"
            size="xl"
            speechBubble="Chạm đích rồi! Tự hào về hai bạn quá!"
            className="justify-center"
          />
        </div>

        <p className="relative mx-auto mt-4 max-w-[380px] text-[13px] leading-5 text-text-secondary">
          Quỹ <span className="font-semibold text-navy-950">“{goalName}”</span> đã đạt mục tiêu
          {targetAmount !== undefined ? (
            <>
              {' '}
              <span className="font-semibold text-navy-950">{formatVnd(targetAmount)}</span>
            </>
          ) : null}
          . Cùng nhau ăn mừng một chút rồi tiếp tục cho mục tiêu tiếp theo nhé!
        </p>

        <Button
          type="button"
          variant="brand"
          className="relative mt-5 w-full sm:w-auto sm:min-w-[180px]"
          onClick={onClose}
        >
          Tuyệt vời!
        </Button>
      </div>
    </Modal>
  );
}
