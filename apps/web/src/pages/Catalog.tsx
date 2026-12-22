// SPDX-License-Identifier: GPL-3.0-or-later
// Cài đặt: bảng giá dịch vụ chuyển nhà theo đơn vị tính (chuyến, m³, nhân công, tầng, km, giờ chờ, món); người đi chuyến ở màn Nhân viên.
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { SERVICE_UNITS, SERVICE_UNIT_LABELS, type ServiceDto, type ServiceUnit } from '@moving/shared';
import { api, errMsg } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { fmtVnd } from '../lib/format.ts';
import { toast } from '../lib/store.ts';
import { Button, Card, Field, Input, Loading, Modal, Select, Switch, cx } from '../components/ui.tsx';

function useSave(after: () => void) {
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
      toast(t('Đã lưu'));
      after();
    } catch (e) {
      toast(errMsg(e), 'error');
    } finally {
      setBusy(false);
    }
  };
  return { busy, run };
}

const Footer = ({ onClose, onSave, busy }: { onClose: () => void; onSave: () => void; busy: boolean }) => (
  <>
    <Button variant="ghost" onClick={onClose}>
      {t('Hủy')}
    </Button>
    <Button onClick={onSave} loading={busy}>
      {t('Lưu')}
    </Button>
  </>
);

