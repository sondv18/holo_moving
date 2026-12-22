// SPDX-License-Identifier: GPL-3.0-or-later
// Nhận yêu cầu chuyển nhà (BR-01 đến BR-05, BR-38): khách, địa chỉ đi / đến, tầng, thang máy, quãng đường, khu vực,
// danh sách đồ, mức ưu tiên, ngày khách muốn chuyển, ảnh, cọc. Lưu xong thì sang chi tiết đơn để hẹn khảo sát, báo giá.
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { ArrowDown, Camera } from 'lucide-react';
import { PAY_METHOD_LABELS, PAY_METHODS, PRIORITIES, PRIORITY_LABELS, type CustomerDto, type JobCreateResultDto, type NamedDto, type PayMethod, type Priority, type ShopDto } from '@moving/shared';
import { api } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { fmtVnd } from '../lib/format.ts';
import { toast, useApp } from '../lib/store.ts';
import { useAct } from '../lib/act.ts';
import { newKey } from '../lib/live.ts';
import { printJob } from '../lib/print.ts';
import { shrinkImage } from '../lib/image.ts';
import { Button, Card, DateTimeInput, Field, Input, PageHeader, Select, Textarea } from '../components/ui.tsx';
import { ItemsEditor, toInput, type ItemDraft } from '../components/ItemsEditor.tsx';

// Gợi ý yêu cầu hay gặp; chỉ gọi t() lúc vẽ để đổi ngôn ngữ là đổi theo
const requests = () => [t('Chuyển nhà trọn gói'), t('Chuyển căn hộ chung cư'), t('Chuyển văn phòng'), t('Chuyển phòng trọ'), t('Chỉ thuê xe và tài xế'), t('Chuyển kho, xưởng')];

/** Tầng và thang máy của một đầu (đi hoặc đến). */
export function FloorField({ floor, elevator, onChange }: { floor: number; elevator: boolean; onChange: (floor: number, elevator: boolean) => void }) {
  return (
    <div className="flex items-end gap-3">
      <Field label={t('Tầng')} className="w-24">
        <Input type="number" min={-5} max={100} value={floor} onChange={(e) => onChange(Math.max(-5, Math.min(100, Math.round(Number(e.target.value) || 0))), elevator)} />
      </Field>
      <label className="flex items-center gap-2 pb-2 text-sm">
        <input type="checkbox" checked={elevator} onChange={(e) => onChange(floor, e.target.checked)} /> {t('Có thang máy chở đồ')}
      </label>
    </div>
  );
}

