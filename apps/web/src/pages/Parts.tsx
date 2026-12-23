// SPDX-License-Identifier: GPL-3.0-or-later
// Kho vật tư đóng gói (thùng, màng PE, xốp, băng keo): danh mục, tồn, giá vốn bình quân (BR-13), nhập kho, kiểm kê, lịch sử xuất nhập.
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { History, PackagePlus, Pencil, Plus, Search, ClipboardCheck, Boxes } from 'lucide-react';
import type { PartDto, PartInput, StockMoveDto, StockMoveKind } from '@moving/shared';
import type { z } from 'zod';
import { api } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { fmtDateTime, fmtNum, fmtVnd } from '../lib/format.ts';
import { useAct } from '../lib/act.ts';
import { newKey } from '../lib/live.ts';
import { useApp } from '../lib/store.ts';
import { Badge, Button, Card, Empty, Field, Input, Loading, Modal, PageHeader, Switch, Tabs, cx } from '../components/ui.tsx';

type PartForm = z.input<typeof PartInput>;
const num = (v: string) => Math.max(0, Math.round(Number(v) || 0));
const MOVE_LABELS: Record<StockMoveKind, string> = { in: 'Nhập kho', issue: 'Xuất cho đơn', return: 'Hoàn kho', adjust: 'Kiểm kê' };
const KEYS = [['parts'], ['stock-moves'], ['jobs']];

