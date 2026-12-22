// SPDX-License-Identifier: GPL-3.0-or-later
// LỊCH CHUYẾN (BR-30, BR-31): mỗi người một hàng và mỗi xe tải một hàng, chuyến vẽ theo giờ; cột trái là đơn chưa có chuyến.
// Chọn một đơn rồi bấm vào chỗ trống trên hàng của một người để xếp chuyến đúng giờ đó (máy chủ vẫn kiểm trùng lịch người và xe).
// Người không có quyền điều phối chỉ thấy chuyến của mình. Khuôn này dùng lại cho HOLO Delivery.
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router';
import { CalendarDays, ChevronLeft, ChevronRight, MapPin } from 'lucide-react';
import { VISIT_KIND_LABELS, type JobListItemDto, type ScheduleDto, type VisitDto } from '@moving/shared';
import { api } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { fmtDateTime, loc, todayIso } from '../lib/format.ts';
import { useApp } from '../lib/store.ts';
import { Button, Card, Loading, PageHeader, Tabs, cx } from '../components/ui.tsx';
import { PriorityBadge, routeName, hhmm } from '../components/JobBits.tsx';
import { VisitDialog } from '../components/Visits.tsx';

const START_H = 6;
const END_H = 22;
const SPAN = (END_H - START_H) * 60;

