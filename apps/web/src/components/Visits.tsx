// SPDX-License-Identifier: GPL-3.0-or-later
// Điều phối chuyến trên một đơn (docs/02-dac-ta.md mục 2.3): danh sách chuyến (khảo sát, đóng gói, chở, lắp đặt), xếp chuyến
// có gợi ý người và xe rảnh, đổi lịch có lý do, hủy chuyến, check-in / check-out, kiểm đếm đồ bốc lên xe và giao tới nơi,
// chi phí chuyến (nhiên liệu, phí đường), sửa giờ công. Hộp thoại xếp chuyến dùng chung với màn Lịch chuyến.
// Lưu xong luôn tải lại đơn và chuyến ngay (không chờ máy chủ báo) để màn chi tiết khớp với dữ liệu vừa lưu.
import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CalendarPlus, Check, ClipboardCheck, Fuel, LogIn, LogOut, MapPin, PackageCheck, Truck, Users } from 'lucide-react';
import {
  TRIP_COST_KINDS,
  TRIP_COST_LABELS,
  VISIT_KIND_LABELS,
  VISIT_KINDS,
  isFinal,
  needsVehicle,
  toM3,
  type CountStage,
  type JobDto,
  type ShopDto,
  type StaffDto,
  type TechSuggestionDto,
  type TripCostKind,
  type VehicleSuggestionDto,
  type VisitDto,
  type VisitKind,
  type VisitResultDto,
} from '@moving/shared';
import { api } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { fmtDateTime, fmtVnd } from '../lib/format.ts';
import { toast, useApp } from '../lib/store.ts';
import { useAct } from '../lib/act.ts';
import { newKey } from '../lib/live.ts';
import { Badge, Button, Card, DateTimeInput, Field, Input, Modal, Select, cx } from './ui.tsx';
import { VisitBadge, hhmm } from './JobBits.tsx';

const REFRESH = [['jobs'], ['job-counts'], ['schedule'], ['payroll'], ['report'], ['cod'], ['cash']];

/** Tải lại đơn và các chuyến của đơn, đợi xong mới đóng hộp thoại. */
export function useRefreshJob() {
  const qc = useQueryClient();
  return async (jobId: string) => {
    await Promise.all([qc.invalidateQueries({ queryKey: ['job', jobId] }), qc.invalidateQueries({ queryKey: ['visits', jobId] })]);
  };
}

const durationLabel = (min: number) => (min % 60 ? t('{h} giờ {m} phút', { h: Math.floor(min / 60), m: min % 60 }) : t('{h} giờ', { h: min / 60 }));
const DURATIONS = [60, 90, 120, 180, 240, 300, 360, 480, 600, 720];

type Dlg = { kind: 'new' } | { kind: 'edit' | 'cancel' | 'checkout' | 'labor' | 'cost' | 'load' | 'deliver'; v: VisitDto };

