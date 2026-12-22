// SPDX-License-Identifier: GPL-3.0-or-later
// Chi tiết một đơn chuyển nhà: khách, lộ trình (tầng, thang máy, km); danh sách đồ và số đã bốc / đã giao; chuyến, xe, đội;
// báo giá và duyệt; phát sinh; hỏng, mất, bồi thường; vật tư đóng gói; tiền; ảnh; lịch sử.
// Nút thao tác theo trạng thái và quyền. Lưu xong cập nhật ngay dữ liệu đơn trả về từ máy chủ.
import { useMemo, useState, type ReactNode } from 'react';
import { useNavigate, useParams } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Camera, PackageMinus, PackagePlus, Pencil, Printer, Sparkles } from 'lucide-react';
import {
  APPROVAL_CHANNEL_LABELS,
  APPROVAL_CHANNELS,
  CLAIM_KIND_LABELS,
  CLAIM_KINDS,
  CLAIM_STATE_LABELS,
  JOB_STATUS_LABELS,
  PAY_METHOD_LABELS,
  PAY_METHODS,
  PHOTO_KIND_LABELS,
  PHOTO_KINDS,
  PRIORITIES,
  PRIORITY_LABELS,
  QUOTABLE,
  SURCHARGEABLE,
  SURCHARGE_KIND_LABELS,
  SURCHARGE_KINDS,
  SURCHARGE_UNIT,
  isFinal,
  suggestQuantities,
  toM3,
  type ApprovalChannel,
  type ClaimDto,
  type ClaimKind,
  type JobDto,
  type JobEventKind,
  type JobLineDto,
  type JobStatus,
  type NamedDto,
  type PartDto,
  type PayMethod,
  type PhotoKind,
  type Priority,
  type ServiceDto,
  type ServiceUnit,
  type ShopDto,
  type StaffDto,
  type SurchargeKind,
  type VehicleDto,
} from '@moving/shared';
import { api } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { fmtDateTime, fmtVnd } from '../lib/format.ts';
import { useApp } from '../lib/store.ts';
import { useAct } from '../lib/act.ts';
import { newKey } from '../lib/live.ts';
import { printJob } from '../lib/print.ts';
import { shrinkImage } from '../lib/image.ts';
import { QrImage } from '../components/QrImage.tsx';
import { PriorityBadge, StatusBadge, floorText, routeName } from '../components/JobBits.tsx';
import { VisitsCard } from '../components/Visits.tsx';
import { ItemsEditor, fromDto, toInput, type ItemDraft } from '../components/ItemsEditor.tsx';
import { FloorField } from './JobNew.tsx';
import { Badge, Button, Card, DateTimeInput, Field, Input, Loading, Modal, Select, Textarea, cx } from '../components/ui.tsx';

const EVENT_LABELS: Record<JobEventKind, string> = {
  create: 'Nhận yêu cầu',
  status: 'Đổi trạng thái',
  quote: 'Báo giá',
  approve: 'Khách duyệt',
  assign: 'Đổi trưởng đội',
  visit: 'Chuyến',
  checkin: 'Check-in',
  checkout: 'Check-out',
  issue: 'Xuất vật tư',
  return: 'Hoàn kho',
  payment: 'Thu tiền',
  refund: 'Hoàn tiền',
  accept: 'Bàn giao',
  cancel: 'Hủy đơn',
  edit: 'Sửa thông tin',
  note: 'Ghi chú',
  photo: 'Thêm ảnh',
  count: 'Kiểm đếm',
  surcharge: 'Phát sinh',
  claim: 'Hỏng, mất',
  items: 'Danh sách đồ',
  cost: 'Chi phí chuyến',
};
const LINE_STATE: Record<JobLineDto['state'], { label: string; color: string }> = {
  pending: { label: 'Chờ duyệt', color: 'amber' },
  approved: { label: 'Đã duyệt', color: 'emerald' },
  declined: { label: 'Từ chối', color: 'red' },
};
const CLAIM_COLORS: Record<ClaimDto['state'], string> = { open: 'amber', accepted: 'emerald', rejected: 'slate' };
/** Danh sách đồ sửa tự do tới lúc khách chốt; sau đó phải ghi lý do (BR-38). */
const EARLY: JobStatus[] = ['new', 'scheduled', 'surveying', 'quoted'];

type Dialog = 'quote' | 'approve' | 'accept' | 'cancel' | 'refund' | 'pay' | 'edit' | 'notMoved' | 'items' | 'surcharge' | 'claim' | null;