const addDays = (d: string, n: number) => {
  const x = new Date(`${d}T00:00:00`);
  x.setDate(x.getDate() + n);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
};
/** Thứ Hai của tuần chứa ngày d. */
const monday = (d: string) => addDays(d, -((new Date(`${d}T00:00:00`).getDay() + 6) % 7));
const dayLabel = (d: string, long = false) => new Intl.DateTimeFormat(loc(), long ? { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' } : { weekday: 'short', day: '2-digit', month: '2-digit' }).format(new Date(`${d}T00:00:00`));
/** Phút kể từ 0 giờ của ngày d theo giờ máy. */
const minuteOf = (ms: number, d: string) => Math.round((ms - new Date(`${d}T00:00:00`).getTime()) / 60_000);
const localDay = (ms: number) => {
  const x = new Date(ms);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
};

const COLORS: Record<VisitDto['status'], string> = {
  planned: 'border-blue-300 bg-blue-50 text-blue-900',
  in_progress: 'border-amber-400 bg-amber-50 text-amber-900',
  done: 'border-emerald-300 bg-emerald-50 text-emerald-900',
  cancelled: 'border-slate-200 bg-slate-50 text-slate-400',
};

export default function Dispatch() {
  const can = useApp((s) => s.can);
  const nav = useNavigate();
  const disp = can('dispatch.manage');
  const [mode, setMode] = useState<'day' | 'week'>('day');
  const [day, setDay] = useState(todayIso());
  const from = mode === 'day' ? day : monday(day);
  const to = mode === 'day' ? day : addDays(from, 6);
  const q = useQuery({ queryKey: ['schedule', from, to], queryFn: () => api.get<ScheduleDto>(`/schedule?from=${from}&to=${to}`) });
  const [pick, setPick] = useState<JobListItemDto | null>(null);
  const [dlg, setDlg] = useState<{ job: JobListItemDto; start?: number; staffId?: string } | null>(null);
  const step = mode === 'day' ? 1 : 7;
  const s = q.data;
  return (
    <div className="space-y-4">
      <PageHeader
        title={disp ? t('Lịch chuyến') : t('Chuyến của tôi')}
        subtitle={disp ? t('Chọn đơn chưa có chuyến ở cột trái rồi bấm vào chỗ trống trên hàng của một người để xếp chuyến') : t('Các chuyến được phân cho bạn')}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Tabs value={mode} onChange={setMode} items={[{ id: 'day', label: t('Theo ngày') }, { id: 'week', label: t('Theo tuần') }]} />
            <Button variant="outline" size="sm" onClick={() => setDay(addDays(day, -step))} aria-label={t('Trước')}>
              <ChevronLeft size={16} />
            </Button>
            <input type="date" className="h-9 rounded-md border border-slate-300 bg-white px-2 text-sm" value={day} onChange={(e) => e.target.value && setDay(e.target.value)} />
            <Button variant="outline" size="sm" onClick={() => setDay(addDays(day, step))} aria-label={t('Sau')}>
              <ChevronRight size={16} />
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setDay(todayIso())}>
              {t('Hôm nay')}
            </Button>
          </div>
        }
      />
      <div className={cx('grid items-start gap-4', disp && 'xl:grid-cols-[18rem_minmax(0,1fr)]')}>
        {disp && (
          <div data-tour="dispatch-unscheduled">
            <Card title={t('Chưa có chuyến ({n})', { n: s?.unscheduled.length ?? 0 })}>
              {!s ? (
                <Loading />
              ) : !s.unscheduled.length ? (
                <p className="text-sm text-slate-500">{t('Mọi đơn đang mở đều đã có chuyến.')}</p>
              ) : (
                <ul className="max-h-[70vh] space-y-2 overflow-y-auto">
                  {s.unscheduled.map((j) => (
                    <li key={j.id}>
                      <button
                        type="button"
                        onClick={() => setPick(pick?.id === j.id ? null : j)}
                        className={cx('w-full rounded-lg border p-2 text-left text-sm', pick?.id === j.id ? 'border-brand-500 bg-brand-50 ring-1 ring-brand-400' : 'border-slate-200 bg-white hover:border-brand-300')}
                      >
                        <div className="flex items-center gap-1">
                          <span className="font-semibold text-brand-700">{j.code}</span>
                          <PriorityBadge priority={j.priority} />
                        </div>
                        <div className="font-medium">{routeName(j)}</div>
                        <div className="flex items-start gap-1 text-xs text-slate-500">
                          <MapPin size={12} className="mt-0.5 shrink-0" />
                          <span className="line-clamp-2">{[j.address, j.areaName].filter(Boolean).join(' · ')}</span>
                        </div>
                        {j.skillName && <div className="text-xs text-slate-500">{j.skillName}</div>}
                        {j.requestedAt && <div className="text-xs text-amber-700">{t('Khách muốn: {at}', { at: fmtDateTime(j.requestedAt) })}</div>}
                      </button>
                      {pick?.id === j.id && (
                        <div className="mt-1 flex gap-1">
                          <Button size="xs" onClick={() => setDlg({ job: j })}>
                            {t('Xếp chuyến')}
                          </Button>
                          <Button size="xs" variant="ghost" onClick={() => nav(`/jobs/${j.id}`)}>
                            {t('Mở đơn')}
                          </Button>
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
        )}
        <div data-tour="dispatch-board" className="min-w-0">
          <Card>
            {!s ? (
              <Loading />
            ) : !s.staff.length ? (
              <p className="text-sm text-slate-500">{disp ? t('Chưa có người đi chuyến. Thêm ở màn Nhân viên.') : t('Tài khoản của bạn chưa gắn với hồ sơ nhân viên đi chuyến.')}</p>
            ) : mode === 'day' ? (
              <DayBoard s={s} day={day} pick={disp ? pick : null} onSlot={(staffId, start) => pick && setDlg({ job: pick, start, staffId })} />
            ) : (
              <WeekBoard s={s} from={from} />
            )}
          </Card>
          <Legend />
        </div>
      </div>
      {dlg && (
        <VisitDialog
          job={{ id: dlg.job.id, code: dlg.job.code, status: dlg.job.status }}
          start={dlg.start}
          staffId={dlg.staffId}
          onClose={() => setDlg(null)}
          onSaved={() => setPick(null)}
        />
      )}
    </div>
  );
}

function Legend() {
  return (
    <div className="mt-2 flex flex-wrap gap-3 text-xs text-slate-500">
      {(['planned', 'in_progress', 'done'] as const).map((k) => (
        <span key={k} className="flex items-center gap-1">
          <span className={cx('inline-block h-3 w-3 rounded border', COLORS[k])} />
          {k === 'planned' ? t('Đã xếp') : k === 'in_progress' ? t('Đang chạy') : t('Xong')}
        </span>
      ))}
      <span className="flex items-center gap-1">
        <span className="inline-block h-3 w-3 rounded border border-red-400 bg-red-50" />
        {t('Trễ hẹn')}
      </span>
    </div>
  );
}

/** Một ngày: hàng ngang theo người rồi theo xe tải, trục giờ 06:00–22:00. */
function DayBoard({ s, day, pick, onSlot }: { s: ScheduleDto; day: string; pick: JobListItemDto | null; onSlot: (staffId: string, start: number) => void }) {
  const hours = Array.from({ length: END_H - START_H + 1 }, (_, i) => START_H + i);
  const base = new Date(`${day}T00:00:00`).getTime();
  const nowMin = localDay(Date.now()) === day ? minuteOf(Date.now(), day) - START_H * 60 : null;
  const pct = (m: number) => `${(Math.max(0, Math.min(SPAN, m)) / SPAN) * 100}%`;
  return (
    <div className="overflow-x-auto">
      <div className="min-w-[56rem]">
        <div className="flex border-b border-slate-200 pb-1 text-xs text-slate-500">
          <div className="w-32 shrink-0">{dayLabel(day, true)}</div>
          <div className="relative h-4 flex-1">
            {hours.map((h) => (
              <span key={h} className="absolute -translate-x-1/2 tabular-nums" style={{ left: pct((h - START_H) * 60) }}>
                {String(h).padStart(2, '0')}
              </span>
            ))}
          </div>
        </div>
        {s.staff.map((st) => {
          const mine = s.visits.filter((v) => v.staff.some((x) => x.staffId === st.id) && v.status !== 'cancelled');
          return (
            <div key={st.id} className="flex border-b border-slate-100">
              <div className="w-32 shrink-0 py-2 pr-2 text-sm">
                <div className="truncate font-medium">{st.name}</div>
                <div className="text-xs text-slate-400">{t('{n} chuyến', { n: mine.length })}</div>
              </div>
              <div
                className={cx('relative h-16 flex-1', pick && 'cursor-copy hover:bg-brand-50/40')}
                onClick={(e) => {
                  if (!pick) return;
                  const r = e.currentTarget.getBoundingClientRect();
                  const m = Math.round((((e.clientX - r.left) / r.width) * SPAN) / 15) * 15 + START_H * 60;
                  onSlot(st.id, base + m * 60_000);
                }}
              >
                {hours.map((h) => (
                  <span key={h} className="absolute inset-y-0 border-l border-slate-100" style={{ left: pct((h - START_H) * 60) }} />
                ))}
                {nowMin !== null && nowMin >= 0 && nowMin <= SPAN && <span className="absolute inset-y-0 z-10 border-l-2 border-red-400" style={{ left: pct(nowMin) }} />}
                {mine.map((v) => {
                  const a = minuteOf(v.startAt, day) - START_H * 60;
                  const b = minuteOf(v.endAt, day) - START_H * 60;
                  return (
                    <Link
                      key={v.id}
                      to={`/jobs/${v.jobId}`}
                      onClick={(e) => e.stopPropagation()}
                      title={`${v.jobCode} · ${hhmm(v.startAt)}–${hhmm(v.endAt)} · ${v.customerName} · ${v.address} → ${v.toAddress}`}
                      className={cx('absolute top-1 bottom-1 overflow-hidden rounded-md border px-1.5 py-0.5 text-[11px] leading-tight shadow-sm', COLORS[v.status], v.late && 'border-red-400 bg-red-50 text-red-800')}
                      style={{ left: pct(a), width: `calc(${pct(b)} - ${pct(a)})` }}
                    >
                      <div className="truncate font-semibold">
                        {hhmm(v.startAt)} {v.jobCode}
                      </div>
                      <div className="truncate">
                        {t(VISIT_KIND_LABELS[v.kind])}
                        {v.vehicleName && ` · ${v.vehicleName}`}
                      </div>
                      <div className="truncate text-[10px] opacity-75">{[v.address, v.areaName].filter(Boolean).join(' · ')}</div>
                    </Link>
                  );
                })}
              </div>
            </div>
          );
        })}
        {s.vehicles.length > 0 && <div className="mt-3 border-b border-slate-200 pb-1 text-xs font-semibold text-slate-500">{t('Xe tải')}</div>}
        {s.vehicles.map((car) => {
          const mine = s.visits.filter((v) => v.vehicleId === car.id && v.status !== 'cancelled');
          return (
            <div key={car.id} className="flex border-b border-slate-100">
              <div className="w-32 shrink-0 py-2 pr-2 text-sm">
                <div className="truncate font-medium">{car.name}</div>
                <div className="truncate text-xs text-slate-400">{car.plate || t('{n} chuyến', { n: mine.length })}</div>
              </div>
              <div className="relative h-12 flex-1">
                {hours.map((h) => (
                  <span key={h} className="absolute inset-y-0 border-l border-slate-100" style={{ left: pct((h - START_H) * 60) }} />
                ))}
                {mine.map((v) => {
                  const a = minuteOf(v.startAt, day) - START_H * 60;
                  const b = minuteOf(v.endAt, day) - START_H * 60;
                  return (
                    <Link
                      key={v.id}
                      to={`/jobs/${v.jobId}`}
                      title={`${v.jobCode} · ${hhmm(v.startAt)}–${hhmm(v.endAt)} · ${v.address} → ${v.toAddress}`}
                      className={cx('absolute top-1 bottom-1 overflow-hidden rounded-md border px-1.5 py-0.5 text-[11px] leading-tight shadow-sm', COLORS[v.status])}
                      style={{ left: pct(a), width: `calc(${pct(b)} - ${pct(a)})` }}
                    >
                      <div className="truncate font-semibold">
                        {hhmm(v.startAt)} {v.jobCode}
                      </div>
                      <div className="truncate text-[10px] opacity-75">{v.staff.map((x) => x.name).join(', ')}</div>
                    </Link>
                  );
                })}
              </div>
            </div>
          );
        })}
        {pick && <p className="mt-2 text-xs text-brand-700">{t('Đang chọn {code}: bấm vào chỗ trống trên hàng của một người để xếp chuyến giờ đó.', { code: pick.code })}</p>}
      </div>
    </div>
  );
}

/** Một tuần: bảng người × 7 ngày, mỗi ô liệt kê các chuyến. */
function WeekBoard({ s, from }: { s: ScheduleDto; from: string }) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(from, i));
  const today = todayIso();
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[56rem] table-fixed text-sm">
        <thead>
          <tr className="text-left text-xs text-slate-500">
            <th className="w-28 py-1 pr-2">
              <CalendarDays size={14} />
            </th>
            {days.map((d) => (
              <th key={d} className={cx('py-1 pr-2 font-semibold', d === today && 'text-brand-700')}>
                {dayLabel(d)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {s.staff.map((st) => (
            <tr key={st.id} className="border-t border-slate-100 align-top">
              <td className="py-2 pr-2 font-medium">{st.name}</td>
              {days.map((d) => {
                const list = s.visits.filter((v) => v.status !== 'cancelled' && v.staff.some((x) => x.staffId === st.id) && localDay(v.startAt) === d);
                const mins = list.reduce((a, v) => a + Math.round((v.endAt - v.startAt) / 60_000), 0);
                return (
                  <td key={d} className={cx('py-1.5 pr-1.5', d === today && 'bg-brand-50/40')}>
                    <div className="space-y-1">
                      {list.map((v) => (
                        <Link key={v.id} to={`/jobs/${v.jobId}`} className={cx('block truncate rounded border px-1.5 py-0.5 text-[11px]', COLORS[v.status], v.late && 'border-red-400 bg-red-50 text-red-800')} title={`${v.jobCode} · ${v.address}`}>
                          <b className="font-semibold">{hhmm(v.startAt)}</b> {v.jobCode}
                        </Link>
                      ))}
                      {mins > 0 && <div className="text-[10px] text-slate-400">{t('{h} giờ chuyến', { h: Math.round(mins / 6) / 10 })}</div>}
                    </div>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
