export type DueStatus = 'none' | 'done' | 'overdue' | 'today' | 'tomorrow' | 'upcoming';

export interface DueMeta {
  status: DueStatus;
  label: string;
  srLabel: string;
}

function parseLocalDate(isoDate: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return null;
  }
  return date;
}

function startOfLocalDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export function formatShortDate(isoDate: string, now: Date = new Date()): string {
  const date = parseLocalDate(isoDate);
  if (!date) return isoDate;
  const sameYear = date.getFullYear() === now.getFullYear();
  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    ...(sameYear ? {} : { year: 'numeric' }),
  });
}

export function getDueMeta(
  dueDate: string | null,
  isDone: boolean,
  now: Date = new Date(),
): DueMeta {
  if (!dueDate) {
    return { status: 'none', label: '', srLabel: '' };
  }

  const parsed = parseLocalDate(dueDate);
  if (!parsed) {
    return { status: 'none', label: '', srLabel: '' };
  }

  const short = formatShortDate(dueDate, now);
  if (isDone) {
    return {
      status: 'done',
      label: short,
      srLabel: `Due ${short}`,
    };
  }

  const today = startOfLocalDay(now);
  const diffDays = Math.round(
    (parsed.getTime() - today.getTime()) / (24 * 60 * 60 * 1000),
  );

  if (diffDays < 0) {
    const daysOverdue = Math.abs(diffDays);
    return {
      status: 'overdue',
      label: `Overdue · ${short}`,
      srLabel: `Overdue by ${daysOverdue} ${daysOverdue === 1 ? 'day' : 'days'}, was due ${short}`,
    };
  }

  if (diffDays === 0) {
    return {
      status: 'today',
      label: 'Today',
      srLabel: `Due today, ${short}`,
    };
  }

  if (diffDays === 1) {
    return {
      status: 'tomorrow',
      label: 'Tomorrow',
      srLabel: `Due tomorrow, ${short}`,
    };
  }

  return {
    status: 'upcoming',
    label: short,
    srLabel: `Due ${short}`,
  };
}