export default function Parts() {
  const can = useApp((s) => s.can);
  const manage = can('stock.manage');
  const [tab, setTab] = useState<'parts' | 'moves'>('parts');
  const [q, setQ] = useState('');
  const [low, setLow] = useState(false);
  const [edit, setEdit] = useState<PartDto | 'new' | null>(null);
  const [stockIn, setStockIn] = useState<PartDto | null>(null);
  const [count, setCount] = useState<PartDto | null>(null);
  const [movesOf, setMovesOf] = useState<PartDto | null>(null);
  const parts = useQuery({ queryKey: ['parts'], queryFn: () => api.get<PartDto[]>('/parts') });
  const s = q.trim().toLowerCase();
  const rows = (parts.data ?? []).filter((p) => (!s || p.name.toLowerCase().includes(s) || p.sku.toLowerCase().includes(s)) && (!low || (p.active && p.stock <= p.minStock)));
  const lowCount = (parts.data ?? []).filter((p) => p.active && p.stock <= p.minStock).length;
  const value = (parts.data ?? []).reduce((a, p) => a + p.stock * p.cost, 0);

  return (
    <div className="space-y-4">
      <PageHeader
        title={t('Kho vật tư')}
        subtitle={manage ? `${t('Giá trị tồn kho')}: ${fmtVnd(value)}` : t('Tồn kho vật tư để báo giá')}
        actions={
          manage && (
            <Button data-tour="parts-add" onClick={() => setEdit('new')}>
              <Plus size={16} /> {t('Thêm vật tư')}
            </Button>
          )
        }
      />
      {manage && (
        <div data-tour="parts-tabs">
        <Tabs
          value={tab}
          onChange={setTab}
          items={[
            { id: 'parts', label: t('Vật tư') },
            { id: 'moves', label: t('Lịch sử xuất nhập') },
          ]}
        />
        </div>
      )}
      {tab === 'moves' ? (
        <Card>
          <Moves partId={null} />
        </Card>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative min-w-64 flex-1">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <Input className="pl-9" placeholder={t('Tên hoặc mã vật tư')} value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
            <Switch checked={low} onChange={setLow} label={`${t('Sắp hết hàng')} (${lowCount})`} />
          </div>
          <div data-tour="parts-list">
          <Card>
            {parts.isLoading ? (
              <Loading />
            ) : !rows.length ? (
              <Empty icon={<Boxes size={28} />} title={t('Chưa có vật tư')}>
                {manage && t('Thêm vật tư đóng gói rồi nhập kho để báo giá và xuất cho đơn chuyển nhà.')}
              </Empty>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-left text-xs text-slate-500">
                    <tr>
                      <th className="py-1 pr-3">{t('Mã')}</th>
                      <th className="py-1 pr-3">{t('Tên vật tư')}</th>
                      <th className="py-1 pr-3 text-right">{t('Tồn')}</th>
                      <th className="py-1 pr-3 text-right">{t('Đang chờ')}</th>
                      <th className="py-1 pr-3 text-right">{t('Giá bán')}</th>
                      {manage && <th className="py-1 pr-3 text-right">{t('Giá vốn')}</th>}
                      {manage && <th className="py-1" />}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((p) => (
                      <tr key={p.id} className={cx('border-t border-slate-100', !p.active && 'text-slate-400')}>
                        <td className="py-2 pr-3 text-xs text-slate-500">{p.sku}</td>
                        <td className="py-2 pr-3">
                          {p.name}
                          {!p.active && <Badge className="ml-2">{t('Ngừng dùng')}</Badge>}
                        </td>
                        <td className={cx('py-2 pr-3 text-right font-semibold', p.active && p.stock <= p.minStock && 'text-red-600')}>
                          {fmtNum(p.stock)} <span className="text-xs font-normal text-slate-400">{p.unit}</span>
                        </td>
                        <td className="py-2 pr-3 text-right">{p.reserved ? fmtNum(p.reserved) : ''}</td>
                        <td className="py-2 pr-3 text-right">{fmtVnd(p.price)}</td>
                        {manage && <td className="py-2 pr-3 text-right text-slate-600">{fmtVnd(p.cost)}</td>}
                        {manage && (
                          <td className="py-2 text-right whitespace-nowrap">
                            <Button size="xs" variant="ghost" onClick={() => setStockIn(p)} title={t('Nhập kho')}>
                              <PackagePlus size={15} />
                            </Button>
                            <Button size="xs" variant="ghost" onClick={() => setCount(p)} title={t('Kiểm kê')}>
                              <ClipboardCheck size={15} />
                            </Button>
                            <Button size="xs" variant="ghost" onClick={() => setMovesOf(p)} title={t('Lịch sử xuất nhập')}>
                              <History size={15} />
                            </Button>
                            <Button size="xs" variant="ghost" onClick={() => setEdit(p)} title={t('Sửa')}>
                              <Pencil size={15} />
                            </Button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
          </div>
        </>
      )}
      {edit && <PartDialog part={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}
      {stockIn && <StockInDialog part={stockIn} onClose={() => setStockIn(null)} />}
      {count && <CountDialog part={count} onClose={() => setCount(null)} />}
      {movesOf && (
        <Modal open onClose={() => setMovesOf(null)} title={`${t('Lịch sử xuất nhập')}: ${movesOf.name}`} wide="xl">
          <Moves partId={movesOf.id} />
        </Modal>
      )}
    </div>
  );
}

function PartDialog({ part, onClose }: { part: PartDto | null; onClose: () => void }) {
  const { busy, run } = useAct(KEYS);
  const [f, setF] = useState<PartForm>(
    part
      ? { sku: part.sku, name: part.name, unit: part.unit, price: part.price, minStock: part.minStock, active: part.active }
      : { sku: '', name: '', unit: t('cái'), price: 0, minStock: 10, active: true },
  );
  const save = async () => {
    const r = await run('save', () => (part ? api.put(`/parts/${part.id}`, f) : api.post('/parts', f)), t('Đã lưu'));
    if (r) onClose();
  };
  return (
    <Modal
      open
      onClose={onClose}
      title={part ? t('Sửa vật tư') : t('Thêm vật tư')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('Hủy')}
          </Button>
          <Button loading={busy === 'save'} onClick={() => void save()}>
            {t('Lưu')}
          </Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('Tên vật tư')} className="sm:col-span-2">
          <Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoFocus placeholder={t('Ví dụ: Màn hình iPhone 11 zin')} />
        </Field>
        <Field label={t('Mã (SKU)')}>
          <Input value={f.sku} onChange={(e) => setF({ ...f, sku: e.target.value })} />
        </Field>
        <Field label={t('Đơn vị')}>
          <Input value={f.unit} onChange={(e) => setF({ ...f, unit: e.target.value })} />
        </Field>
        <Field label={t('Giá bán cho khách')}>
          <Input type="number" min={0} step={1000} value={f.price} onChange={(e) => setF({ ...f, price: num(e.target.value) })} />
        </Field>
        <Field label={t('Tồn tối thiểu')} hint={t('Tồn bằng hoặc dưới mức này thì báo sắp hết')}>
          <Input type="number" min={0} value={f.minStock} onChange={(e) => setF({ ...f, minStock: num(e.target.value) })} />
        </Field>
        <div className="flex items-end pb-2">
          <label className="flex items-center gap-2 text-sm">
            <Switch checked={f.active ?? true} onChange={(v) => setF({ ...f, active: v })} label={t('Đang dùng')} />
            <span>{t('Đang dùng')}</span>
          </label>
        </div>
      </div>
    </Modal>
  );
}

function StockInDialog({ part, onClose }: { part: PartDto; onClose: () => void }) {
  const { busy, run } = useAct(KEYS);
  const [key] = useState(newKey);
  const [f, setF] = useState({ qty: 1, unitCost: part.cost, supplier: '', note: '' });
  const save = async () => {
    const r = await run('in', () => api.post('/stock/in', { clientKey: key, partId: part.id, ...f }), t('Đã nhập kho'));
    if (r) onClose();
  };
  return (
    <Modal
      open
      onClose={onClose}
      title={`${t('Nhập kho')}: ${part.name}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('Hủy')}
          </Button>
          <Button loading={busy === 'in'} onClick={() => void save()} disabled={f.qty < 1}>
            {t('Nhập kho')}
          </Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('Số lượng')}>
          <Input type="number" min={1} value={f.qty} onChange={(e) => setF({ ...f, qty: num(e.target.value) })} autoFocus />
        </Field>
        <Field label={t('Giá nhập mỗi đơn vị')}>
          <Input type="number" min={0} step={1000} value={f.unitCost} onChange={(e) => setF({ ...f, unitCost: num(e.target.value) })} />
        </Field>
        <Field label={t('Nhà cung cấp')}>
          <Input value={f.supplier} onChange={(e) => setF({ ...f, supplier: e.target.value })} />
        </Field>
        <Field label={t('Ghi chú')}>
          <Input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />
        </Field>
      </div>
      <div className="mt-3 text-sm text-slate-500">
        {t('Tồn hiện tại')}: {fmtNum(part.stock)} · {t('Thành tiền')}: {fmtVnd(f.qty * f.unitCost)}
      </div>
    </Modal>
  );
}

function CountDialog({ part, onClose }: { part: PartDto; onClose: () => void }) {
  const { busy, run } = useAct(KEYS);
  const [counted, setCounted] = useState(part.stock);
  const [reason, setReason] = useState('');
  const diff = counted - part.stock;
  const save = async () => {
    const r = await run('adj', () => api.post('/stock/adjust', { partId: part.id, counted, reason }), t('Đã lưu kiểm kê'));
    if (r) onClose();
  };
  return (
    <Modal
      open
      onClose={onClose}
      title={`${t('Kiểm kê')}: ${part.name}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('Hủy')}
          </Button>
          <Button loading={busy === 'adj'} onClick={() => void save()} disabled={!diff || !reason.trim()}>
            {t('Lưu kiểm kê')}
          </Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('Tồn trên phần mềm')}>
          <Input value={fmtNum(part.stock)} disabled />
        </Field>
        <Field label={t('Đếm thực tế')}>
          <Input type="number" min={0} value={counted} onChange={(e) => setCounted(num(e.target.value))} autoFocus />
        </Field>
        <Field label={t('Lý do chênh lệch')} className="sm:col-span-2">
          <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t('Ví dụ: hỏng khi lắp, đếm sai lần trước')} />
        </Field>
      </div>
      {diff !== 0 && (
        <div className={cx('mt-3 text-sm font-semibold', diff < 0 ? 'text-red-600' : 'text-emerald-700')}>
          {t('Chênh lệch')}: {diff > 0 ? '+' : ''}
          {fmtNum(diff)} · {fmtVnd(diff * part.cost)}
        </div>
      )}
    </Modal>
  );
}

function Moves({ partId }: { partId: string | null }) {
  const moves = useQuery({ queryKey: ['stock-moves', partId], queryFn: () => api.get<StockMoveDto[]>(`/stock/moves${partId ? `?part=${partId}` : ''}`) });
  if (moves.isLoading) return <Loading />;
  if (!moves.data?.length) return <Empty title={t('Chưa có xuất nhập nào')} />;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="text-left text-xs text-slate-500">
          <tr>
            <th className="py-1 pr-3">{t('Thời điểm')}</th>
            {!partId && <th className="py-1 pr-3">{t('Vật tư')}</th>}
            <th className="py-1 pr-3">{t('Loại')}</th>
            <th className="py-1 pr-3 text-right">{t('Số lượng')}</th>
            <th className="py-1 pr-3 text-right">{t('Đơn giá vốn')}</th>
            <th className="py-1 pr-3">{t('Đơn')}</th>
            <th className="py-1 pr-3">{t('Ghi chú')}</th>
            <th className="py-1">{t('Người làm')}</th>
          </tr>
        </thead>
        <tbody>
          {moves.data.map((m) => (
            <tr key={m.id} className="border-t border-slate-100">
              <td className="py-1.5 pr-3 whitespace-nowrap">{fmtDateTime(m.at)}</td>
              {!partId && <td className="py-1.5 pr-3">{m.partName}</td>}
              <td className="py-1.5 pr-3">{t(MOVE_LABELS[m.kind])}</td>
              <td className={cx('py-1.5 pr-3 text-right font-semibold', m.qty < 0 ? 'text-red-600' : 'text-emerald-700')}>
                {m.qty > 0 ? '+' : ''}
                {fmtNum(m.qty)}
              </td>
              <td className="py-1.5 pr-3 text-right">{fmtVnd(m.unitCost)}</td>
              <td className="py-1.5 pr-3">
                {m.jobId && (
                  <Link to={`/jobs/${m.jobId}`} className="text-brand-700 hover:underline">
                    {m.jobCode}
                  </Link>
                )}
              </td>
              <td className="py-1.5 pr-3 text-slate-600">{m.note}</td>
              <td className="py-1.5 text-slate-600">{m.by}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