export default function JobDetail() {
  const { id = '' } = useParams();
  const nav = useNavigate();
  const qc = useQueryClient();
  const can = useApp((s) => s.can);
  const q = useQuery({ queryKey: ['job', id], queryFn: () => api.get<JobDto>(`/jobs/${id}`) });
  const staff = useQuery({ queryKey: ['staff'], queryFn: () => api.get<StaffDto[]>('/staff') });
  const { busy, run } = useAct([['jobs'], ['job-counts'], ['parts'], ['schedule']]);
  const [dlg, setDlg] = useState<Dialog>(null);
  const [note, setNote] = useState('');
  if (q.isError) return <div className="p-6 text-slate-500">{t('Không tìm thấy đơn')}</div>;
  if (!q.data) return <Loading />;
  const j = q.data;
  const set = (r: JobDto | undefined) => {
    if (!r) return;
    qc.setQueryData(['job', id], r);
    void qc.invalidateQueries({ queryKey: ['visits', id] });
  };
  const act = async (name: string, fn: () => Promise<JobDto>, ok?: string) => set(await run(name, fn, ok));
  const status = (to: JobStatus, extra: Record<string, unknown> = {}) =>
    act(to, () => api.post<JobDto>(`/jobs/${id}/status`, { from: j.status, to, ...extra }), t('Đã chuyển sang {s}', { s: t(JOB_STATUS_LABELS[to]) }));
  const techs = (staff.data ?? []).filter((s) => s.isTech && s.active);
  const open = !isFinal(j.status);
  const work = can('job.work');
  const st = j.status;

  // Nút bước tiếp theo theo trạng thái (bảng chuyển ở docs/02-dac-ta.md mục 3)
  const next: ReactNode[] = [];
  const B = (k: string, label: string, onClick: () => void, variant: 'primary' | 'outline' | 'danger' = 'primary') => (
    <Button key={k} variant={variant} onClick={onClick} loading={busy === k}>
      {label}
    </Button>
  );
  if (work && st === 'scheduled') next.push(B('surveying', t('Bắt đầu khảo sát'), () => void status('surveying'), 'outline'));
  if (work && QUOTABLE.includes(st))
    next.push(
      B(
        'quote',
        ['new', 'scheduled', 'surveying'].includes(st) ? t('Lập báo giá') : st === 'quoted' ? t('Sửa báo giá') : t('Báo giá bổ sung'),
        () => setDlg('quote'),
        st === 'surveying' ? 'primary' : 'outline',
      ),
    );
  if (can('job.approve') && st === 'quoted') next.push(B('approve', t('Ghi nhận khách duyệt'), () => setDlg('approve')));
  if (can('job.approve') && SURCHARGEABLE.includes(st)) next.push(B('surcharge', t('Ghi phát sinh'), () => setDlg('surcharge'), 'outline'));
  if (work && st === 'moving') next.push(B('ready', t('Đã giao đủ, chờ bàn giao'), () => void status('ready'), 'outline'));
  if (can('job.accept') && st === 'ready') next.push(B('accept', t('Bàn giao, thu tiền'), () => setDlg('accept')));
  if (work && st === 'ready' && j.result !== 'not_moved') next.push(B('moving', t('Mở lại để chở tiếp'), () => void status('moving'), 'outline'));
  if (work && ['surveying', 'booked'].includes(st)) next.push(B('notMoved', t('Khách thôi chuyển'), () => setDlg('notMoved'), 'outline'));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <button className="mb-1 flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800" onClick={() => nav(-1)}>
            <ArrowLeft size={14} /> {t('Đơn chuyển nhà')}
          </button>
          <h1 className="flex flex-wrap items-center gap-2 text-2xl font-bold text-slate-900">
            {j.code} <StatusBadge status={j.status} result={j.result} />
            <PriorityBadge priority={j.priority} />
            {j.late && <Badge color="red">{t('Trễ hẹn')}</Badge>}
          </h1>
          <div className="mt-1 text-sm text-slate-500">
            {routeName(j)} · {j.customerName} {j.customerPhone} · {t('Nhận lúc {at}', { at: fmtDateTime(j.createdAt) })}
            {j.createdBy && ` · ${j.createdBy}`}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => void printJob(j.id, 'receipt')}>
            <Printer size={14} /> {t('Phiếu nhận')}
          </Button>
          {j.lines.length > 0 && (
            <Button variant="outline" size="sm" onClick={() => void printJob(j.id, 'quote')}>
              <Printer size={14} /> {t('Báo giá')}
            </Button>
          )}
          {j.status === 'done' && (
            <Button variant="outline" size="sm" onClick={() => void printJob(j.id, 'acceptance')}>
              <Printer size={14} /> {t('Biên bản bàn giao')}
            </Button>
          )}
        </div>
      </div>

      {(next.length > 0 || open) && (
        <Card>
          <div data-tour="job-actions" className="flex flex-wrap items-center gap-2">
            {next}
            <span className="flex-1" />
            {work && j.items.length > 0 && (
              <Button variant="ghost" size="sm" onClick={() => setDlg('claim')}>
                {t('Ghi hỏng, mất')}
              </Button>
            )}
            {open && can('job.accept') && (
              <Button variant="ghost" size="sm" onClick={() => setDlg('pay')}>
                {t('Thu cọc')}
              </Button>
            )}
            {open && can('job.create') && (
              <Button variant="ghost" size="sm" onClick={() => setDlg('edit')}>
                {t('Sửa thông tin')}
              </Button>
            )}
            {open && can('job.cancel') && (
              <Button variant="ghost" size="sm" className="text-red-600" onClick={() => setDlg('cancel')}>
                {t('Hủy đơn')}
              </Button>
            )}
          </div>
        </Card>
      )}
      {j.status === 'done' && (
        <Card>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-slate-600">{t('Đã bàn giao cho {name} lúc {at}', { name: j.signerName, at: fmtDateTime(j.doneAt) })}</span>
            <span className="flex-1" />
            {can('job.work') && j.items.length > 0 && (
              <Button variant="outline" size="sm" onClick={() => setDlg('claim')}>
                {t('Khách báo hỏng, mất')}
              </Button>
            )}
            {can('job.cancel') && j.paid > 0 && (
              <Button variant="ghost" size="sm" onClick={() => setDlg('refund')}>
                {t('Hoàn tiền')}
              </Button>
            )}
          </div>
        </Card>
      )}
      {j.status === 'cancelled' && j.cancelReason && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-800">
          {t('Đã hủy')}: {j.cancelReason}
        </div>
      )}

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        <div className="space-y-4">
          <Card title={t('Khách, lộ trình')}>
            <dl className="grid grid-cols-[8rem_1fr] gap-x-3 gap-y-1.5 text-sm">
              <Info k={t('Khách')} v={`${j.customerName} · ${j.customerPhone}`} />
              <Info k={t('Địa chỉ đi')} v={`${j.address} · ${floorText(j.fromFloor, j.fromElevator)}`} />
              <Info k={t('Địa chỉ đến')} v={`${j.toAddress} · ${floorText(j.toFloor, j.toElevator)}`} />
              <Info k={t('Quãng đường')} v={j.distanceKm ? t('{n} km', { n: j.distanceKm }) : '—'} />
              <Info k={t('Khu vực')} v={j.areaName || '—'} />
              {j.accessNote && <Info k={t('Lối vào, đỗ xe')} v={j.accessNote} />}
              <Info k={t('Yêu cầu')} v={j.issue || '—'} />
              <Info k={t('Kỹ năng cần')} v={j.skillName || '—'} />
              {j.requestedAt && <Info k={t('Khách muốn chuyển')} v={fmtDateTime(j.requestedAt)} />}
              {j.intakeNote && <Info k={t('Ghi chú nhận')} v={j.intakeNote} />}
              {j.estimate > 0 && <Info k={t('Dự kiến')} v={fmtVnd(j.estimate)} />}
              {j.responseMinutes !== null && <Info k={t('Phản hồi')} v={t('{n} phút từ lúc nhận tới chuyến đầu tiên', { n: j.responseMinutes })} />}
              <Info
                k={t('Trưởng đội')}
                v={
                  can('job.assign') && open ? (
                    <Select
                      className="h-8 max-w-56"
                      value={j.techStaffId ?? ''}
                      onChange={(e) => e.target.value && void act('assign', () => api.post<JobDto>(`/jobs/${id}/assign`, { techStaffId: e.target.value }), t('Đã đổi trưởng đội'))}
                    >
                      <option value="">{t('Chưa phân')}</option>
                      {techs.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </Select>
                  ) : (
                    j.techName || '—'
                  )
                }
              />
            </dl>
          </Card>
          <div data-tour="job-visits">
            <VisitsCard job={j} />
          </div>
          <Photos job={j} onChange={set} />
        </div>

        <div className="space-y-4">
          <Items job={j} onEdit={() => setDlg('items')} />
          <Lines job={j} onChange={set} />
          {j.claims.length > 0 && <Claims job={j} onChange={set} />}
          <Money job={j} />
          <Card title={t('Lịch sử đơn')}>
            <ol className="space-y-2 text-sm">
              {[...j.events].reverse().map((e) => (
                <li key={e.id} className="flex gap-3">
                  <span className="w-32 shrink-0 text-xs text-slate-500">{fmtDateTime(e.at)}</span>
                  <span className="min-w-0 flex-1">
                    <b className="font-semibold">{t(EVENT_LABELS[e.kind] ?? e.kind)}</b>
                    {e.fromStatus && e.toStatus && e.fromStatus !== e.toStatus && (
                      <span className="text-slate-500">
                        {' '}
                        · {t(JOB_STATUS_LABELS[e.fromStatus])} → {t(JOB_STATUS_LABELS[e.toStatus])}
                      </span>
                    )}
                    {e.note && <span className="block text-slate-600">{e.note}</span>}
                  </span>
                  <span className="shrink-0 text-xs text-slate-400">{e.by}</span>
                </li>
              ))}
            </ol>
            <div className="mt-3 flex gap-2">
              <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('Thêm ghi chú (khách gọi, đổi ngày…)')} className="h-9" />
              <Button
                size="sm"
                disabled={!note.trim()}
                loading={busy === 'note'}
                onClick={async () => {
                  const r = await run('note', () => api.post<JobDto>(`/jobs/${id}/notes`, { note }));
                  if (r) {
                    set(r);
                    setNote('');
                  }
                }}
              >
                {t('Ghi')}
              </Button>
            </div>
          </Card>
        </div>
      </div>

      {dlg === 'quote' && <QuoteDialog job={j} onClose={() => setDlg(null)} onDone={set} />}
      {dlg === 'approve' && <ApproveDialog job={j} onClose={() => setDlg(null)} onDone={set} />}
      {dlg === 'accept' && <AcceptDialog job={j} onClose={() => setDlg(null)} onDone={set} />}
      {dlg === 'pay' && <PayDialog job={j} refund={false} onClose={() => setDlg(null)} onDone={set} />}
      {dlg === 'refund' && <PayDialog job={j} refund onClose={() => setDlg(null)} onDone={set} />}
      {dlg === 'cancel' && <CancelDialog job={j} onClose={() => setDlg(null)} onDone={set} />}
      {dlg === 'edit' && <EditDialog job={j} onClose={() => setDlg(null)} onDone={set} />}
      {dlg === 'items' && <ItemsDialog job={j} onClose={() => setDlg(null)} onDone={set} />}
      {dlg === 'surcharge' && <SurchargeDialog job={j} onClose={() => setDlg(null)} onDone={set} />}
      {dlg === 'claim' && <ClaimDialog job={j} onClose={() => setDlg(null)} onDone={set} />}
      {dlg === 'notMoved' && (
        <ReasonDialog
          title={t('Khách thôi chuyển')}
          hint={t('Đơn chuyển sang Chờ bàn giao, khách trả phí khảo sát {fee}. Vật tư đã xuất phải hoàn kho trước.', { fee: fmtVnd(j.inspectionFee) })}
          onClose={() => setDlg(null)}
          onOk={async (reason) => {
            await status('ready', { notRepaired: true, note: reason });
            setDlg(null);
          }}
        />
      )}
    </div>
  );
}

const Info = ({ k, v }: { k: string; v: ReactNode }) => (
  <>
    <dt className="text-slate-500">{k}</dt>
    <dd className="min-w-0 break-words">{v}</dd>
  </>
);

