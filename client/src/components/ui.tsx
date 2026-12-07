
import type { ReactNode } from 'react';
import type { Priority, TaskStatus } from '../types';

const statusStyle: Record<TaskStatus, string> = {
  TODO: 'bg-slate-100 text-slate-700',
  IN_PROGRESS: 'bg-blue-100 text-blue-700',
  IN_REVIEW: 'bg-amber-100 text-amber-700',
  DONE: 'bg-emerald-100 text-emerald-700',
};

const priorityStyle: Record<Priority, string> = {
  LOW: 'bg-slate-100 text-slate-600',
  MEDIUM: 'bg-sky-100 text-sky-700',
  HIGH: 'bg-orange-100 text-orange-700',
  CRITICAL: 'bg-red-100 text-red-700',
};

export const StatusBadge = ({ status }: { status: TaskStatus }) => (
  <span
    className={`rounded-full px-2 py-0.5 text-xs font-medium ${statusStyle[status]}`}
  >
    {status.replace('_', ' ')}
  </span>
);

export const PriorityBadge = ({ priority }: { priority: Priority }) => (
  <span
    className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${priorityStyle[priority]}`}
  >
    {priority}
  </span>
);

export const ErrorBox = ({ message }: { message: string }) =>
  message ? (
    <div
      role="alert"
      className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
    >
      {message}
    </div>
  ) : null;

export const Empty = ({ children }: { children: ReactNode }) => (
  <div className="rounded-lg border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">
    {children}
  </div>
);

export const ProgressBar = ({
  value,
  max,
}: {
  value: number;
  max: number;
}) => {
  const percentage =
    max > 0 ? Math.min(100, Math.max(0, Math.round((value / max) * 100))) : 0;

  return (
    <div className="h-2 w-full rounded-full bg-slate-100">
      <div
        role="progressbar"
        aria-label="Progress"
        aria-valuemin={0}
        aria-valuemax={max}
        aria-valuenow={value}
        className="h-2 rounded-full bg-brand-500"
        style={{ width: `${percentage}%` }}
      />
    </div>
  );
};

export const timeAgo = (iso: string): string => {
  const timestamp = new Date(iso).getTime();

  if (Number.isNaN(timestamp)) {
    return 'unknown time';
  }

  const seconds = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));

  if (seconds < 60) return 'just now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;

  return `${Math.floor(seconds / 86400)}d ago`;
};
