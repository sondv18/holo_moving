// SPDX-License-Identifier: GPL-3.0-or-later
// Danh mục xe tải: tên, biển số, thể tích thùng (lít), tải trọng, định mức nhiên liệu. Thùng xe dùng để gợi ý xe khi báo giá,
// cảnh báo chở quá thùng khi kiểm đếm, tính hiệu suất xe và định mức nhiên liệu trong báo cáo (BR-36, BR-39, BR-41).
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Truck } from 'lucide-react';
import { toM3, type VehicleDto } from '@moving/shared';
import { api, errMsg } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { toast } from '../lib/store.ts';
import { Badge, Button, Card, Field, Input, Loading, Modal, Switch } from '../components/ui.tsx';

type Draft = Omit<VehicleDto, 'id'>;
const blank: Draft = { name: '', plate: '', capacityL: 8000, payloadKg: 1500, fuelPer100km: 12, note: '', sort: 0, active: true };

export default function Vehicles() {
  const q = useQuery({ queryKey: ['vehicles'], queryFn: () => api.get<VehicleDto[]>('/vehicles') });
  const qc = useQueryClient();
  const [edit, setEdit] = useState<VehicleDto | 'new' | null>(null);
  const toggle = async (v: VehicleDto, active: boolean) => {
    try {
      const { id: _id, ...body } = v;
      await api.put(`/vehicles/${v.id}`, { ...body, active });
      toast(active ? t('Đã bật {name}', { name: v.name }) : t('Đã tắt {name}', { name: v.name }));
    } catch (e) {
      toast(errMsg(e), 'error');
    }
    void qc.invalidateQueries({ queryKey: ['vehicles'] });
  };
  const list = q.data ?? [];
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-slate-900">{t('Xe tải')}</h1>
        <Button data-tour="vehicles-add" onClick={() => setEdit('new')}>
          <Plus size={16} /> {t('Thêm xe')}
        </Button>
      </div>
      <Card>
        <p className="mb-3 text-sm text-slate-500">
          {t('Thể tích thùng dùng để gợi ý xe khi báo giá và cảnh báo chở quá thùng khi kiểm đếm. Định mức nhiên liệu dùng để so với nhiên liệu tài xế khai trong báo cáo hiệu suất xe.')}
        </p>
        {!q.data ? (
          <Loading />
        ) : list.length === 0 ? (
          <p className="text-sm text-slate-500">{t('Chưa có xe nào. Thêm xe tải để xếp chuyến chở.')}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-slate-500">
                <tr>
                  <th className="py-2 pr-3 font-medium">{t('Xe')}</th>
                  <th className="py-2 pr-3 font-medium">{t('Biển số')}</th>
                  <th className="py-2 pr-3 text-right font-medium">{t('Thùng')}</th>
                  <th className="py-2 pr-3 text-right font-medium">{t('Tải trọng')}</th>
                  <th className="py-2 pr-3 text-right font-medium">{t('Nhiên liệu')}</th>
                  <th className="py-2 text-right font-medium">{t('Đang dùng')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {list.map((v) => (
                  <tr key={v.id} className={v.active ? '' : 'text-slate-400'}>
                    <td className="py-2 pr-3">
                      <button className="flex items-center gap-2 text-left font-semibold text-brand-700 hover:underline" onClick={() => setEdit(v)}>
                        <Truck size={16} /> {v.name}
                      </button>
                      {v.note && <div className="text-xs text-slate-500">{v.note}</div>}
                    </td>
                    <td className="py-2 pr-3">{v.plate ? <Badge>{v.plate}</Badge> : '—'}</td>
                    <td className="py-2 pr-3 text-right">{t('{n} m³', { n: toM3(v.capacityL) })}</td>
                    <td className="py-2 pr-3 text-right">{v.payloadKg ? t('{n} kg', { n: v.payloadKg }) : '—'}</td>
                    <td className="py-2 pr-3 text-right">{v.fuelPer100km ? t('{n} lít/100 km', { n: v.fuelPer100km }) : '—'}</td>
                    <td className="py-2 text-right">
                      <Switch checked={v.active} onChange={(x) => void toggle(v, x)} label={v.name} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {edit && <VehicleDialog v={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}
    </div>
  );
}

function VehicleDialog({ v, onClose }: { v: VehicleDto | null; onClose: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState<Draft>(() => (v ? { ...v } : { ...blank }));
  const [busy, setBusy] = useState(false);
  const num = (k: 'capacityL' | 'payloadKg' | 'fuelPer100km' | 'sort', max: number) => ({
    type: 'number',
    min: 0,
    value: f[k],
    onChange: (e: { target: { value: string } }) => setF({ ...f, [k]: Math.max(0, Math.min(max, Math.round(Number(e.target.value) || 0))) }),
  });
  const save = async () => {
    setBusy(true);
    try {
      const { id: _id, ...body } = { id: '', ...f };
      if (v) await api.put(`/vehicles/${v.id}`, body);
      else await api.post('/vehicles', body);
      toast(t('Đã lưu'));
      void qc.invalidateQueries({ queryKey: ['vehicles'] });
      onClose();
    } catch (e) {
      toast(errMsg(e), 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open
      onClose={onClose}
      title={v ? t('Sửa xe') : t('Thêm xe')}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('Hủy')}
          </Button>
          <Button onClick={() => void save()} loading={busy} disabled={!f.name.trim() || f.capacityL < 100}>
            {t('Lưu')}
          </Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('Tên xe')}>
          <Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder={t('Xe tải nhỏ, xe thùng 2 tấn…')} autoFocus />
        </Field>
        <Field label={t('Biển số')}>
          <Input value={f.plate} onChange={(e) => setF({ ...f, plate: e.target.value.toUpperCase() })} />
        </Field>
        <Field label={t('Thể tích thùng (lít)')} hint={t('Khoảng {n} m³', { n: toM3(f.capacityL) })}>
          <Input {...num('capacityL', 200000)} step={500} />
        </Field>
        <Field label={t('Tải trọng (kg)')}>
          <Input {...num('payloadKg', 100000)} step={100} />
        </Field>
        <Field label={t('Định mức nhiên liệu (lít/100 km)')}>
          <Input {...num('fuelPer100km', 100)} />
        </Field>
        <Field label={t('Thứ tự')}>
          <Input {...num('sort', 100000)} />
        </Field>
        <Field label={t('Ghi chú')} className="sm:col-span-2">
          <Input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder={t('Hạn đăng kiểm, giờ cấm tải…')} />
        </Field>
        <label className="flex items-center gap-2 text-sm sm:col-span-2">
          <input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} /> {t('Đang dùng')}
        </label>
      </div>
    </Modal>
  );
}