// ---------- danh sách đồ (BR-38) và số đã bốc / đã giao (BR-39)
function Items({ job: j, onEdit }: { job: JobDto; onEdit: () => void }) {
  const can = useApp((s) => s.can);
  const total = j.items.reduce((a, x) => a + x.qty, 0);
  const loaded = j.items.reduce((a, x) => a + x.loaded, 0);
  const delivered = j.items.reduce((a, x) => a + x.delivered, 0);
  return (
    <Card
      title={t('Danh sách đồ')}
      actions={
        <span className="flex items-center gap-2">
          <span className="text-xs text-slate-500">{t('{n} món, khoảng {m3} m³', { n: total, m3: toM3(j.volumeL) })}</span>
          {can('job.create') && !isFinal(j.status) && (
            <Button size="xs" variant="outline" onClick={onEdit}>
              <Pencil size={12} /> {t('Sửa')}
            </Button>
          )}
        </span>
      }
    >
      {j.items.length === 0 ? (
        <p className="text-sm text-slate-500">{t('Chưa có danh sách đồ. Khảo sát xong thì ghi từng món để gợi ý xe, nhân công và kiểm đếm khi bốc, khi giao.')}</p>
      ) : (
        <>
          {loaded > 0 && (
            <div className="mb-2 flex flex-wrap gap-3 text-xs text-slate-600">
              <span>{t('Đã bốc {a}/{b}', { a: loaded, b: total })}</span>
              <span>{t('Đã giao {a}/{b}', { a: delivered, b: total })}</span>
            </div>
          )}
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-slate-500">
                <tr>
                  <th className="py-1 pr-2 font-medium">{t('Món đồ')}</th>
                  <th className="py-1 pr-2 text-right font-medium">{t('SL')}</th>
                  <th className="py-1 pr-2 text-right font-medium">{t('Lít')}</th>
                  <th className="py-1 pr-2 text-right font-medium">{t('Bốc')}</th>
                  <th className="py-1 text-right font-medium">{t('Giao')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {j.items.map((x) => (
                  <tr key={x.id}>
                    <td className="py-1.5 pr-2">
                      <div className="font-medium">
                        {x.name} {x.fragile && <Badge color="amber">{t('Dễ vỡ')}</Badge>} {x.disassembly && <Badge color="blue">{t('Tháo lắp')}</Badge>}{' '}
                        {x.damaged > 0 && <Badge color="red">{t('Hỏng {n}', { n: x.damaged })}</Badge>} {x.lost > 0 && <Badge color="red">{t('Mất {n}', { n: x.lost })}</Badge>}
                      </div>
                      {(x.room || x.declaredValue > 0) && (
                        <div className="text-xs text-slate-500">{[x.room, x.declaredValue > 0 ? t('Giá trị khai {n}', { n: fmtVnd(x.declaredValue) }) : ''].filter(Boolean).join(' · ')}</div>
                      )}
                    </td>
                    <td className="py-1.5 pr-2 text-right">{x.qty}</td>
                    <td className="py-1.5 pr-2 text-right text-slate-500">{x.volumeL * x.qty}</td>
                    <td className={cx('py-1.5 pr-2 text-right', x.loaded > 0 && x.loaded < x.qty && 'text-amber-700')}>{x.loaded}</td>
                    <td className={cx('py-1.5 text-right font-semibold', x.delivered === x.qty ? 'text-emerald-700' : x.loaded > x.delivered ? 'text-amber-700' : '')}>{x.delivered}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </Card>
  );
}

// ---------- hạng mục báo giá, vật tư
function Lines({ job: j, onChange }: { job: JobDto; onChange: (r: JobDto | undefined) => void }) {
  const can = useApp((s) => s.can);
  const { busy, run } = useAct();
  const [ret, setRet] = useState<JobLineDto | null>(null);
  const issueOk = can('part.issue') && ['booked', 'moving', 'ready'].includes(j.status);
  const issue = async (l: JobLineDto) => onChange(await run(`i${l.id}`, () => api.post<JobDto>(`/jobs/${j.id}/issue`, { clientKey: newKey(), lineId: l.id, qty: l.qty - l.issuedQty }), t('Đã xuất kho')));
  const rounds = [...new Set(j.lines.map((l) => l.round))];
  return (
    <Card title={t('Báo giá, vật tư')} actions={j.quoteRound > 0 && <span className="text-xs text-slate-500">{t('Lần báo giá: {n}', { n: j.quoteRound })}</span>}>
      {j.diagnosis && (
        <p className="mb-3 text-sm">
          <b className="font-semibold">{t('Kết quả khảo sát')}:</b> {j.diagnosis}
        </p>
      )}
      {j.lines.length === 0 ? (
        <p className="text-sm text-slate-500">{t('Chưa có báo giá. Khảo sát xong thì lập báo giá xe, nhân công, tầng, km và vật tư đóng gói cho khách duyệt.')}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-slate-500">
                <th className="py-1 pr-2">{t('Hạng mục')}</th>
                <th className="py-1 pr-2 text-right">{t('SL')}</th>
                <th className="py-1 pr-2 text-right">{t('Thành tiền')}</th>
                <th className="py-1 pr-2">{t('Trạng thái')}</th>
                <th className="py-1" />
              </tr>
            </thead>
            {rounds.map((r) => (
              <tbody key={r} className="border-t border-slate-100">
                {rounds.length > 1 && (
                  <tr>
                    <td colSpan={5} className="pt-2 text-xs font-semibold text-slate-400">
                      {r === 1 ? t('Báo giá đầu') : t('Bổ sung lần {n}', { n: r })}
                    </td>
                  </tr>
                )}
                {j.lines
                  .filter((l) => l.round === r)
                  .map((l) => (
                    <tr key={l.id} className={cx('align-top', l.state === 'declined' && 'text-slate-400')}>
                      <td className="py-1.5 pr-2">
                        <div className={cx('font-medium', l.state === 'declined' && 'line-through')}>
                          {l.name} {l.surcharge && <Badge color="violet">{t('Phát sinh')}</Badge>}
                        </div>
                        <div className="text-xs text-slate-500">
                          {l.kind === 'part' ? t('Vật tư đóng gói') : t('Dịch vụ')}
                          {l.staffName && ` · ${l.staffName}`}
                          {l.kind === 'part' && l.state === 'approved' && ` · ${t('Đã xuất {a}/{b}', { a: l.issuedQty, b: l.qty })}`}
                        </div>
                      </td>
                      <td className="py-1.5 pr-2 text-right">{l.qty}</td>
                      <td className="py-1.5 pr-2 text-right font-semibold">{fmtVnd(l.amount)}</td>
                      <td className="py-1.5 pr-2">
                        <Badge color={LINE_STATE[l.state].color}>{t(LINE_STATE[l.state].label)}</Badge>
                      </td>
                      <td className="py-1.5 text-right whitespace-nowrap">
                        {issueOk && l.kind === 'part' && l.state === 'approved' && l.issuedQty < l.qty && (
                          <Button size="xs" onClick={() => void issue(l)} loading={busy === `i${l.id}`}>
                            <PackageMinus size={12} /> {t('Xuất kho')}
                          </Button>
                        )}
                        {can('part.issue') && !isFinal(j.status) && l.kind === 'part' && l.issuedQty > 0 && (
                          <Button size="xs" variant="ghost" onClick={() => setRet(l)}>
                            <PackagePlus size={12} /> {t('Hoàn kho')}
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
              </tbody>
            ))}
          </table>
        </div>
      )}
      {ret && (
        <ReasonDialog
          title={t('Hoàn kho {name}', { name: ret.name })}
          hint={t('Hoàn toàn bộ {n} đã xuất về kho.', { n: ret.issuedQty })}
          onClose={() => setRet(null)}
          onOk={async (reason) => {
            onChange(await run('ret', () => api.post<JobDto>(`/jobs/${j.id}/return`, { lineId: ret.id, qty: ret.issuedQty, reason }), t('Đã hoàn kho')));
            setRet(null);
          }}
        />
      )}
    </Card>
  );
}

// ---------- hỏng, mất, bồi thường (BR-40)
function Claims({ job: j, onChange }: { job: JobDto; onChange: (r: JobDto | undefined) => void }) {
  const can = useApp((s) => s.can);
  const [decide, setDecide] = useState<{ c: ClaimDto; accept: boolean } | null>(null);
  return (
    <Card title={t('Hỏng, mất, bồi thường')}>
      <ul className="divide-y divide-slate-100 text-sm">
        {j.claims.map((c) => (
          <li key={c.id} className="flex flex-wrap items-start gap-2 py-2">
            <div className="min-w-0 flex-1">
              <div className="font-medium">
                <Badge color={c.kind === 'loss' ? 'red' : 'amber'}>{t(CLAIM_KIND_LABELS[c.kind])}</Badge> {c.itemName || t('(không gắn món)')} × {c.qty}{' '}
                <Badge color={CLAIM_COLORS[c.state]}>{t(CLAIM_STATE_LABELS[c.state])}</Badge>
              </div>
              <div className="text-slate-600">{c.description}</div>
              <div className="text-xs text-slate-500">
                {fmtDateTime(c.at)}
                {c.by && ` · ${c.by}`}
                {c.requested > 0 && ` · ${t('Khách đề nghị {n}', { n: fmtVnd(c.requested) })}`}
              </div>
              {c.state !== 'open' && (
                <div className="text-xs text-slate-600">
                  {c.state === 'accepted' && `${t('Bồi thường {n}', { n: fmtVnd(c.amount) })}`}
                  {c.deductAmount > 0 && ` · ${t('Trừ tiền công {name} {n}', { name: c.responsibleName, n: fmtVnd(c.deductAmount) })}`}
                  {c.reason && ` · ${c.reason}`}
                </div>
              )}
            </div>
            {c.state === 'open' && can('job.price') && j.status !== 'cancelled' && (
              <span className="flex gap-1">
                <Button size="xs" onClick={() => setDecide({ c, accept: true })}>
                  {t('Bồi thường')}
                </Button>
                <Button size="xs" variant="ghost" onClick={() => setDecide({ c, accept: false })}>
                  {t('Từ chối')}
                </Button>
              </span>
            )}
          </li>
        ))}
      </ul>
      {decide && <DecideDialog job={j} claim={decide.c} accept={decide.accept} onClose={() => setDecide(null)} onDone={onChange} />}
    </Card>
  );
}

// ---------- tiền
function Money({ job: j }: { job: JobDto }) {
  return (
    <Card title={t('Tiền')}>
      <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
        <Stat k={t('Đã duyệt')} v={fmtVnd(j.approvedAmount)} />
        <Stat k={j.compensation > 0 ? t('Giảm giá, bồi thường') : t('Giảm giá')} v={fmtVnd(j.discount + j.compensation)} hint={j.discountReason} />
        <Stat k={j.approvedAmount ? t('Phải trả') : t('Phí khảo sát')} v={fmtVnd(j.due)} strong />
        <Stat k={j.balance >= 0 ? t('Còn lại') : t('Trả lại khách')} v={fmtVnd(Math.abs(j.balance))} strong />
      </div>
      {j.pendingAmount > 0 && <p className="mt-2 text-sm text-amber-700">{t('Đang chờ khách duyệt: {n}', { n: fmtVnd(j.pendingAmount) })}</p>}
      {j.depositRequired > 0 && j.paid < j.depositRequired && (
        <p className="mt-2 text-sm text-amber-700">{t('Cần cọc tối thiểu {n} trước khi xếp chuyến chở, đã thu {p}.', { n: fmtVnd(j.depositRequired), p: fmtVnd(j.paid) })}</p>
      )}
      {j.payments.length > 0 && (
        <ul className="mt-3 divide-y divide-slate-100 text-sm">
          {j.payments.map((p) => (
            <li key={p.id} className="flex gap-3 py-1.5">
              <span className="w-32 text-xs text-slate-500">{fmtDateTime(p.at)}</span>
              <span className="flex-1">
                {p.kind === 'refund' ? t('Hoàn tiền') : p.kind === 'deposit' ? t('Đặt cọc') : t('Thu khi bàn giao')} · {t(PAY_METHOD_LABELS[p.method])}
                {p.collectorStaffId && (
                  <span className={p.remittedAt ? 'text-slate-500' : 'text-amber-700'}>
                    {' '}
                    · {p.remittedAt ? t('{name} đã nộp', { name: p.collectorName }) : t('{name} đang giữ', { name: p.collectorName })}
                  </span>
                )}
                {p.note && <span className="text-slate-500"> · {p.note}</span>}
              </span>
              <span className={cx('font-semibold', p.kind === 'refund' && 'text-red-600')}>
                {p.kind === 'refund' ? '−' : '+'}
                {fmtVnd(p.amount)}
              </span>
            </li>
          ))}
        </ul>
      )}
      {j.tripCosts > 0 && <p className="mt-2 text-xs text-slate-500">{t('Chi phí chuyến đã ghi (nhiên liệu, phí đường, gửi xe): {n}', { n: fmtVnd(j.tripCosts) })}</p>}
    </Card>
  );
}
const Stat = ({ k, v, strong, hint }: { k: string; v: string; strong?: boolean; hint?: string }) => (
  <div className="rounded-lg bg-slate-50 p-2" title={hint}>
    <div className="text-xs text-slate-500">{k}</div>
    <div className={strong ? 'font-bold' : 'font-semibold'}>{v}</div>
  </div>
);

// ---------- ảnh
function Photos({ job: j, onChange }: { job: JobDto; onChange: (r: JobDto | undefined) => void }) {
  const { busy, run } = useAct();
  const [view, setView] = useState<string | null>(null);
  const defKind: PhotoKind = ['new', 'scheduled', 'surveying', 'quoted'].includes(j.status) ? 'survey' : ['ready', 'done'].includes(j.status) ? 'delivered' : 'loading';
  const [kind, setKind] = useState<PhotoKind>(defKind);
  const add = async (files: FileList | null) => {
    for (const f of [...(files ?? [])]) {
      const dataUrl = await shrinkImage(f);
      onChange(await run('photo', () => api.post<JobDto>(`/jobs/${j.id}/photos`, { kind, dataUrl })));
    }
  };
  return (
    <Card
      title={t('Ảnh khảo sát, bốc xếp, giao')}
      actions={
        j.status !== 'cancelled' &&
        j.photos.length < 20 && (
          <span className="flex items-center gap-2">
            <Select className="h-8 w-36" value={kind} onChange={(e) => setKind(e.target.value as PhotoKind)}>
              {PHOTO_KINDS.map((k) => (
                <option key={k} value={k}>
                  {t(PHOTO_KIND_LABELS[k])}
                </option>
              ))}
            </Select>
            <label className={cx('inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-sm font-semibold hover:bg-slate-50', busy && 'opacity-50')}>
              <Camera size={14} /> {t('Thêm ảnh')}
              <input type="file" accept="image/*" capture="environment" multiple className="hidden" onChange={(e) => void add(e.target.files)} />
            </label>
          </span>
        )
      }
    >
      {j.photos.length === 0 ? (
        <p className="text-sm text-slate-500">{t('Chụp hiện trạng đồ trước khi bốc và lúc giao để làm bằng chứng khi khách báo hỏng, mất.')}</p>
      ) : (
        <div className="grid grid-cols-4 gap-2">
          {j.photos.map((p) => (
            <button key={p.id} className="relative aspect-square overflow-hidden rounded-lg border border-slate-200" onClick={() => setView(p.id)}>
              <img src={`/api/v1/jobs/${j.id}/photos/${p.id}`} alt={p.caption} className="h-full w-full object-cover" loading="lazy" />
              <span className="absolute inset-x-0 bottom-0 bg-black/50 px-1 text-[10px] text-white">{t(PHOTO_KIND_LABELS[p.kind])}</span>
            </button>
          ))}
        </div>
      )}
      {view && (
        <Modal open wide onClose={() => setView(null)} title={t('Ảnh')}>
          <img src={`/api/v1/jobs/${j.id}/photos/${view}`} alt="" className="mx-auto max-h-[70vh]" />
        </Modal>
      )}
    </Card>
  );
}

// ---------- hộp thoại
interface DlgProps {
  job: JobDto;
  onClose: () => void;
  onDone: (r: JobDto | undefined) => void;
}
const Foot = ({ onClose, onOk, busy, label, disabled, danger }: { onClose: () => void; onOk: () => void; busy: boolean; label: string; disabled?: boolean; danger?: boolean }) => (
  <>
    <Button variant="ghost" onClick={onClose}>
      {t('Đóng')}
    </Button>
    <Button variant={danger ? 'danger' : 'primary'} onClick={onOk} loading={busy} disabled={disabled}>
      {label}
    </Button>
  </>
);

function ReasonDialog({ title, hint, onClose, onOk }: { title: string; hint?: string; onClose: () => void; onOk: (reason: string) => Promise<void> }) {
  const [r, setR] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Modal
      open
      onClose={onClose}
      title={title}
      footer={
        <Foot
          onClose={onClose}
          busy={busy}
          label={t('Xác nhận')}
          disabled={!r.trim()}
          onOk={async () => {
            setBusy(true);
            await onOk(r.trim());
            setBusy(false);
          }}
        />
      }
    >
      {hint && <p className="mb-3 text-sm text-slate-600">{hint}</p>}
      <Field label={t('Lý do')}>
        <Input value={r} onChange={(e) => setR(e.target.value)} autoFocus />
      </Field>
    </Modal>
  );
}

function ItemsDialog({ job: j, onClose, onDone }: DlgProps) {
  const [items, setItems] = useState<ItemDraft[]>(() => j.items.map(fromDto));
  const [reason, setReason] = useState('');
  const { busy, run } = useAct([['jobs'], ['schedule']]);
  const needReason = !EARLY.includes(j.status);
  const save = async () => {
    const r = await run('i', () => api.put<JobDto>(`/jobs/${j.id}/items`, { items: toInput(items), reason }), t('Đã lưu danh sách đồ'));
    if (r) {
      onDone(r);
      onClose();
    }
  };
  return (
    <Modal open wide="xl" onClose={onClose} title={t('Danh sách đồ {code}', { code: j.code })} footer={<Foot onClose={onClose} onOk={() => void save()} busy={busy === 'i'} label={t('Lưu')} disabled={needReason && !reason.trim()} />}>
      <ItemsEditor value={items} onChange={setItems} />
      {needReason && (
        <Field className="mt-3" label={t('Lý do sửa (đơn đã chốt)')}>
          <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t('Khách thêm đồ, để lại đồ…')} />
        </Field>
      )}
    </Modal>
  );
}

interface DraftLine {
  kind: 'part' | 'labor';
  partId: string;
  serviceId: string;
  name: string;
  qty: number;
  price: number;
}

function QuoteDialog({ job: j, onClose, onDone }: DlgProps) {
  const can = useApp((s) => s.can);
  const parts = useQuery({ queryKey: ['parts'], queryFn: () => api.get<PartDto[]>('/parts') });
  const services = useQuery({ queryKey: ['services'], queryFn: () => api.get<ServiceDto[]>('/services') });
  const vehicles = useQuery({ queryKey: ['vehicles'], queryFn: () => api.get<VehicleDto[]>('/vehicles') });
  const shop = useQuery({ queryKey: ['shop'], queryFn: () => api.get<ShopDto>('/shop') });
  const { busy, run } = useAct();
  const canPrice = can('job.price');
  const [diagnosis, setDiagnosis] = useState(j.diagnosis);
  const [lines, setLines] = useState<DraftLine[]>(() =>
    j.lines.filter((l) => l.state === 'pending').map((l) => ({ kind: l.kind, partId: l.partId ?? '', serviceId: l.serviceId ?? '', name: l.name, qty: l.qty, price: l.price })),
  );
  const [discount, setDiscount] = useState(j.discount);
  const [reason, setReason] = useState(j.discountReason);
  const [fee, setFee] = useState(j.inspectionFee);
  const partMap = useMemo(() => new Map((parts.data ?? []).map((p) => [p.id, p])), [parts.data]);
  const svcMap = useMemo(() => new Map((services.data ?? []).map((s) => [s.id, s])), [services.data]);
  const upd = (k: number, x: Partial<DraftLine>) => setLines(lines.map((l, i) => (i === k ? { ...l, ...x } : l)));
  const addPart = (id: string) => {
    const p = partMap.get(id);
    if (p) setLines([...lines, { kind: 'part', partId: p.id, serviceId: '', name: p.name, qty: 1, price: p.price }]);
  };
  const addSvc = (id: string) => {
    if (id === '_free') return setLines([...lines, { kind: 'labor', partId: '', serviceId: '', name: '', qty: 1, price: 0 }]);
    const s = svcMap.get(id);
    if (s) setLines([...lines, { kind: 'labor', partId: '', serviceId: s.id, name: s.name, qty: 1, price: s.price }]);
  };
  // Gợi ý số lượng theo danh sách đồ, tầng, thang máy, km và thùng xe (BR-38): dịch vụ đầu tiên của mỗi đơn vị
  const active = (services.data ?? []).filter((s) => s.active).sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name, 'vi'));
  const cars = (vehicles.data ?? []).filter((v) => v.active).sort((a, b) => a.capacityL - b.capacityL);
  const car = cars.find((v) => v.capacityL >= j.volumeL) ?? cars.at(-1);
  const suggest = () => {
    if (!shop.data) return;
    const plan = suggestQuantities({
      volumeL: j.volumeL,
      capacityL: car?.capacityL ?? 10000,
      distanceKm: j.distanceKm,
      freeKm: shop.data.freeKm,
      fromFloor: j.fromFloor,
      fromElevator: j.fromElevator,
      toFloor: j.toFloor,
      toElevator: j.toElevator,
      litersPerWorker: shop.data.litersPerWorker,
      disassembly: j.items.filter((x) => x.disassembly).reduce((a, x) => a + x.qty, 0),
    });
    const out = [...lines];
    for (const unit of Object.keys(plan) as ServiceUnit[]) {
      const qty = plan[unit];
      const sv = active.find((s) => s.unit === unit);
      if (!qty || !sv || out.some((l) => l.serviceId === sv.id) || j.lines.some((l) => l.serviceId === sv.id && l.state === 'approved')) continue;
      out.push({ kind: 'labor', partId: '', serviceId: sv.id, name: sv.name, qty, price: sv.price });
    }
    setLines(out);
  };
  const total = j.approvedAmount + lines.reduce((a, l) => a + l.price * l.qty, 0);
  const save = async () => {
    const body = {
      from: j.status,
      diagnosis,
      lines: lines.map((l) => ({ kind: l.kind, partId: l.partId || null, serviceId: l.serviceId || null, name: l.kind === 'labor' && !l.serviceId ? l.name : '', qty: l.qty, price: l.price })),
      ...(canPrice ? { discount, discountReason: reason, inspectionFee: fee } : {}),
    };
    const r = await run('q', () => api.post<JobDto>(`/jobs/${j.id}/quote`, body), t('Đã lưu báo giá'));
    if (r) {
      onDone(r);
      onClose();
    }
  };
  return (
    <Modal open wide="xl" onClose={onClose} title={t('Báo giá {code}', { code: j.code })} footer={<Foot onClose={onClose} onOk={() => void save()} busy={busy === 'q'} label={t('Lưu báo giá')} />}>
      <div className="space-y-3">
        <Field label={t('Kết quả khảo sát')}>
          <Textarea rows={2} value={diagnosis} onChange={(e) => setDiagnosis(e.target.value)} placeholder={t('Khối lượng, lối vào, đồ cần tháo lắp, đề xuất xe…')} />
        </Field>
        {j.approvedAmount > 0 && <p className="text-sm text-slate-600">{t('Đã duyệt trước đó: {n}. Các dòng dưới đây là phần bổ sung, khách cần duyệt lại.', { n: fmtVnd(j.approvedAmount) })}</p>}
        <div className="flex flex-wrap items-center gap-2 rounded-lg bg-slate-50 p-2 text-sm">
          <span className="flex-1 text-slate-600">
            {t('Khoảng {m3} m³, {route}', { m3: toM3(j.volumeL), route: `${floorText(j.fromFloor, j.fromElevator)} → ${floorText(j.toFloor, j.toElevator)}, ${j.distanceKm} km` })}
            {car && ` · ${t('xe gợi ý {name}', { name: car.name })}`}
          </span>
          <Button size="sm" variant="outline" onClick={suggest} disabled={!shop.data || !services.data}>
            <Sparkles size={14} /> {t('Gợi ý theo danh sách đồ')}
          </Button>
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          <Select value="" onChange={(e) => addSvc(e.target.value)}>
            <option value="">{t('+ Thêm dịch vụ')}</option>
            {active.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} · {fmtVnd(s.price)}
              </option>
            ))}
            <option value="_free">{t('Dịch vụ khác (tự nhập)')}</option>
          </Select>
          <Select value="" onChange={(e) => addPart(e.target.value)}>
            <option value="">{t('+ Thêm vật tư đóng gói')}</option>
            {(parts.data ?? [])
              .filter((p) => p.active)
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} · {fmtVnd(p.price)} · {t('tồn {n}', { n: p.stock })}
                </option>
              ))}
          </Select>
        </div>
        {lines.length === 0 ? (
          <p className="text-sm text-slate-500">{t('Chưa có hạng mục mới. Lưu chỉ để cập nhật kết quả khảo sát.')}</p>
        ) : (
          <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
            {lines.map((l, k) => {
              const p = l.partId ? partMap.get(l.partId) : null;
              const catalog = l.kind === 'part' ? p?.price : l.serviceId ? svcMap.get(l.serviceId)?.price : undefined;
              return (
                <div key={k} className="flex flex-wrap items-center gap-2 p-2 text-sm">
                  <Badge color={l.kind === 'part' ? 'blue' : 'teal'}>{l.kind === 'part' ? t('Vật tư') : t('Dịch vụ')}</Badge>
                  {l.kind === 'labor' && !l.serviceId ? (
                    <Input className="h-8 min-w-40 flex-1" value={l.name} placeholder={t('Tên dịch vụ')} onChange={(e) => upd(k, { name: e.target.value })} />
                  ) : (
                    <span className="min-w-40 flex-1 font-medium">
                      {l.name}
                      {p && p.stock < l.qty && <span className="ml-1 text-xs text-amber-700">{t('(kho còn {n})', { n: p.stock })}</span>}
                    </span>
                  )}
                  <Input className="h-8 w-16" type="number" min={1} value={l.qty} onChange={(e) => upd(k, { qty: Math.max(1, Number(e.target.value) || 1) })} />
                  <Input
                    className="h-8 w-28"
                    type="number"
                    min={0}
                    step={1000}
                    value={l.price}
                    disabled={!canPrice && catalog !== undefined}
                    onChange={(e) => upd(k, { price: Math.max(0, Number(e.target.value) || 0) })}
                  />
                  <span className="w-28 text-right font-semibold">{fmtVnd(l.price * l.qty)}</span>
                  <button className="px-1 text-slate-400 hover:text-red-600" onClick={() => setLines(lines.filter((_, i) => i !== k))} aria-label={t('Xóa dòng')}>
                    ×
                  </button>
                </div>
              );
            })}
          </div>
        )}
        {canPrice && (
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label={t('Giảm giá (đồng)')}>
              <Input type="number" min={0} step={1000} value={discount} onChange={(e) => setDiscount(Math.max(0, Number(e.target.value) || 0))} />
            </Field>
            <Field label={t('Lý do giảm giá')}>
              <Input value={reason} onChange={(e) => setReason(e.target.value)} />
            </Field>
            <Field label={t('Phí khảo sát nếu khách thôi chuyển')}>
              <Input type="number" min={0} step={10000} value={fee} onChange={(e) => setFee(Math.max(0, Number(e.target.value) || 0))} />
            </Field>
          </div>
        )}
        <div className="text-right text-lg font-bold">
          {t('Tổng sau duyệt')}: {fmtVnd(Math.max(0, total - discount))}
        </div>
      </div>
    </Modal>
  );
}

function ApproveDialog({ job: j, onClose, onDone }: DlgProps) {
  const pending = j.lines.filter((l) => l.state === 'pending');
  const [ok, setOk] = useState<Record<string, boolean>>(() => Object.fromEntries(pending.map((l) => [l.id, true])));
  const [channel, setChannel] = useState<ApprovalChannel>('phone');
  const [note, setNote] = useState('');
  const { busy, run } = useAct();
  const sum = pending.filter((l) => ok[l.id]).reduce((a, l) => a + l.amount, 0);
  const save = async () => {
    const r = await run(
      'a',
      () =>
        api.post<JobDto>(`/jobs/${j.id}/approve`, {
          from: 'quoted',
          approve: pending.filter((l) => ok[l.id]).map((l) => l.id),
          decline: pending.filter((l) => !ok[l.id]).map((l) => l.id),
          channel,
          note,
        }),
      t('Đã ghi nhận'),
    );
    if (r) {
      onDone(r);
      onClose();
    }
  };
  return (
    <Modal open onClose={onClose} title={t('Khách duyệt báo giá')} footer={<Foot onClose={onClose} onOk={() => void save()} busy={busy === 'a'} label={sum ? t('Khách chốt chuyển') : t('Khách thôi chuyển')} />}>
      <p className="mb-2 text-sm text-slate-600">{t('Bỏ chọn hạng mục khách không đồng ý. Không chọn hạng mục nào nghĩa là khách thôi chuyển, thu phí khảo sát.')}</p>
      <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 text-sm">
        {pending.map((l) => (
          <li key={l.id}>
            <label className="flex cursor-pointer items-center gap-3 px-3 py-2">
              <input type="checkbox" checked={!!ok[l.id]} onChange={(e) => setOk({ ...ok, [l.id]: e.target.checked })} />
              <span className="flex-1">
                {l.name} × {l.qty}
              </span>
              <span className="font-semibold">{fmtVnd(l.amount)}</span>
            </label>
          </li>
        ))}
      </ul>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <Field label={t('Khách xác nhận qua')}>
          <Select value={channel} onChange={(e) => setChannel(e.target.value as ApprovalChannel)}>
            {APPROVAL_CHANNELS.map((c) => (
              <option key={c} value={c}>
                {t(APPROVAL_CHANNEL_LABELS[c])}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('Ghi chú')}>
          <Input value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </div>
      <div className="mt-3 text-right font-bold">
        {t('Duyệt')}: {fmtVnd(sum)}
      </div>
    </Modal>
  );
}

/** BR-37: phát sinh khi đang chuyển, khách đồng ý tại chỗ; giá theo bảng giá (sửa giá cần quyền). */
function SurchargeDialog({ job: j, onClose, onDone }: DlgProps) {
  const can = useApp((s) => s.can);
  const services = useQuery({ queryKey: ['services'], queryFn: () => api.get<ServiceDto[]>('/services') });
  const [kind, setKind] = useState<SurchargeKind>('wait');
  const [qty, setQty] = useState(1);
  const [name, setName] = useState('');
  const [price, setPrice] = useState<number | null>(null);
  const [channel, setChannel] = useState<ApprovalChannel>('on_site');
  const [reason, setReason] = useState('');
  const [key] = useState(newKey);
  const { busy, run } = useAct([['jobs']]);
  const unit = SURCHARGE_UNIT[kind];
  const sv = unit ? (services.data ?? []).filter((s) => s.active && s.unit === unit).sort((a, b) => a.sort - b.sort)[0] : undefined;
  const unitPrice = price ?? sv?.price ?? 0;
  const priceEditable = !sv || can('job.price');
  const save = async () => {
    const r = await run(
      's',
      () =>
        api.post<JobDto>(`/jobs/${j.id}/surcharges`, {
          clientKey: key,
          kind,
          serviceId: sv?.id ?? null,
          name,
          qty,
          ...(price !== null || !sv ? { price: unitPrice } : {}),
          channel,
          reason,
        }),
      t('Đã ghi phát sinh'),
    );
    if (r) {
      onDone(r);
      onClose();
    }
  };
  return (
    <Modal
      open
      onClose={onClose}
      title={t('Ghi phát sinh {code}', { code: j.code })}
      footer={<Foot onClose={onClose} onOk={() => void save()} busy={busy === 's'} label={t('Ghi phát sinh')} disabled={!reason.trim() || (!sv && !unitPrice) || (kind === 'other' && !name.trim())} />}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('Loại phát sinh')} className="sm:col-span-2">
          <div className="flex flex-wrap gap-2">
            {SURCHARGE_KINDS.map((k) => (
              <Button
                key={k}
                size="sm"
                variant={kind === k ? 'primary' : 'outline'}
                onClick={() => {
                  setKind(k);
                  setPrice(null);
                }}
              >
                {t(SURCHARGE_KIND_LABELS[k])}
              </Button>
            ))}
          </div>
        </Field>
        {(kind === 'other' || !sv) && (
          <Field label={t('Tên phát sinh')} className="sm:col-span-2">
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder={t('Cẩu đồ qua ban công, thêm người…')} />
          </Field>
        )}
        <Field label={sv ? t('Số lượng ({unit})', { unit: sv.name }) : t('Số lượng')}>
          <Input type="number" min={1} value={qty} onChange={(e) => setQty(Math.max(1, Math.round(Number(e.target.value) || 1)))} />
        </Field>
        <Field label={t('Đơn giá')}>
          <Input type="number" min={0} step={1000} value={unitPrice} disabled={!priceEditable} onChange={(e) => setPrice(Math.max(0, Number(e.target.value) || 0))} />
        </Field>
        <Field label={t('Khách đồng ý qua')}>
          <Select value={channel} onChange={(e) => setChannel(e.target.value as ApprovalChannel)}>
            {APPROVAL_CHANNELS.map((c) => (
              <option key={c} value={c}>
                {t(APPROVAL_CHANNEL_LABELS[c])}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('Lý do')}>
          <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t('Chờ thang máy, đường cấm tải…')} />
        </Field>
      </div>
      <div className="mt-3 text-right font-bold">
        {t('Thành tiền')}: {fmtVnd(unitPrice * qty)}
      </div>
      <p className="mt-1 text-xs text-slate-500">{t('Phát sinh được ghi là đã duyệt ngay vì khách đồng ý tại chỗ; số tiền cộng vào phải trả khi bàn giao.')}</p>
    </Modal>
  );
}

/** BR-40: ghi hỏng / mất theo món. */
function ClaimDialog({ job: j, onClose, onDone }: DlgProps) {
  const [itemId, setItemId] = useState(j.items[0]?.id ?? '');
  const [kind, setKind] = useState<ClaimKind>('damage');
  const [qty, setQty] = useState(1);
  const [description, setDescription] = useState('');
  const [requested, setRequested] = useState(0);
  const [key] = useState(newKey);
  const { busy, run } = useAct([['jobs'], ['report']]);
  const it = j.items.find((x) => x.id === itemId);
  const left = it ? it.qty - it.damaged - it.lost : 0;
  const save = async () => {
    const r = await run('c', () => api.post<JobDto>(`/jobs/${j.id}/claims`, { clientKey: key, itemId: itemId || null, kind, qty, description, requested }), t('Đã ghi hỏng, mất'));
    if (r) {
      onDone(r);
      onClose();
    }
  };
  return (
    <Modal open onClose={onClose} title={t('Ghi hỏng, mất')} footer={<Foot onClose={onClose} onOk={() => void save()} busy={busy === 'c'} label={t('Ghi lại')} disabled={!description.trim() || (!!it && qty > left)} />}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('Món đồ')} className="sm:col-span-2">
          <Select value={itemId} onChange={(e) => setItemId(e.target.value)}>
            {j.items.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name} × {x.qty}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('Loại')}>
          <Select value={kind} onChange={(e) => setKind(e.target.value as ClaimKind)}>
            {CLAIM_KINDS.map((k) => (
              <option key={k} value={k}>
                {t(CLAIM_KIND_LABELS[k])}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('Số lượng')} hint={it ? t('Còn {n} món chưa ghi hỏng, mất', { n: left }) : undefined}>
          <Input type="number" min={1} max={left || 1} value={qty} onChange={(e) => setQty(Math.max(1, Math.round(Number(e.target.value) || 1)))} />
        </Field>
        <Field label={t('Mô tả')} className="sm:col-span-2">
          <Textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} placeholder={t('Móp cửa tủ lạnh, vỡ mặt kính bàn…')} />
        </Field>
        <Field label={t('Khách đề nghị bồi thường (đồng)')}>
          <Input type="number" min={0} step={10000} value={requested || ''} onChange={(e) => setRequested(Math.max(0, Number(e.target.value) || 0))} />
        </Field>
      </div>
      <p className="mt-2 text-xs text-slate-500">{t('Chụp ảnh loại Hỏng, mất ở mục ảnh để làm bằng chứng. Quản lý quyết định bồi thường trước khi bàn giao.')}</p>
    </Modal>
  );
}

function DecideDialog({ job: j, claim: c, accept, onClose, onDone }: DlgProps & { claim: ClaimDto; accept: boolean }) {
  const staff = useQuery({ queryKey: ['staff'], queryFn: () => api.get<StaffDto[]>('/staff') });
  const [amount, setAmount] = useState(accept ? c.requested : 0);
  const [who, setWho] = useState('');
  const [deduct, setDeduct] = useState(0);
  const [refundMethod, setRefund] = useState<PayMethod>('cash');
  const [reason, setReason] = useState('');
  const { busy, run } = useAct([['jobs'], ['payroll'], ['report'], ['cash']]);
  const save = async () => {
    const r = await run(
      'd',
      () =>
        api.post<JobDto>(`/claims/${c.id}/decide`, {
          from: 'open',
          decision: accept ? 'accepted' : 'rejected',
          amount: accept ? amount : 0,
          responsibleStaffId: accept && who ? who : null,
          deductAmount: accept && who ? deduct : 0,
          refundMethod,
          reason,
        }),
      t('Đã lưu'),
    );
    if (r) {
      onDone(r);
      onClose();
    }
  };
  return (
    <Modal
      open
      onClose={onClose}
      title={accept ? t('Chấp nhận bồi thường') : t('Từ chối bồi thường')}
      footer={<Foot onClose={onClose} onOk={() => void save()} busy={busy === 'd'} label={t('Xác nhận')} disabled={!reason.trim()} danger={!accept} />}
    >
      <p className="mb-3 text-sm text-slate-600">
        {t(CLAIM_KIND_LABELS[c.kind])} · {c.itemName} × {c.qty}: {c.description}
      </p>
      {accept && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t('Tiền bồi thường cho khách')} hint={j.status === 'done' ? t('Đơn đã bàn giao: hoàn tiền bằng chứng từ liên kết') : t('Trừ vào tiền khách phải trả khi bàn giao')}>
            <Input type="number" min={0} step={10000} value={amount} onChange={(e) => setAmount(Math.max(0, Number(e.target.value) || 0))} />
          </Field>
          {j.status === 'done' && (
            <Field label={t('Hoàn tiền bằng')}>
              <Select value={refundMethod} onChange={(e) => setRefund(e.target.value as PayMethod)}>
                {PAY_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {t(PAY_METHOD_LABELS[m])}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          <Field label={t('Người chịu trách nhiệm')}>
            <Select value={who} onChange={(e) => setWho(e.target.value)}>
              <option value="">{t('Cơ sở chịu')}</option>
              {(staff.data ?? [])
                .filter((s) => s.isTech && s.active)
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
            </Select>
          </Field>
          {who && (
            <Field label={t('Trừ vào tiền công (đồng)')}>
              <Input type="number" min={0} step={10000} value={deduct} onChange={(e) => setDeduct(Math.max(0, Number(e.target.value) || 0))} />
            </Field>
          )}
        </div>
      )}
      <Field className="mt-3" label={t('Lý do quyết định')}>
        <Input value={reason} onChange={(e) => setReason(e.target.value)} autoFocus />
      </Field>
    </Modal>
  );
}

function PayLines({ value, onChange, total }: { value: { method: PayMethod; amount: number }[]; onChange: (v: { method: PayMethod; amount: number }[]) => void; total: number }) {
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {PAY_METHODS.map((m) => (
          <Button key={m} size="sm" variant={value.length === 1 && value[0]!.method === m ? 'primary' : 'outline'} onClick={() => onChange([{ method: m, amount: total }])}>
            {t(PAY_METHOD_LABELS[m])}
          </Button>
        ))}
      </div>
      {value.map((p, k) => (
        <div key={k} className="flex items-center gap-2">
          <Select className="w-40" value={p.method} onChange={(e) => onChange(value.map((x, i) => (i === k ? { ...x, method: e.target.value as PayMethod } : x)))}>
            {PAY_METHODS.map((m) => (
              <option key={m} value={m}>
                {t(PAY_METHOD_LABELS[m])}
              </option>
            ))}
          </Select>
          <Input type="number" min={0} step={1000} value={p.amount} onChange={(e) => onChange(value.map((x, i) => (i === k ? { ...x, amount: Math.max(0, Number(e.target.value) || 0) } : x)))} />
        </div>
      ))}
      {value.length < 3 && (
        <button className="text-sm text-brand-700" onClick={() => onChange([...value, { method: 'transfer', amount: Math.max(0, total - value.reduce((a, x) => a + x.amount, 0)) }])}>
          {t('+ Chia nhiều cách trả')}
        </button>
      )}
    </div>
  );
}

/** Danh sách người có thể giữ tiền mặt thu hộ (tài xế, thợ đi chuyến). */
function CollectorSelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const staff = useQuery({ queryKey: ['staff'], queryFn: () => api.get<StaffDto[]>('/staff') });
  return (
    <Select value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{t('Nộp thẳng vào két')}</option>
      {(staff.data ?? [])
        .filter((s) => s.isTech && s.active)
        .map((s) => (
          <option key={s.id} value={s.id}>
            {t('{name} thu hộ', { name: s.name })}
          </option>
        ))}
    </Select>
  );
}

function AcceptDialog({ job: j, onClose, onDone }: DlgProps) {
  const left = Math.max(0, j.balance);
  const [pays, setPays] = useState<{ method: PayMethod; amount: number }[]>(left ? [{ method: 'cash', amount: left }] : []);
  const [collector, setCollector] = useState(j.techStaffId ?? '');
  const [signerName, setName] = useState(j.customerName);
  const [signerPhone, setPhone] = useState(j.customerPhone);
  const [refundMethod, setRefund] = useState<PayMethod>('cash');
  const [note, setNote] = useState('');
  const [key] = useState(newKey);
  const { busy, run } = useAct([['jobs'], ['job-counts'], ['cash'], ['payroll'], ['report'], ['cod'], ['schedule']]);
  const transfer = pays.find((p) => p.method === 'transfer')?.amount ?? 0;
  const cash = pays.some((p) => p.method === 'cash' && p.amount > 0);
  const qr = useQuery({ queryKey: ['vietqr', transfer, j.code], queryFn: () => api.get<{ payload: string | null }>(`/vietqr?amount=${transfer}&code=${j.code}`), enabled: transfer > 0 });
  const paying = pays.reduce((a, p) => a + p.amount, 0);
  const openClaims = j.claims.filter((c) => c.state === 'open').length;
  const save = async () => {
    const payments = pays.filter((p) => p.amount > 0).map((p) => ({ ...p, collectorStaffId: p.method === 'cash' && collector ? collector : null }));
    const r = await run('d', () => api.post<JobDto>(`/jobs/${j.id}/accept`, { clientKey: key, from: 'ready', payments, refundMethod, signerName, signerPhone, note }), t('Đã bàn giao'));
    if (r) {
      onDone(r);
      onClose();
      void printJob(r.id, 'acceptance');
    }
  };
  return (
    <Modal
      open
      onClose={onClose}
      title={t('Bàn giao {code}', { code: j.code })}
      footer={<Foot onClose={onClose} onOk={() => void save()} busy={busy === 'd'} label={t('Xác nhận bàn giao')} disabled={paying !== left || !signerName.trim() || openClaims > 0} />}
    >
      <div className="space-y-3">
        {openClaims > 0 && <p className="rounded bg-amber-50 px-3 py-2 text-sm text-amber-800">{t('Còn {n} yêu cầu bồi thường chưa xử lý: quyết định trước khi bàn giao.', { n: openClaims })}</p>}
        <div className="grid grid-cols-3 gap-2 text-sm">
          <Stat k={t('Phải trả')} v={fmtVnd(j.due)} />
          <Stat k={t('Đã thu')} v={fmtVnd(j.paid)} />
          <Stat k={j.balance >= 0 ? t('Còn phải thu') : t('Trả lại khách')} v={fmtVnd(Math.abs(j.balance))} strong />
        </div>
        {left > 0 && <PayLines value={pays} onChange={setPays} total={left} />}
        {cash && (
          <Field label={t('Tiền mặt do ai giữ')} hint={t('Tài xế thu ở nơi đến thì tiền chưa vào két, chờ đối soát ở màn Đối soát tài xế.')}>
            <CollectorSelect value={collector} onChange={setCollector} />
          </Field>
        )}
        {j.balance < 0 && (
          <Field label={t('Trả lại tiền thừa bằng')}>
            <Select value={refundMethod} onChange={(e) => setRefund(e.target.value as PayMethod)}>
              {PAY_METHODS.map((m) => (
                <option key={m} value={m}>
                  {t(PAY_METHOD_LABELS[m])}
                </option>
              ))}
            </Select>
          </Field>
        )}
        {transfer > 0 && qr.data?.payload && (
          <div className="flex justify-center">
            <QrImage text={qr.data.payload} size={180} />
          </div>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t('Người nhận bàn giao')}>
            <Input value={signerName} onChange={(e) => setName(e.target.value)} />
          </Field>
          <Field label={t('Số điện thoại người nhận')}>
            <Input value={signerPhone} onChange={(e) => setPhone(e.target.value)} />
          </Field>
        </div>
        <Field label={t('Ghi chú bàn giao')}>
          <Input value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
        <p className="text-xs text-slate-500">{t('Khách kiểm đồ theo danh sách trước khi ký. Bàn giao xong: chốt hoa hồng, hủy các chuyến còn lại, in biên bản bàn giao.')}</p>
      </div>
    </Modal>
  );
}

function PayDialog({ job: j, refund, onClose, onDone }: DlgProps & { refund: boolean }) {
  const [method, setMethod] = useState<PayMethod>('cash');
  const [amount, setAmount] = useState(refund ? 0 : Math.max(0, j.depositRequired - j.paid, 0) || Math.max(0, j.balance));
  const [note, setNote] = useState('');
  const [collector, setCollector] = useState('');
  const [key] = useState(newKey);
  const { busy, run } = useAct([['jobs'], ['cash'], ['report'], ['cod']]);
  const save = async () => {
    const collectorStaffId = !refund && method === 'cash' && collector ? collector : null;
    const r = await run(
      'p',
      () =>
        refund
          ? api.post<JobDto>(`/jobs/${j.id}/refund`, { clientKey: key, method, amount, reason: note })
          : api.post<JobDto>(`/jobs/${j.id}/payments`, { clientKey: key, method, amount, note, collectorStaffId }),
      t('Đã lưu'),
    );
    if (r) {
      onDone(r);
      onClose();
    }
  };
  return (
    <Modal
      open
      onClose={onClose}
      title={refund ? t('Hoàn tiền cho khách') : t('Thu cọc, thu trước')}
      footer={<Foot onClose={onClose} onOk={() => void save()} busy={busy === 'p'} label={refund ? t('Hoàn tiền') : t('Thu tiền')} disabled={!amount || (refund && !note.trim())} danger={refund} />}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('Hình thức')}>
          <Select value={method} onChange={(e) => setMethod(e.target.value as PayMethod)}>
            {PAY_METHODS.map((m) => (
              <option key={m} value={m}>
                {t(PAY_METHOD_LABELS[m])}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('Số tiền')}>
          <Input type="number" min={0} step={1000} value={amount} onChange={(e) => setAmount(Math.max(0, Number(e.target.value) || 0))} autoFocus />
        </Field>
        {!refund && method === 'cash' && (
          <Field label={t('Tiền mặt do ai giữ')} className="sm:col-span-2">
            <CollectorSelect value={collector} onChange={setCollector} />
          </Field>
        )}
        <Field label={refund ? t('Lý do hoàn tiền') : t('Ghi chú')} className="sm:col-span-2">
          <Input value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </div>
      {refund && <p className="mt-2 text-xs text-slate-500">{t('Đơn đã bàn giao không sửa được nữa; hoàn tiền là chứng từ điều chỉnh liên kết với đơn.')}</p>}
    </Modal>
  );
}

function CancelDialog({ job: j, onClose, onDone }: DlgProps) {
  const [reason, setReason] = useState('');
  const [method, setMethod] = useState<PayMethod>('cash');
  const { busy, run } = useAct([['jobs'], ['job-counts'], ['parts'], ['cash']]);
  const save = async () => {
    const r = await run('c', () => api.post<JobDto>(`/jobs/${j.id}/cancel`, { reason, refundMethod: method }), t('Đã hủy đơn'));
    if (r) {
      onDone(r);
      onClose();
    }
  };
  const issued = j.lines.some((l) => l.issuedQty > 0);
  return (
    <Modal open onClose={onClose} title={t('Hủy đơn {code}', { code: j.code })} footer={<Foot onClose={onClose} onOk={() => void save()} busy={busy === 'c'} label={t('Hủy đơn')} disabled={!reason.trim()} danger />}>
      <div className="space-y-3">
        {issued && <p className="text-sm text-amber-700">{t('Vật tư đã xuất sẽ tự hoàn về kho; chuyến chưa chạy sẽ tự hủy.')}</p>}
        {j.paid > 0 && (
          <Field label={t('Hoàn lại {n} đã thu bằng', { n: fmtVnd(j.paid) })}>
            <Select value={method} onChange={(e) => setMethod(e.target.value as PayMethod)}>
              {PAY_METHODS.map((m) => (
                <option key={m} value={m}>
                  {t(PAY_METHOD_LABELS[m])}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <Field label={t('Lý do hủy')}>
          <Input value={reason} onChange={(e) => setReason(e.target.value)} autoFocus />
        </Field>
      </div>
    </Modal>
  );
}

function EditDialog({ job: j, onClose, onDone }: DlgProps) {
  const areas = useQuery({ queryKey: ['areas'], queryFn: () => api.get<NamedDto[]>('/areas') });
  const skills = useQuery({ queryKey: ['skills'], queryFn: () => api.get<NamedDto[]>('/skills') });
  const [f, setF] = useState({
    customerName: j.customerName,
    customerPhone: j.customerPhone,
    address: j.address,
    fromFloor: j.fromFloor,
    fromElevator: j.fromElevator,
    toAddress: j.toAddress,
    toFloor: j.toFloor,
    toElevator: j.toElevator,
    distanceKm: j.distanceKm,
    areaId: j.areaId ?? '',
    skillId: j.skillId ?? '',
    issue: j.issue,
    priority: j.priority,
    requestedAt: j.requestedAt,
    accessNote: j.accessNote,
    intakeNote: j.intakeNote,
    estimate: j.estimate,
    reason: '',
  });
  const { busy, run } = useAct([['jobs'], ['schedule']]);
  const save = async () => {
    const r = await run('e', () => api.put<JobDto>(`/jobs/${j.id}`, { ...f, areaId: f.areaId || null, skillId: f.skillId || null }), t('Đã lưu'));
    if (r) {
      onDone(r);
      onClose();
    }
  };
  const S = (k: 'customerName' | 'customerPhone' | 'address' | 'toAddress' | 'issue' | 'accessNote' | 'intakeNote' | 'reason') => ({
    value: f[k],
    onChange: (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value }),
  });
  return (
    <Modal open wide onClose={onClose} title={t('Sửa thông tin đơn')} footer={<Foot onClose={onClose} onOk={() => void save()} busy={busy === 'e'} label={t('Lưu')} disabled={!f.reason.trim()} />}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('Tên khách')}>
          <Input {...S('customerName')} />
        </Field>
        <Field label={t('Số điện thoại')}>
          <Input {...S('customerPhone')} />
        </Field>
        <Field label={t('Địa chỉ đi')} className="sm:col-span-2">
          <Input {...S('address')} />
        </Field>
        <div className="sm:col-span-2">
          <FloorField floor={f.fromFloor} elevator={f.fromElevator} onChange={(fromFloor, fromElevator) => setF({ ...f, fromFloor, fromElevator })} />
        </div>
        <Field label={t('Địa chỉ đến')} className="sm:col-span-2">
          <Input {...S('toAddress')} />
        </Field>
        <div className="sm:col-span-2">
          <FloorField floor={f.toFloor} elevator={f.toElevator} onChange={(toFloor, toElevator) => setF({ ...f, toFloor, toElevator })} />
        </div>
        <Field label={t('Quãng đường ước tính (km)')}>
          <Input type="number" min={0} max={5000} value={f.distanceKm} onChange={(e) => setF({ ...f, distanceKm: Math.max(0, Math.min(5000, Math.round(Number(e.target.value) || 0))) })} />
        </Field>
        <Field label={t('Khu vực')}>
          <Select value={f.areaId} onChange={(e) => setF({ ...f, areaId: e.target.value })}>
            <option value="">{t('Chưa chọn')}</option>
            {(areas.data ?? []).map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('Kỹ năng cần')}>
          <Select value={f.skillId} onChange={(e) => setF({ ...f, skillId: e.target.value })}>
            <option value="">{t('Chưa chọn')}</option>
            {(skills.data ?? []).map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('Mức ưu tiên')}>
          <Select value={f.priority} onChange={(e) => setF({ ...f, priority: e.target.value as Priority })}>
            {PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {t(PRIORITY_LABELS[p])}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('Yêu cầu của khách')} className="sm:col-span-2">
          <Textarea rows={2} {...S('issue')} />
        </Field>
        <Field label={t('Khách muốn chuyển lúc')}>
          <DateTimeInput value={f.requestedAt} onChange={(v) => setF({ ...f, requestedAt: v })} defaultTime="08:00" />
        </Field>
        <Field label={t('Lối vào, chỗ đỗ xe tải')}>
          <Input {...S('accessNote')} />
        </Field>
        <Field label={t('Lý do sửa')} className="sm:col-span-2">
          <Input {...S('reason')} />
        </Field>
      </div>
    </Modal>
  );
}