export default function JobNew() {
  const nav = useNavigate();
  const can = useApp((s) => s.can);
  const shop = useQuery({ queryKey: ['shop'], queryFn: () => api.get<ShopDto>('/shop') });
  const areas = useQuery({ queryKey: ['areas'], queryFn: () => api.get<NamedDto[]>('/areas') });
  const skills = useQuery({ queryKey: ['skills'], queryFn: () => api.get<NamedDto[]>('/skills') });
  const [key] = useState(newKey);
  const [f, setF] = useState({
    customerId: null as string | null,
    customerName: '',
    customerPhone: '',
    address: '',
    fromFloor: 1,
    fromElevator: false,
    toAddress: '',
    toFloor: 1,
    toElevator: false,
    distanceKm: 0,
    areaId: '',
    skillId: '',
    issue: '',
    priority: 'normal' as Priority,
    requestedAt: null as number | null,
    accessNote: '',
    intakeNote: '',
    estimate: 0,
  });
  const [items, setItems] = useState<ItemDraft[]>([]);
  const [deposit, setDeposit] = useState<{ method: PayMethod; amount: number }>({ method: 'transfer', amount: 0 });
  const [photos, setPhotos] = useState<string[]>([]);
  const [print, setPrint] = useState<boolean | null>(null);
  const { busy, run } = useAct([['jobs'], ['job-counts'], ['customers'], ['schedule']]);
  const found = useQuery({
    queryKey: ['customers', f.customerPhone],
    queryFn: () => api.get<CustomerDto[]>(`/customers?q=${encodeURIComponent(f.customerPhone)}`),
    enabled: can('customer.manage') && f.customerPhone.replace(/\D/g, '').length >= 4 && !f.customerId,
  });
  const autoPrint = print ?? shop.data?.autoPrint ?? false;
  const save = async () => {
    const r = await run('save', () =>
      api.post<JobCreateResultDto>('/jobs', {
        clientKey: key,
        ...f,
        areaId: f.areaId || null,
        skillId: f.skillId || null,
        items: toInput(items),
        deposit: deposit.amount > 0 ? deposit : null,
      }),
    );
    if (!r) return;
    for (const w of r.warnings) toast(w, 'info');
    for (const p of photos) await api.post(`/jobs/${r.job.id}/photos`, { kind: 'survey', dataUrl: p }).catch(() => toast(t('Một ảnh chưa lưu được, thêm lại ở chi tiết đơn'), 'error'));
    toast(t('Đã nhận yêu cầu {code}', { code: r.job.code }));
    if (autoPrint) void printJob(r.job.id, 'receipt');
    nav(`/jobs/${r.job.id}`, { replace: true });
  };
  const addPhotos = async (files: FileList | null) => {
    const out: string[] = [];
    for (const file of [...(files ?? [])].slice(0, 8 - photos.length)) out.push(await shrinkImage(file));
    setPhotos([...photos, ...out]);
  };
  const S = (k: 'customerName' | 'customerPhone' | 'address' | 'toAddress' | 'issue' | 'accessNote' | 'intakeNote') => ({
    value: f[k],
    onChange: (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value, ...(k === 'customerPhone' || k === 'customerName' ? { customerId: null } : {}) }),
  });
  const ready = f.address.trim() && f.toAddress.trim() && (f.customerName.trim() || f.customerPhone.trim());
  return (
    <div className="space-y-4">
      <PageHeader
        title={t('Nhận yêu cầu chuyển nhà')}
        subtitle={t('Ghi đủ địa chỉ đi, địa chỉ đến, tầng, thang máy và đồ cần chuyển để báo giá, chọn xe, xếp đội đúng.')}
        actions={
          <>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={autoPrint} onChange={(e) => setPrint(e.target.checked)} /> {t('In phiếu nhận')}
            </label>
            <Button data-tour="intake-save" onClick={() => void save()} loading={busy === 'save'} disabled={!ready}>
              {t('Lưu đơn')}
            </Button>
          </>
        }
      />
      <div className="grid items-start gap-4 xl:grid-cols-2">
        <div data-tour="intake-customer">
          <Card title={t('Khách hàng, lộ trình')}>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t('Số điện thoại')}>
                <Input {...S('customerPhone')} inputMode="tel" autoFocus />
              </Field>
              <Field label={t('Tên khách')}>
                <Input {...S('customerName')} />
              </Field>
            </div>
            {found.data && found.data.length > 0 && (
              <ul className="mt-2 divide-y divide-slate-100 rounded-lg border border-slate-200 text-sm">
                {found.data.slice(0, 4).map((c) => (
                  <li key={c.id}>
                    <button
                      className="flex w-full gap-2 px-3 py-1.5 text-left hover:bg-slate-50"
                      onClick={() => setF({ ...f, customerId: c.id, customerName: c.name, customerPhone: c.phone, address: f.address || c.address })}
                    >
                      <span className="flex-1 font-medium">{c.name || t('(chưa có tên)')}</span>
                      <span className="truncate text-slate-500">{[c.phone, c.address].filter(Boolean).join(' · ')}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {f.customerId && <p className="mt-2 text-xs text-emerald-700">{t('Khách cũ: đơn gắn vào hồ sơ có sẵn.')}</p>}
            <div className="mt-3 space-y-3 rounded-lg border border-slate-200 p-3">
              <Field label={t('Địa chỉ đi (nơi lấy đồ)')}>
                <Input {...S('address')} placeholder={t('Số nhà, ngõ, đường, phường')} />
              </Field>
              <FloorField floor={f.fromFloor} elevator={f.fromElevator} onChange={(fromFloor, fromElevator) => setF({ ...f, fromFloor, fromElevator })} />
              <div className="flex justify-center text-slate-400">
                <ArrowDown size={18} />
              </div>
              <Field label={t('Địa chỉ đến (nơi giao đồ)')}>
                <Input {...S('toAddress')} placeholder={t('Số nhà, ngõ, đường, phường')} />
              </Field>
              <FloorField floor={f.toFloor} elevator={f.toElevator} onChange={(toFloor, toElevator) => setF({ ...f, toFloor, toElevator })} />
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <Field label={t('Quãng đường ước tính (km)')}>
                <Input type="number" min={0} max={5000} value={f.distanceKm || ''} onChange={(e) => setF({ ...f, distanceKm: Math.max(0, Math.min(5000, Math.round(Number(e.target.value) || 0))) })} />
              </Field>
              <Field label={t('Khu vực (nơi đi)')}>
                <Select value={f.areaId} onChange={(e) => setF({ ...f, areaId: e.target.value })}>
                  <option value="">{t('Chưa chọn')}</option>
                  {(areas.data ?? []).filter((a) => a.active).map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
            <Field className="mt-3" label={t('Lối vào, chỗ đỗ xe tải')}>
              <Input {...S('accessNote')} placeholder={t('Giờ cấm tải, ngõ nhỏ, gửi xe, báo bảo vệ tòa nhà…')} />
            </Field>
          </Card>
        </div>

        <div data-tour="intake-device">
          <Card title={t('Yêu cầu của khách')}>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t('Loại yêu cầu')} className="sm:col-span-2">
                <Input {...S('issue')} list="mv-requests" placeholder={t('Chuyển nhà trọn gói, chuyển văn phòng…')} />
                <datalist id="mv-requests">
                  {requests().map((d) => (
                    <option key={d} value={d} />
                  ))}
                </datalist>
              </Field>
              <Field label={t('Kỹ năng cần')} hint={t('Ví dụ tháo lắp tủ giường, đóng gói đồ dễ vỡ')}>
                <Select value={f.skillId} onChange={(e) => setF({ ...f, skillId: e.target.value })}>
                  <option value="">{t('Chưa chọn')}</option>
                  {(skills.data ?? []).filter((a) => a.active).map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label={t('Mức ưu tiên')}>
                <div className="flex flex-wrap gap-2">
                  {PRIORITIES.map((p) => (
                    <Button key={p} size="sm" variant={f.priority === p ? 'primary' : 'outline'} onClick={() => setF({ ...f, priority: p })}>
                      {t(PRIORITY_LABELS[p])}
                    </Button>
                  ))}
                </div>
              </Field>
              <Field label={t('Khách muốn chuyển lúc')} hint={t('Chuyến thật xếp ở chi tiết đơn, có kiểm tra trùng xe, trùng người')}>
                <DateTimeInput value={f.requestedAt} onChange={(v) => setF({ ...f, requestedAt: v })} defaultTime="08:00" />
              </Field>
              <Field label={t('Dự kiến chi phí (đồng)')}>
                <Input type="number" min={0} step={100000} value={f.estimate || ''} onChange={(e) => setF({ ...f, estimate: Math.max(0, Number(e.target.value) || 0) })} />
              </Field>
            </div>
          </Card>
        </div>

        <div data-tour="intake-condition" className="xl:col-span-2">
          <Card title={t('Danh sách đồ cần chuyển')}>
            <p className="mb-2 text-xs text-slate-500">{t('Bấm gợi ý để thêm nhanh, sửa số lượng và thể tích nếu cần. Danh sách sửa được tới lúc bắt đầu chở; khảo sát xong thì bổ sung ở chi tiết đơn.')}</p>
            <ItemsEditor value={items} onChange={setItems} />
            <div className="mt-4">
              <div className="mb-1 flex items-center justify-between">
                <span className="text-sm font-medium text-slate-700">{t('Ảnh khách gửi, ảnh hiện trạng')}</span>
                {photos.length < 8 && (
                  <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-sm font-semibold hover:bg-slate-50">
                    <Camera size={14} /> {t('Chụp, chọn ảnh')}
                    <input type="file" accept="image/*" capture="environment" multiple className="hidden" onChange={(e) => void addPhotos(e.target.files)} />
                  </label>
                )}
              </div>
              {photos.length > 0 && (
                <div className="grid grid-cols-4 gap-2 sm:grid-cols-8">
                  {photos.map((p, k) => (
                    <button key={k} className="aspect-square overflow-hidden rounded-lg border border-slate-200" onClick={() => setPhotos(photos.filter((_, i) => i !== k))} title={t('Bấm để bỏ ảnh')}>
                      <img src={p} alt="" className="h-full w-full object-cover" />
                    </button>
                  ))}
                </div>
              )}
            </div>
          </Card>
        </div>

        <div data-tour="intake-promise">
          <Card title={t('Cọc, ghi chú')}>
            <div className="space-y-3">
              {can('job.accept') && (
                <Field label={t('Đặt cọc')}>
                  <div className="flex gap-2">
                    <Input type="number" min={0} step={100000} value={deposit.amount || ''} onChange={(e) => setDeposit({ ...deposit, amount: Math.max(0, Number(e.target.value) || 0) })} />
                    <Select className="w-36" value={deposit.method} onChange={(e) => setDeposit({ ...deposit, method: e.target.value as PayMethod })}>
                      {PAY_METHODS.map((m) => (
                        <option key={m} value={m}>
                          {t(PAY_METHOD_LABELS[m])}
                        </option>
                      ))}
                    </Select>
                  </div>
                </Field>
              )}
              <Field label={t('Ghi chú nội bộ')}>
                <Textarea rows={2} {...S('intakeNote')} />
              </Field>
              {shop.data && shop.data.inspectionFee > 0 && (
                <p className="text-xs text-slate-500">{t('Báo khách: nếu thôi chuyển sau khảo sát, phí khảo sát là {fee}.', { fee: fmtVnd(shop.data.inspectionFee) })}</p>
              )}
              {shop.data && shop.data.depositPercent > 0 && (
                <p className="text-xs text-slate-500">{t('Cần cọc tối thiểu {p}% báo giá trước khi xếp chuyến chở.', { p: shop.data.depositPercent })}</p>
              )}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
