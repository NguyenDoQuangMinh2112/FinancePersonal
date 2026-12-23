import { ArrowRight, Target, Trophy } from 'lucide-react';
import { formatMillions, formatVnd } from '../format';
import type { AnnualGoalSummary } from '../types';
import { CardLink } from './CardLink';

const RING_RADIUS = 48;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

function GoalLeaves() {
  return (
    <svg
      viewBox="0 0 96 72"
      className="pointer-events-none absolute bottom-0 right-1 h-[68px] w-24"
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M76 70 C72 50 80 32 96 24"
        fill="none"
        stroke="#7fd1b5"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <ellipse cx="83" cy="45" rx="10" ry="4.6" transform="rotate(-42 83 45)" fill="#a7e3cd" />
      <ellipse cx="90" cy="60" rx="10" ry="4.6" transform="rotate(-58 90 60)" fill="#8ed9bd" />
      <ellipse cx="89" cy="31" rx="10" ry="4.6" transform="rotate(-18 89 31)" fill="#b9ecd9" />
      <ellipse cx="70" cy="62" rx="8" ry="3.8" transform="rotate(18 70 62)" fill="#c3efdf" />
    </svg>
  );
}

interface AnnualGoalCardProps {
  goal: AnnualGoalSummary;
  onViewDetail: () => void;
}

export function AnnualGoalCard({ goal, onViewDetail }: AnnualGoalCardProps) {
  const dashLength = (goal.progressPct / 100) * RING_CIRCUMFERENCE;

  return (
    <section className="flex flex-col rounded-card bg-card p-4 shadow-card sm:p-5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            className="flex size-9 shrink-0 items-center justify-center rounded-inner bg-info-bg text-primary"
            aria-hidden="true"
          >
            <Target className="size-[18px]" strokeWidth={2} />
          </span>
          <h2 className="font-display text-[16px] font-bold leading-6 tracking-[-0.015em] text-navy-950">
            Mục tiêu năm {goal.year}
          </h2>
        </div>
        <button
          type="button"
          onClick={onViewDetail}
          className="inline-flex shrink-0 items-center gap-1 rounded-control px-1.5 py-1 text-[11.5px] font-semibold text-link-teal transition-colors hover:bg-success-bg"
        >
          Xem chi tiết
          <ArrowRight className="size-3.5" aria-hidden="true" />
        </button>
      </div>

      <div className="mt-3 flex items-center gap-4 sm:gap-5">
        <div className="relative size-[108px] shrink-0 sm:size-[114px]">
          <svg
            viewBox="0 0 120 120"
            className="size-full"
            role="img"
            aria-label={`Đã đạt ${goal.progressPct}% mục tiêu năm ${goal.year}`}
          >
            <defs>
              <linearGradient id="annual-goal-ring" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="var(--mint-400)" />
                <stop offset="100%" stopColor="var(--success)" />
              </linearGradient>
            </defs>
            <circle
              cx="60"
              cy="60"
              r={RING_RADIUS}
              fill="none"
              stroke="var(--surface-track)"
              strokeWidth="10"
            />
            <circle
              cx="60"
              cy="60"
              r={RING_RADIUS}
              fill="none"
              stroke="url(#annual-goal-ring)"
              strokeWidth="10"
              strokeLinecap="round"
              strokeDasharray={`${dashLength} ${RING_CIRCUMFERENCE}`}
              transform="rotate(-90 60 60)"
            />
          </svg>
          <span className="pointer-events-none absolute inset-0 flex items-center justify-center font-display text-[24px] font-extrabold tracking-[-0.02em] text-navy-950 tabular-nums">
            {goal.progressPct}%
          </span>
        </div>

        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-baseline gap-x-1.5">
            <span className="font-display text-[18px] font-extrabold leading-6 tracking-[-0.015em] text-navy-950 tabular-nums">
              {formatVnd(goal.saved)}
            </span>
            <span className="text-[11.5px] font-medium text-text-secondary tabular-nums">
              / {formatVnd(goal.target)}
            </span>
          </p>
          <div
            role="progressbar"
            aria-label={`Tiến độ mục tiêu năm ${goal.year}`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={goal.progressPct}
            className="mt-2.5 h-2.5 w-full overflow-hidden rounded-pill bg-surface-track"
          >
            <div
              className="goal-ring h-full rounded-pill"
              style={{ width: `${goal.progressPct}%` }}
            />
          </div>
          <p className="mt-2 text-[11.5px] leading-4 text-text-secondary">
            {goal.target > 0
              ? `Còn ${goal.monthsLeft} tháng để hoàn thành mục tiêu!`
              : 'Tạo mục tiêu năm “Theo số tiền” (ví dụ: tiết kiệm 120.000.000đ) để theo dõi tiến độ tại đây.'}
          </p>
          <div className="-ml-1.5 mt-1 flex flex-wrap">
            {goal.target > 0 ? null : (
              <CardLink to={`/goals?year=${goal.year}`}>Đặt mục tiêu năm</CardLink>
            )}
            <CardLink to="/forecast">Xem dự báo cuối năm</CardLink>
          </div>
        </div>
      </div>

      <div className="goal-callout relative mt-4 flex items-center gap-3 overflow-hidden rounded-inner px-3 py-2.5">
        <span
          className="relative z-10 flex size-9 shrink-0 items-center justify-center rounded-inner bg-white text-warning shadow-sm"
          aria-hidden="true"
        >
          <Trophy className="size-[18px]" strokeWidth={2} />
        </span>
        <div className="relative z-10 min-w-0 flex-1 pr-10">
          <p className="text-[12.5px] font-bold leading-4 text-navy-950">{goal.statusTitle}</p>
          <p className="mt-0.5 text-[11px] leading-4 text-success-text">
            Tiết kiệm trung bình {formatMillions(goal.averageMonthly)}/tháng
          </p>
        </div>
        <GoalLeaves />
      </div>
    </section>
  );
}