// ---------- bảng giá dịch vụ
export function ServicesTab() {
  const q = useQuery({ queryKey: ['services'], queryFn: () => api.get<ServiceDto[]>('/services') });
  const qc = useQueryClient();
  const [edit, setEdit] = useState<ServiceDto | 'new' | null>(null);
  // Bật/tắt nhanh: đổi ngay trên màn hình rồi lưu; lỗi thì trả lại như cũ
  const toggle = async (s: ServiceDto, active: boolean) => {
    qc.setQueryData<ServiceDto[]>(['services'], (old) => old?.map((x) => (x.id === s.id ? { ...x, active } : x)));
    try {
      const { id: _id, ...body } = s;
      await api.put(`/services/${s.id}`, { ...body, active });
      toast(active ? t('Đã bật {name}', { name: s.name }) : t('Đã tắt {name}, không hiện khi báo giá', { name: s.name }));
    } catch (e) {
      toast(errMsg(e), 'error');
    }
    void qc.invalidateQueries({ queryKey: ['services'] });
      };
  // Khung và nút Thêm có ngay từ lúc vào màn (hướng dẫn trỏ tới nút này kể cả khi dữ liệu chưa về)
  const data = q.data ?? [];
  const byGroup = new Map<string, ServiceDto[]>();
  // Giữ nguyên chỗ khi bật/tắt (máy chủ xếp dịch vụ tắt xuống cuối)
  const sorted = [...data].sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name, 'vi'));
  for (const x of sorted) byGroup.set(x.groupName, [...(byGroup.get(x.groupName) ?? []), x]);
  const groups = [...byGroup.entries()];
  return (
    <Card title={t('Bảng giá dịch vụ')} actions={<Button data-tour="services-add" onClick={() => setEdit('new')}>{t('+ Thêm dịch vụ')}</Button>}>
      <p className="mb-3 text-sm text-slate-500">
        {t('Dịch vụ dùng khi lập báo giá và ghi phát sinh, giá theo đơn vị tính. Gợi ý báo giá dùng dịch vụ đầu tiên của mỗi đơn vị (chuyến, m³, nhân công, tầng, km).')}{' '}
        {t('Hoa hồng tính cho người phụ trách đơn, chốt lúc bàn giao.')} {t('Công tắc bên phải: tắt dịch vụ không còn làm, đơn cũ vẫn giữ.')}
      </p>
      {!q.data ? (
        <Loading />
      ) : data.length === 0 ? (
        <p className="text-sm text-slate-500">{t('Chưa có dịch vụ nào.')}</p>
      ) : (
        // Màn rộng: mỗi nhóm một cột
        <div className="grid items-start gap-4 lg:grid-cols-2 2xl:grid-cols-3">
          {groups.map(([g, list]) => (
            <div key={g} className="rounded-lg border border-slate-200">
              <div className="border-b border-slate-100 bg-slate-50 px-3 py-1.5 text-sm font-semibold text-slate-600">
                {g || t('Khác')} <span className="font-normal text-slate-400">· {list.length}</span>
              </div>
              <div className="divide-y divide-slate-100">
                {list.map((s) => (
                  <div key={s.id} className="flex items-center gap-3 px-3 py-2 hover:bg-slate-50">
                    <button className={cx('flex min-w-0 flex-1 items-center gap-3 text-left', !s.active && 'opacity-50')} onClick={() => setEdit(s)}>
                      <span className="min-w-0 flex-1 truncate font-medium">{s.name}</span>
                      <span className="text-right text-xs text-slate-500">
                        {s.commissionKind === 'percent' ? `${s.commissionValue}%` : fmtVnd(s.commissionValue)}
                      </span>
                      <span className="w-32 text-right font-semibold">
                        {fmtVnd(s.price)}
                        <span className="font-normal text-slate-400"> / {t(SERVICE_UNIT_LABELS[s.unit])}</span>
                      </span>
                    </button>
                    <Switch checked={s.active} onChange={(v) => void toggle(s, v)} label={s.active ? t('Đang bán, bấm để tắt') : t('Đã tắt, bấm để bật')} />
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
      {edit && <ServiceDialog s={edit === 'new' ? null : edit} groups={[...new Set(data.map((x) => x.groupName).filter(Boolean))]} onClose={() => setEdit(null)} />}
    </Card>
  );
}

function ServiceDialog({ s, groups, onClose }: { s: ServiceDto | null; groups: string[]; onClose: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState({
    name: s?.name ?? '',
    groupName: s?.groupName ?? '',
    price: s?.price ?? 0,
    commissionKind: s?.commissionKind ?? 'percent',
    commissionValue: s?.commissionValue ?? 0,
    unit: (s?.unit ?? 'trip') as ServiceUnit,
    sort: s?.sort ?? 0,
    active: s?.active ?? true,
  });
  const { busy, run } = useSave(() => {
    void qc.invalidateQueries({ queryKey: ['services'] });
    onClose();
  });
  const save = () => run(() => (s ? api.put(`/services/${s.id}`, f) : api.post('/services', f)));
  const num = (v: string) => Math.max(0, Number(v) || 0);
  return (
    <Modal open onClose={onClose} title={s ? t('Sửa dịch vụ') : t('Thêm dịch vụ')} footer={<Footer onClose={onClose} onSave={save} busy={busy} />}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('Tên dịch vụ')} className="sm:col-span-2">
          <Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoFocus />
        </Field>
        <Field label={t('Nhóm')} hint={t('Ví dụ: Xe tải, Nhân công, Phát sinh')}>
          <Input value={f.groupName} list="sv-groups" onChange={(e) => setF({ ...f, groupName: e.target.value })} />
          <datalist id="sv-groups">
            {groups.map((g) => (
              <option key={g} value={g} />
            ))}
          </datalist>
        </Field>
        <Field label={t('Giá (đồng)')}>
          <Input type="number" min={0} step={1000} value={f.price} onChange={(e) => setF({ ...f, price: num(e.target.value) })} />
        </Field>
        <Field label={t('Cách tính hoa hồng')}>
          <Select value={f.commissionKind} onChange={(e) => setF({ ...f, commissionKind: e.target.value as 'percent' | 'fixed' })}>
            <option value="percent">{t('Phần trăm tiền dịch vụ')}</option>
            <option value="fixed">{t('Số tiền cố định mỗi lần')}</option>
          </Select>
        </Field>
        <Field label={f.commissionKind === 'percent' ? t('Phần trăm (%)') : t('Số tiền (đồng)')}>
          <Input type="number" min={0} value={f.commissionValue} onChange={(e) => setF({ ...f, commissionValue: num(e.target.value) })} />
        </Field>
        <Field label={t('Đơn vị tính')}>
          <Select value={f.unit} onChange={(e) => setF({ ...f, unit: e.target.value as ServiceUnit })}>
            {SERVICE_UNITS.map((u) => (
              <option key={u} value={u}>
                {t(SERVICE_UNIT_LABELS[u])}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('Thứ tự hiển thị')}>
          <Input type="number" min={0} value={f.sort} onChange={(e) => setF({ ...f, sort: num(e.target.value) })} />
        </Field>
        <label className="flex items-center gap-2 self-end pb-2 text-sm">
          <input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} /> {t('Đang dùng')}
        </label>
      </div>
    </Modal>
  );
}
