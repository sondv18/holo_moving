// SPDX-License-Identifier: GPL-3.0-or-later
// Mảnh giao diện dùng chung cho đơn chuyển nhà: nhãn trạng thái, mức ưu tiên, lộ trình, tầng, chuyến.
import { JOB_STATUS_COLORS, JOB_STATUS_LABELS, PRIORITY_COLORS, PRIORITY_LABELS, VISIT_KIND_LABELS, VISIT_STATUS_LABELS, type JobStatus, type Priority, type VisitDto } from '@moving/shared';
import { t } from '../lib/i18n.ts';
import { Badge } from './ui.tsx';

export function StatusBadge({ status, result }: { status: JobStatus; result?: 'moved' | 'not_moved' | null }) {
  return (
    <Badge color={JOB_STATUS_COLORS[status]}>
      {t(JOB_STATUS_LABELS[status])}
      {result === 'not_moved' && status !== 'cancelled' ? ` · ${t('Thôi chuyển')}` : ''}
    </Badge>
  );
}

/** Mức ưu tiên: Bình thường không hiện nhãn cho đỡ rối. */
export function PriorityBadge({ priority, always }: { priority: Priority; always?: boolean }) {
  if (priority === 'normal' && !always) return null;
  return <Badge color={PRIORITY_COLORS[priority]}>{t(PRIORITY_LABELS[priority])}</Badge>;
}

/** Tầng và thang máy của một đầu: Tầng 4, đi bộ / Tầng 10, thang máy / Tầng trệt. */
export const floorText = (floor: number, elevator: boolean) => (floor <= 1 && floor >= 0 ? t('Tầng trệt') : `${t('Tầng {n}', { n: floor })}, ${elevator ? t('thang máy') : t('đi bộ')}`);

/** Lộ trình ngắn: địa chỉ đi → địa chỉ đến. */
export const routeName = (j: { address: string; toAddress: string }) => `${j.address} → ${j.toAddress}`;

const VISIT_COLORS: Record<VisitDto['status'], string> = { planned: 'blue', in_progress: 'amber', done: 'green', cancelled: 'slate' };
export function VisitBadge({ v }: { v: Pick<VisitDto, 'status' | 'kind' | 'late'> }) {
  return (
    <Badge color={v.late ? 'red' : VISIT_COLORS[v.status]}>
      {t(VISIT_KIND_LABELS[v.kind])} · {v.late ? t('Trễ hẹn') : t(VISIT_STATUS_LABELS[v.status])}
    </Badge>
  );
}

/** Giờ ngắn HH:MM theo giờ máy. */
export const hhmm = (ms: number) => {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};