export function VisitsCard({ job: j }: { job: JobDto }) {
  const can = useApp((s) => s.can);
  const visits = useQuery({ queryKey: ['visits', j.id], queryFn: () => api.get<VisitDto[]>(`/jobs/${j.id}/visits`) });
  const refresh = useRefreshJob();
  const { busy, run } = useAct(REFRESH);
  const [dlg, setDlg] = useState<Dlg | null>(null);
  const open = !isFinal(j.status);
  const work = can('visit.work');
  const checkIn = async (v: VisitDto) => {
    if (await run(`in${v.id}`, () => api.post<VisitDto>(`/visits/${v.id}/checkin`, {}), t('Đã check-in'))) await refresh(j.id);
  };
  const list = visits.data ?? [];
  return (
    <Card
      title={t('Chuyến, xe, đội')}
      actions={
        open &&
        can('dispatch.manage') && (
          <Button data-tour="job-schedule" size="sm" onClick={() => setDlg({ kind: 'new' })}>
            <CalendarPlus size={14} /> {t('Xếp chuyến')}
          </Button>
        )
      }
    >
      {list.length === 0 ? (
        <p className="text-sm text-slate-500">{open ? t('Chưa có chuyến. Bấm Xếp chuyến để chọn giờ, xe, tài xế và đội; hệ thống chặn trùng lịch người và xe.') : t('Không có chuyến nào.')}</p>
      ) : (
        <ul className="space-y-2">
          {list.map((v) => {
            const move = needsVehicle(v.kind);
            const loadedN = v.items.reduce((a, x) => a + x.loaded, 0);
            const deliveredN = v.items.reduce((a, x) => a + x.delivered, 0);
            const over = move && v.capacityL > 0 && v.loadedL > v.capacityL;
            return (
              <li key={v.id} className={cx('rounded-lg border p-2.5 text-sm', v.late ? 'border-red-200 bg-red-50/40' : 'border-slate-200')}>
                <div className="flex flex-wrap items-center gap-2">
                  <VisitBadge v={v} />
                  <span className={cx('font-semibold', v.status === 'cancelled' && 'text-slate-400 line-through')}>
                    {fmtDateTime(v.startAt)} – {hhmm(v.endAt)}
                  </span>
                  {v.vehicleName && (
                    <span className="flex items-center gap-1 text-slate-600">
                      <Truck size={13} /> {v.vehicleName}
                      {v.vehiclePlate && ` · ${v.vehiclePlate}`}
                    </span>
                  )}
                  <span className="flex items-center gap-1 text-slate-600">
                    <Users size={13} />
                    {v.staff.map((s) => `${s.name}${s.driver ? ` (${t('lái')})` : ''}${s.lead ? ' ★' : ''}`).join(', ')}
                  </span>
                </div>
                {move && v.status !== 'cancelled' && (
                  <div className={cx('mt-1 text-xs', over ? 'text-red-600' : 'text-slate-500')}>
                    {t('Bốc {a} món, khoảng {m3} m³', { a: loadedN, m3: toM3(v.loadedL) })}
                    {v.capacityL > 0 && ` / ${t('thùng {m3} m³', { m3: toM3(v.capacityL) })}`}
                    {v.status !== 'planned' && ` · ${t('giao {n}', { n: deliveredN })}`}
                    {v.km > 0 && ` · ${t('{n} km', { n: v.km })}`}
                    {v.receiverName && ` · ${t('người nhận {name}', { name: v.receiverName })}`}
                  </div>
                )}
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {v.status === 'planned' && open && work && (
                    <Button size="xs" onClick={() => void checkIn(v)} loading={busy === `in${v.id}`}>
                      <LogIn size={12} /> {t('Check-in')}
                    </Button>
                  )}
                  {move && work && ['planned', 'in_progress'].includes(v.status) && j.items.length > 0 && (
                    <Button size="xs" variant="outline" onClick={() => setDlg({ kind: 'load', v })}>
                      <ClipboardCheck size={12} /> {t('Đếm bốc lên xe')}
                    </Button>
                  )}
                  {move && work && v.status === 'in_progress' && loadedN > 0 && (
                    <Button size="xs" variant="outline" onClick={() => setDlg({ kind: 'deliver', v })}>
                      <PackageCheck size={12} /> {t('Đếm giao tới nơi')}
                    </Button>
                  )}
                  {v.status === 'in_progress' && work && (
                    <Button size="xs" onClick={() => setDlg({ kind: 'checkout', v })}>
                      <LogOut size={12} /> {t('Check-out')}
                    </Button>
                  )}
                  {['in_progress', 'done'].includes(v.status) && work && v.vehicleId && (
                    <Button size="xs" variant="ghost" onClick={() => setDlg({ kind: 'cost', v })}>
                      <Fuel size={12} /> {t('Ghi chi phí chuyến')}
                    </Button>
                  )}
                  {v.status === 'planned' && open && can('dispatch.manage') && (
                    <>
                      <Button size="xs" variant="outline" onClick={() => setDlg({ kind: 'edit', v })}>
                        {t('Đổi lịch')}
                      </Button>
                      <Button size="xs" variant="ghost" className="text-red-600" onClick={() => setDlg({ kind: 'cancel', v })}>
                        {t('Hủy chuyến')}
                      </Button>
                    </>
                  )}
                  {v.status === 'done' && can('dispatch.manage') && (
                    <Button size="xs" variant="ghost" onClick={() => setDlg({ kind: 'labor', v })}>
                      {t('Sửa giờ công')}
                    </Button>
                  )}
                </div>
                {(v.checkinAt || v.note || v.resultNote || v.cancelReason || v.costs.length > 0) && (
                  <div className="mt-1 space-y-0.5 text-xs text-slate-500">
                    {v.checkinAt && (
                      <div>
                        {t('Bắt đầu {a}', { a: fmtDateTime(v.checkinAt) })}
                        {v.checkoutAt && ` · ${t('Xong {a}', { a: hhmm(v.checkoutAt) })}`}
                        {v.status === 'done' && ` · ${v.staff.map((s) => `${s.name} ${s.minutes}′${s.pay ? ` (${fmtVnd(s.pay)})` : ''}`).join(', ')}`}
                      </div>
                    )}
                    {v.costs.map((c) => (
                      <div key={c.id}>
                        {t(TRIP_COST_LABELS[c.kind])} {fmtVnd(c.amount)}
                        {c.liters > 0 && ` · ${t('{n} lít', { n: c.liters })}`} · {c.paidBy === 'driver' ? t('{name} ứng', { name: c.staffName }) : t('cơ sở trả')}
                        {c.settled && ` · ${t('đã đối soát')}`}
                      </div>
                    ))}
                    {v.note && <div>{v.note}</div>}
                    {v.resultNote && <div className="text-slate-700">{v.resultNote}</div>}
                    {v.cancelReason && (
                      <div>
                        {t('Lý do hủy')}: {v.cancelReason}
                      </div>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {j.laborMinutes > 0 && <p className="mt-2 text-xs text-slate-500">{t('Tổng giờ công trên đơn: {n} phút', { n: j.laborMinutes })}</p>}
      {dlg?.kind === 'new' && <VisitDialog job={j} onClose={() => setDlg(null)} />}
      {dlg?.kind === 'edit' && <VisitDialog job={j} visit={dlg.v} onClose={() => setDlg(null)} />}
      {dlg?.kind === 'cancel' && (
        <TextDialog
          title={t('Hủy chuyến {at}', { at: fmtDateTime(dlg.v.startAt) })}
          label={t('Lý do hủy')}
          danger
          onClose={() => setDlg(null)}
          onOk={async (reason) => {
            if (await run('c', () => api.post<VisitDto>(`/visits/${dlg.v.id}/cancel`, { reason }), t('Đã hủy chuyến'))) {
              await refresh(j.id);
              setDlg(null);
            }
          }}
        />
      )}
      {(dlg?.kind === 'load' || dlg?.kind === 'deliver') && <CountDialog job={j} visit={dlg.v} stage={dlg.kind} onClose={() => setDlg(null)} />}
      {dlg?.kind === 'checkout' && <CheckoutDialog job={j} visit={dlg.v} onClose={() => setDlg(null)} />}
      {dlg?.kind === 'cost' && <CostDialog visit={dlg.v} onClose={() => setDlg(null)} onDone={() => refresh(j.id)} />}
      {dlg?.kind === 'labor' && <LaborDialog visit={dlg.v} onClose={() => setDlg(null)} onDone={() => refresh(j.id)} />}
    </Card>
  );
}

/**
 * Kiểm đếm (BR-39). Bốc lên xe: số món của chuyến này, không vượt số còn lại chưa bốc ở chuyến khác.
 * Giao tới nơi: số món giao, không vượt số đã bốc của chuyến này.
 */
function CountDialog({ job: j, visit: v, stage, onClose }: { job: JobDto; visit: VisitDto; stage: CountStage; onClose: () => void }) {
  const refresh = useRefreshJob();
  const { busy, run } = useAct(REFRESH);
  const trip = new Map(v.items.map((x) => [x.itemId, x]));
  const rows =
    stage === 'load'
      ? j.items.map((it) => {
          const mine = trip.get(it.id)?.loaded ?? 0;
          return { id: it.id, name: it.name, room: it.room, fragile: it.fragile, volumeL: it.volumeL, max: it.qty - (it.loaded - mine) - it.lost, cur: mine };
        })
      : v.items.map((x) => ({ id: x.itemId, name: x.name, room: x.room, fragile: x.fragile, volumeL: x.volumeL, max: x.loaded, cur: x.delivered }));
  const [qty, setQty] = useState<Record<string, number>>(() =>
    Object.fromEntries(rows.map((r) => [r.id, stage === 'load' ? (v.items.length ? r.cur : Math.max(0, r.max)) : r.cur || r.max])),
  );
  const vol = rows.reduce((a, r) => a + (qty[r.id] ?? 0) * r.volumeL, 0);
  const save = async () => {
    const items = rows.filter((r) => r.max > 0 || r.cur > 0).map((r) => ({ itemId: r.id, qty: qty[r.id] ?? 0 }));
    const res = await run('n', () => api.post<VisitResultDto>(`/visits/${v.id}/count`, { stage, items }), t('Đã lưu kiểm đếm'));
    if (!res) return;
    for (const w of res.warnings) toast(w, 'info');
    await refresh(j.id);
    onClose();
  };
  return (
    <Modal
      open
      wide
      onClose={onClose}
      title={stage === 'load' ? t('Đếm bốc lên xe') : t('Đếm giao tới nơi')}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('Đóng')}
          </Button>
          <Button onClick={() => void save()} loading={busy === 'n'}>
            {t('Lưu kiểm đếm')}
          </Button>
        </>
      }
    >
      <p className="mb-2 text-sm text-slate-600">
        {stage === 'load'
          ? t('Ghi số món thực tế đã bốc lên xe ở chuyến này. Món còn lại để chuyến sau.')
          : t('Ghi số món đã giao tới nơi và người nhận đã kiểm. Thiếu so với số đã bốc thì lúc check-out phải ghi lý do.')}
      </p>
      <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
        {rows.map((r) => (
          <div key={r.id} className={cx('flex flex-wrap items-center gap-2 p-2 text-sm', r.max <= 0 && r.cur <= 0 && 'opacity-50')}>
            <span className="min-w-40 flex-1">
              <span className="font-medium">{r.name}</span> {r.fragile && <Badge color="amber">{t('Dễ vỡ')}</Badge>}
              {r.room && <span className="block text-xs text-slate-500">{r.room}</span>}
            </span>
            <span className="text-xs text-slate-500">{stage === 'load' ? t('còn {n}', { n: Math.max(0, r.max) }) : t('đã bốc {n}', { n: r.max })}</span>
            <Input
              className="h-8 w-20"
              type="number"
              min={0}
              max={Math.max(0, r.max)}
              disabled={r.max <= 0 && r.cur <= 0}
              value={qty[r.id] ?? 0}
              onChange={(e) => setQty({ ...qty, [r.id]: Math.max(0, Math.min(Math.max(0, r.max), Math.round(Number(e.target.value) || 0))) })}
            />
          </div>
        ))}
      </div>
      {stage === 'load' && (
        <p className={cx('mt-2 text-right text-sm', v.capacityL && vol > v.capacityL ? 'font-semibold text-red-600' : 'text-slate-600')}>
          {t('Khoảng {m3} m³', { m3: toM3(vol) })}
          {v.capacityL > 0 && ` / ${t('thùng {m3} m³', { m3: toM3(v.capacityL) })}`}
        </p>
      )}
    </Modal>
  );
}

/** Check-out: chuyến chở cần người nhận ở nơi đến, số km; giao thiếu thì phải ghi lý do (BR-39). */
function CheckoutDialog({ job: j, visit: v, onClose }: { job: JobDto; visit: VisitDto; onClose: () => void }) {
  const refresh = useRefreshJob();
  const { busy, run } = useAct(REFRESH);
  const move = needsVehicle(v.kind);
  const loaded = v.items.reduce((a, x) => a + x.loaded, 0);
  const short = v.items.filter((x) => x.delivered < x.loaded);
  const [receiverName, setReceiver] = useState(v.receiverName || j.customerName);
  const [km, setKm] = useState(v.km || j.distanceKm);
  const [shortageReason, setShortage] = useState('');
  const [resultNote, setNote] = useState('');
  const save = async () => {
    const body = move ? { resultNote, receiverName, km, shortageReason } : { resultNote };
    if (await run('o', () => api.post<VisitDto>(`/visits/${v.id}/checkout`, body), t('Đã check-out'))) {
      await refresh(j.id);
      onClose();
    }
  };
  const blocked = move && loaded > 0 && (!receiverName.trim() || (short.length > 0 && !shortageReason.trim()));
  return (
    <Modal
      open
      onClose={onClose}
      title={move ? t('Check-out: xong chuyến chở') : t('Check-out: xong chuyến')}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('Đóng')}
          </Button>
          <Button onClick={() => void save()} loading={busy === 'o'} disabled={blocked}>
            {t('Xác nhận')}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <p className="text-sm text-slate-600">{t('Giờ công tính từ lúc check-in tới bây giờ cho mọi người trong đội.')}</p>
        {move && (
          <>
            {short.length > 0 && (
              <p className="flex items-start gap-1 rounded bg-amber-50 px-3 py-2 text-sm text-amber-800">
                <AlertTriangle size={14} className="mt-0.5 shrink-0" />
                {t('Giao thiếu: {list}. Ghi lý do; món thiếu được ghi là mất, chờ quản lý xử lý bồi thường.', {
                  list: short.map((x) => `${x.name} ${x.delivered}/${x.loaded}`).join(', '),
                })}
              </p>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t('Người nhận ở nơi đến')}>
                <Input value={receiverName} onChange={(e) => setReceiver(e.target.value)} />
              </Field>
              <Field label={t('Số km xe chạy')}>
                <Input type="number" min={0} max={5000} value={km} onChange={(e) => setKm(Math.max(0, Math.min(5000, Math.round(Number(e.target.value) || 0))))} />
              </Field>
            </div>
            {short.length > 0 && (
              <Field label={t('Lý do giao thiếu')}>
                <Input value={shortageReason} onChange={(e) => setShortage(e.target.value)} autoFocus />
              </Field>
            )}
          </>
        )}
        <Field label={t('Kết quả chuyến (không bắt buộc)')}>
          <Input value={resultNote} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}

/** Chi phí chuyến (BR-41): tài xế ứng thì hoàn khi đối soát; cơ sở trả thì ghi chi ngay (cần quyền sổ thu chi). */
function CostDialog({ visit: v, onClose, onDone }: { visit: VisitDto; onClose: () => void; onDone: () => Promise<void> }) {
  const can = useApp((s) => s.can);
  const [kind, setKind] = useState<TripCostKind>('fuel');
  const [amount, setAmount] = useState(0);
  const [liters, setLiters] = useState(0);
  const [paidBy, setPaidBy] = useState<'driver' | 'company'>('driver');
  const [method, setMethod] = useState<'cash' | 'transfer' | 'card'>('cash');
  const [note, setNote] = useState('');
  const [key] = useState(newKey);
  const { busy, run } = useAct(REFRESH);
  const save = async () => {
    const body = { clientKey: key, kind, amount, liters: kind === 'fuel' ? liters : 0, paidBy, method, note };
    if (await run('k', () => api.post<VisitDto>(`/visits/${v.id}/costs`, body), t('Đã ghi chi phí'))) {
      await onDone();
      onClose();
    }
  };
  return (
    <Modal
      open
      onClose={onClose}
      title={t('Chi phí chuyến {code}', { code: v.jobCode })}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('Đóng')}
          </Button>
          <Button onClick={() => void save()} loading={busy === 'k'} disabled={!amount}>
            {t('Ghi chi phí')}
          </Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('Loại chi phí')}>
          <Select value={kind} onChange={(e) => setKind(e.target.value as TripCostKind)}>
            {TRIP_COST_KINDS.map((k) => (
              <option key={k} value={k}>
                {t(TRIP_COST_LABELS[k])}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('Số tiền')}>
          <Input type="number" min={0} step={1000} value={amount || ''} onChange={(e) => setAmount(Math.max(0, Number(e.target.value) || 0))} autoFocus />
        </Field>
        {kind === 'fuel' && (
          <Field label={t('Số lít đổ')}>
            <Input type="number" min={0} max={2000} value={liters || ''} onChange={(e) => setLiters(Math.max(0, Math.round(Number(e.target.value) || 0)))} />
          </Field>
        )}
        <Field label={t('Ai trả')}>
          <Select value={paidBy} onChange={(e) => setPaidBy(e.target.value as 'driver' | 'company')}>
            <option value="driver">{t('Tài xế ứng, hoàn khi đối soát')}</option>
            {can('cash.manage') && <option value="company">{t('Cơ sở trả thẳng')}</option>}
          </Select>
        </Field>
        {paidBy === 'company' && (
          <Field label={t('Hình thức')}>
            <Select value={method} onChange={(e) => setMethod(e.target.value as 'cash' | 'transfer' | 'card')}>
              <option value="cash">{t('Tiền mặt')}</option>
              <option value="transfer">{t('Chuyển khoản')}</option>
              <option value="card">{t('Thẻ')}</option>
            </Select>
          </Field>
        )}
        <Field label={t('Ghi chú')} className="sm:col-span-2">
          <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('Trạm, số hóa đơn…')} />
        </Field>
      </div>
    </Modal>
  );
}

/**
 * Xếp chuyến mới hoặc đổi lịch (BR-30 đến BR-32): chọn loại, giờ, thời lượng; chuyến chở chọn xe và tài xế;
 * đội đi gợi ý người rảnh, đúng kỹ năng và khu vực. Chặn trùng lịch người và xe (tính cả thời gian di chuyển).
 */
export function VisitDialog({
  job,
  visit,
  start,
  staffId,
  onClose,
  onSaved,
}: {
  job: { id: string; code: string; status: JobDto['status'] };
  visit?: VisitDto;
  start?: number;
  staffId?: string;
  onClose: () => void;
  onSaved?: (v: VisitDto) => void;
}) {
  const shop = useQuery({ queryKey: ['shop'], queryFn: () => api.get<ShopDto>('/shop') });
  const staff = useQuery({ queryKey: ['staff'], queryFn: () => api.get<StaffDto[]>('/staff') });
  const refresh = useRefreshJob();
  const { busy, run } = useAct(REFRESH);
  const [key] = useState(newKey);
  const [kind, setKind] = useState<VisitKind>(visit?.kind ?? (['booked', 'moving'].includes(job.status) ? 'move' : 'survey'));
  const [startAt, setStart] = useState<number | null>(visit?.startAt ?? start ?? null);
  const [minutes, setMinutes] = useState<number>(visit ? Math.round((visit.endAt - visit.startAt) / 60_000) : 0);
  const [vehicleId, setVehicle] = useState(visit?.vehicleId ?? '');
  const [driverId, setDriver] = useState(visit?.driverStaffId ?? '');
  const [team, setTeam] = useState<string[]>(visit ? visit.staff.filter((s) => !s.driver).map((s) => s.staffId) : staffId ? [staffId] : []);
  const [note, setNote] = useState(visit?.note ?? '');
  const [reason, setReason] = useState('');
  const move = needsVehicle(kind);
  const dur = minutes || shop.data?.visitMinutes || 240;
  useEffect(() => {
    if (!minutes && shop.data) setMinutes(shop.data.visitMinutes);
  }, [shop.data, minutes]);
  const endAt = startAt ? startAt + dur * 60_000 : null;
  const qs = `jobId=${job.id}&startAt=${startAt}&endAt=${endAt}${visit ? `&excludeVisitId=${visit.id}` : ''}`;
  const sugg = useQuery({ queryKey: ['suggest', job.id, startAt, endAt, visit?.id], queryFn: () => api.get<TechSuggestionDto[]>(`/dispatch/suggest?${qs}`), enabled: !!startAt });
  const cars = useQuery({ queryKey: ['suggest-vehicles', job.id, startAt, endAt, visit?.id], queryFn: () => api.get<VehicleSuggestionDto[]>(`/dispatch/vehicles?${qs}`), enabled: !!startAt && move });
  const toggle = (id: string) => setTeam(team.includes(id) ? team.filter((x) => x !== id) : [...team, id]);
  const byId = new Map((sugg.data ?? []).map((s) => [s.staffId, s]));
  const names = new Map((staff.data ?? []).map((s) => [s.id, s.name]));
  const people = move && driverId ? [driverId, ...team.filter((x) => x !== driverId)] : team;
  const busyPick = people.filter((id) => byId.get(id) && !byId.get(id)!.free);
  const car = (cars.data ?? []).find((c) => c.vehicleId === vehicleId);
  const carBusy = move && car && !car.free;
  const drivers = (sugg.data ?? []).filter((s) => s.isDriver);
  const save = async () => {
    if (!startAt || !endAt) return;
    const body = {
      kind,
      startAt,
      endAt,
      staffIds: people,
      leadStaffId: people[0] ?? null,
      vehicleId: move ? vehicleId || null : null,
      driverStaffId: move ? driverId || null : null,
      note,
    };
    const r = await run('s', () =>
      visit ? api.put<VisitResultDto>(`/visits/${visit.id}`, { ...body, reason }) : api.post<VisitResultDto>(`/jobs/${job.id}/visits`, { clientKey: key, ...body }),
    );
    if (!r) return;
    toast(visit ? t('Đã đổi lịch') : t('Đã xếp chuyến {code}', { code: job.code }));
    for (const w of r.warnings) toast(w, 'info');
    await refresh(job.id);
    onSaved?.(r.visit);
    onClose();
  };
  const missing = !startAt || !people.length || (move && (!vehicleId || !driverId));
  return (
    <Modal
      open
      wide
      onClose={onClose}
      title={visit ? t('Đổi lịch {code}', { code: job.code }) : t('Xếp chuyến {code}', { code: job.code })}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('Đóng')}
          </Button>
          <Button onClick={() => void save()} loading={busy === 's'} disabled={missing || busyPick.length > 0 || !!carBusy || (!!visit && !reason.trim())}>
            {visit ? t('Lưu lịch mới') : t('Xếp chuyến')}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-[11rem_1fr_10rem]">
          <Field label={t('Loại chuyến')}>
            <Select value={kind} onChange={(e) => setKind(e.target.value as VisitKind)} disabled={!!visit}>
              {VISIT_KINDS.map((k) => (
                <option key={k} value={k}>
                  {t(VISIT_KIND_LABELS[k])}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t('Giờ bắt đầu')}>
            <DateTimeInput value={startAt} onChange={setStart} step={15} defaultTime="07:00" />
          </Field>
          <Field label={t('Thời lượng')}>
            <Select value={dur} onChange={(e) => setMinutes(Number(e.target.value))}>
              {[...new Set([...DURATIONS, dur])]
                .sort((a, b) => a - b)
                .map((m) => (
                  <option key={m} value={m}>
                    {durationLabel(m)}
                  </option>
                ))}
            </Select>
          </Field>
        </div>
        {move && startAt && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t('Xe tải')} hint={t('Xe rảnh và đủ chở hết đồ còn lại xếp trước.')}>
              <Select value={vehicleId} onChange={(e) => setVehicle(e.target.value)}>
                <option value="">{t('Chọn xe')}</option>
                {(cars.data ?? []).map((c) => (
                  <option key={c.vehicleId} value={c.vehicleId}>
                    {c.name}
                    {c.plate && ` · ${c.plate}`} · {t('{n} m³', { n: toM3(c.capacityL) })}
                    {!c.free ? ` · ${t('trùng {code} {at}', { code: c.conflict!.jobCode, at: hhmm(c.conflict!.startAt) })}` : c.fits ? '' : ` · ${t('không chở hết một chuyến')}`}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={t('Tài xế')}>
              <Select value={driverId} onChange={(e) => setDriver(e.target.value)}>
                <option value="">{t('Chọn tài xế')}</option>
                {drivers.map((s) => (
                  <option key={s.staffId} value={s.staffId}>
                    {s.name}
                    {!s.free && ` · ${t('trùng {code} {at}', { code: s.conflict!.jobCode, at: hhmm(s.conflict!.startAt) })}`}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
        )}
        {carBusy && car && (
          <p className="flex items-center gap-1 text-sm text-red-600">
            <AlertTriangle size={14} /> {t('{name} đã có chuyến trùng giờ này. Chọn xe khác hoặc giờ khác.', { name: car.name })}
          </p>
        )}
        <Field
          label={move ? t('Đội bốc xếp (tài xế tự vào đội)') : t('Đội đi (người chọn đầu tiên là trưởng đội)')}
          hint={shop.data ? t('Giữa hai chuyến cần ít nhất {n} phút di chuyển.', { n: shop.data.travelBufferMin }) : undefined}
        >
          {!startAt ? (
            <p className="text-sm text-slate-500">{t('Chọn giờ bắt đầu để xem ai rảnh.')}</p>
          ) : (
            <div className="max-h-72 space-y-1 overflow-y-auto">
              {(sugg.data ?? [])
                .filter((s) => !(move && s.staffId === driverId))
                .map((s) => {
                  const on = team.includes(s.staffId);
                  return (
                    <button
                      key={s.staffId}
                      type="button"
                      onClick={() => toggle(s.staffId)}
                      className={cx(
                        'flex w-full flex-wrap items-center gap-2 rounded-lg border px-3 py-2 text-left text-sm',
                        on ? 'border-brand-500 bg-brand-50' : 'border-slate-200 hover:border-brand-300',
                        !s.free && 'opacity-80',
                      )}
                    >
                      <span className={cx('flex h-5 w-5 items-center justify-center rounded border', on ? 'border-brand-600 bg-brand-600 text-white' : 'border-slate-300')}>{on && <Check size={12} />}</span>
                      <span className="font-medium">{s.name}</span>
                      {on && people[0] === s.staffId && <Badge color="violet">{t('Trưởng đội')}</Badge>}
                      {s.isDriver && <Badge color="blue">{t('Tài xế')}</Badge>}
                      {s.free ? <Badge color="green">{t('Rảnh')}</Badge> : <Badge color="red">{t('Trùng {code} {at}', { code: s.conflict!.jobCode, at: hhmm(s.conflict!.startAt) })}</Badge>}
                      {s.skillMatch ? <Badge color="teal">{t('Đúng kỹ năng')}</Badge> : <Badge color="slate">{t('Khác kỹ năng')}</Badge>}
                      {!s.areaMatch && <Badge color="amber">{t('Khác khu vực')}</Badge>}
                      <span className="ml-auto text-xs text-slate-500">{t('{n} chuyến, {m} phút trong ngày', { n: s.visitsThatDay, m: s.minutesThatDay })}</span>
                    </button>
                  );
                })}
              {sugg.data && !sugg.data.length && <p className="text-sm text-slate-500">{t('Chưa có người đi chuyến. Thêm ở màn Nhân viên.')}</p>}
            </div>
          )}
        </Field>
        {busyPick.length > 0 && (
          <p className="flex items-center gap-1 text-sm text-red-600">
            <AlertTriangle size={14} /> {t('{names} đã có lịch trùng giờ này. Chọn giờ khác hoặc người khác.', { names: busyPick.map((id) => names.get(id) ?? '').join(', ') })}
          </p>
        )}
        <Field label={t('Ghi chú cho đội')}>
          <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('Mang xe đẩy, chăn bọc, gọi khách trước 30 phút…')} />
        </Field>
        {visit && (
          <Field label={t('Lý do đổi lịch')}>
            <Input value={reason} onChange={(e) => setReason(e.target.value)} />
          </Field>
        )}
      </div>
    </Modal>
  );
}

function LaborDialog({ visit: v, onClose, onDone }: { visit: VisitDto; onClose: () => void; onDone: () => Promise<void> }) {
  const [staffId, setStaff] = useState(v.staff[0]?.staffId ?? '');
  const cur = v.staff.find((s) => s.staffId === staffId);
  const [minutes, setMinutes] = useState(cur?.minutes ?? 0);
  const [reason, setReason] = useState('');
  const { busy, run } = useAct(REFRESH);
  return (
    <Modal
      open
      onClose={onClose}
      title={t('Sửa giờ công')}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('Đóng')}
          </Button>
          <Button
            loading={busy === 'l'}
            disabled={!reason.trim()}
            onClick={async () => {
              if (await run('l', () => api.post<VisitDto>(`/visits/${v.id}/labor`, { staffId, minutes, reason }), t('Đã lưu'))) {
                await onDone();
                onClose();
              }
            }}
          >
            {t('Lưu')}
          </Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('Người đi chuyến')}>
          <Select
            value={staffId}
            onChange={(e) => {
              setStaff(e.target.value);
              setMinutes(v.staff.find((s) => s.staffId === e.target.value)?.minutes ?? 0);
            }}
          >
            {v.staff.map((s) => (
              <option key={s.staffId} value={s.staffId}>
                {s.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('Số phút công')} hint={cur ? t('Đang ghi {n} phút', { n: cur.minutes }) : undefined}>
          <Input type="number" min={0} max={1440} value={minutes} onChange={(e) => setMinutes(Math.max(0, Math.min(1440, Number(e.target.value) || 0)))} />
        </Field>
        <Field label={t('Lý do sửa')} className="sm:col-span-2">
          <Input value={reason} onChange={(e) => setReason(e.target.value)} autoFocus />
        </Field>
      </div>
    </Modal>
  );
}

export function TextDialog({
  title,
  label,
  hint,
  optional,
  danger,
  onClose,
  onOk,
}: {
  title: string;
  label: string;
  hint?: string;
  optional?: boolean;
  danger?: boolean;
  onClose: () => void;
  onOk: (text: string) => Promise<void>;
}) {
  const [r, setR] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Modal
      open
      onClose={onClose}
      title={title}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('Đóng')}
          </Button>
          <Button
            variant={danger ? 'danger' : 'primary'}
            loading={busy}
            disabled={!optional && !r.trim()}
            onClick={async () => {
              setBusy(true);
              await onOk(r.trim());
              setBusy(false);
            }}
          >
            {t('Xác nhận')}
          </Button>
        </>
      }
    >
      {hint && <p className="mb-3 text-sm text-slate-600">{hint}</p>}
      <Field label={label}>
        <Input value={r} onChange={(e) => setR(e.target.value)} autoFocus />
      </Field>
    </Modal>
  );
}

/** Dòng lộ trình ngắn có biểu tượng. */
export function AddressLine({ address, area }: { address: string; area?: string }) {
  return (
    <span className="flex items-start gap-1">
      <MapPin size={13} className="mt-0.5 shrink-0" />
      <span>{[address, area].filter(Boolean).join(' · ')}</span>
    </span>
  );
}
