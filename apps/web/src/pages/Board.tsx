// SPDX-License-Identifier: GPL-3.0-or-later
// Bảng đơn: các đơn chuyển nhà đang mở xếp cột theo trạng thái, đơn trễ hẹn tô đỏ; bấm thẻ để mở đơn.
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { CalendarClock, MapPin } from 'lucide-react';
import { JOB_STATUS_LABELS, OPEN_STATUSES, type JobListItemDto, type JobStatus } from '@moving/shared';
import { api } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { fmtAgo, fmtDateTime } from '../lib/format.ts';
import { useApp } from '../lib/store.ts';
import { Loading, PageHeader, Switch, cx } from '../components/ui.tsx';
import { PriorityBadge, routeName } from '../components/JobBits.tsx';

export default function Board() {
  const can = useApp((s) => s.can);
  const [mine, setMine] = useState(!can('job.assign'));
  const filter = mine ? 'mine' : 'open';
  const list = useQuery({ queryKey: ['jobs', `board:${filter}`], queryFn: () => api.get<JobListItemDto[]>(`/jobs?filter=${filter}&limit=500`) });
  const by = new Map<JobStatus, JobListItemDto[]>();
  for (const s of OPEN_STATUSES) by.set(s, []);
  for (const j of list.data ?? []) by.get(j.status)?.push(j);
  return (
    <div className="space-y-4">
      <PageHeader
        title={t('Bảng đơn')}
        subtitle={t('Đơn đang mở theo từng bước; thẻ đỏ là đã qua giờ chuyến mà đội chưa bắt đầu')}
        actions={can('job.assign') ? <Switch checked={mine} onChange={setMine} label={t('Chỉ việc của tôi')} /> : undefined}
      />
      {list.isLoading ? (
        <Loading />
      ) : (
        <div data-tour="board-columns" className="flex gap-3 overflow-x-auto pb-2">
          {OPEN_STATUSES.map((s) => {
            const rows = by.get(s) ?? [];
            return (
              <div key={s} className="flex w-60 shrink-0 flex-col rounded-xl bg-slate-100 p-2">
                <div className="mb-2 flex items-center px-1 text-sm font-semibold text-slate-700">
                  {t(JOB_STATUS_LABELS[s])}
                  <span className="ml-auto rounded-full bg-white px-2 text-xs text-slate-500">{rows.length}</span>
                </div>
                <div className="space-y-2">
                  {rows.map((j) => (
                    <Link
                      key={j.id}
                      to={`/jobs/${j.id}`}
                      className={cx('block rounded-lg border bg-white p-2.5 text-sm shadow-sm hover:border-brand-300', j.late ? 'border-red-300' : 'border-slate-200')}
                    >
                      <div className="flex items-center gap-1">
                        <span className="font-semibold text-brand-700">{j.code}</span>
                        <PriorityBadge priority={j.priority} />
                        <span className="ml-auto text-xs text-slate-400" title={fmtDateTime(j.statusAt)}>
                          {fmtAgo(j.statusAt)}
                        </span>
                      </div>
                      <div className="mt-1 font-medium">{j.customerName}</div>
                      <div className="line-clamp-2 text-xs text-slate-600">{j.issue}</div>
                      <div className="mt-1 flex items-start gap-1 text-xs text-slate-500">
                        <MapPin size={12} className="mt-0.5 shrink-0" />
                        <span className="line-clamp-2">{[routeName(j), j.areaName].filter(Boolean).join(' · ')}</span>
                      </div>
                      <div className="mt-1.5 flex items-center gap-1 text-xs text-slate-500">
                        <span className="truncate">{j.techName || t('Chưa phân')}</span>
                        {j.nextVisitAt && (
                          <span className={cx('ml-auto flex shrink-0 items-center gap-0.5', j.late && 'font-semibold text-red-600')}>
                            <CalendarClock size={12} />
                            {fmtDateTime(j.nextVisitAt)}
                          </span>
                        )}
                      </div>
                    </Link>
                  ))}
                  {!rows.length && <div className="px-1 py-3 text-center text-xs text-slate-400">{t('Trống')}</div>}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
