// SPDX-License-Identifier: GPL-3.0-or-later
// Danh sách đồ của đơn (BR-38): tên, phòng, số lượng, thể tích mỗi món (lít), dễ vỡ, cần tháo lắp, giá trị khai.
// Dùng ở màn Nhận yêu cầu và chi tiết đơn. Món đã bốc lên xe không xóa được, không giảm dưới số đã bốc (máy chủ kiểm lại).
import { Plus, Trash2 } from 'lucide-react';
import { toM3, type JobItemDto } from '@moving/shared';
import { t } from '../lib/i18n.ts';
import { Button, Input, cx } from './ui.tsx';

export interface ItemDraft {
  id?: string | null;
  name: string;
  room: string;
  qty: number;
  volumeL: number;
  fragile: boolean;
  disassembly: boolean;
  declaredValue: number;
  note: string;
  /** Số đã bốc lên xe (chỉ để khóa xóa / giảm), không gửi lên máy chủ. */
  loaded?: number;
}

// Gợi ý món hay gặp và thể tích ước lượng (lít); chỉ gọi t() lúc vẽ để đổi ngôn ngữ là đổi theo
export const ITEM_PRESETS = (): { name: string; volumeL: number; fragile?: boolean; disassembly?: boolean }[] => [
  { name: t('Thùng carton đồ dùng'), volumeL: 60 },
  { name: t('Tủ lạnh hai cánh'), volumeL: 800 },
  { name: t('Tủ lạnh nhỏ'), volumeL: 400 },
  { name: t('Máy giặt'), volumeL: 400 },
  { name: t('Giường đôi'), volumeL: 1500, disassembly: true },
  { name: t('Tủ quần áo hai cánh'), volumeL: 1200, disassembly: true },
  { name: t('Sofa ba chỗ'), volumeL: 1500 },
  { name: t('Bàn ăn kèm ghế'), volumeL: 1000 },
  { name: t('Bàn làm việc'), volumeL: 600, disassembly: true },
  { name: t('Ti vi'), volumeL: 200, fragile: true },
  { name: t('Điều hòa (cục nóng, cục lạnh)'), volumeL: 300, disassembly: true },
  { name: t('Đồ thủy tinh, gốm sứ'), volumeL: 60, fragile: true },
  { name: t('Xe máy'), volumeL: 1500 },
];

export const blankItem = (): ItemDraft => ({ name: '', room: '', qty: 1, volumeL: 0, fragile: false, disassembly: false, declaredValue: 0, note: '' });
export const fromDto = (i: JobItemDto): ItemDraft => ({ ...i, id: i.id });
/** Bỏ dòng trống, bỏ trường chỉ để hiển thị trước khi gửi. */
export const toInput = (list: ItemDraft[]) => list.filter((x) => x.name.trim()).map(({ loaded: _l, ...x }) => ({ ...x, name: x.name.trim() }));
export const totalL = (list: ItemDraft[]) => list.reduce((a, x) => a + x.qty * x.volumeL, 0);

export function ItemsEditor({ value, onChange }: { value: ItemDraft[]; onChange: (v: ItemDraft[]) => void }) {
  const set = (k: number, p: Partial<ItemDraft>) => onChange(value.map((x, i) => (i === k ? { ...x, ...p } : x)));
  const num = (v: string, max: number) => Math.max(0, Math.min(max, Math.round(Number(v) || 0)));
  const used = new Set(value.map((x) => x.name));
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5">
        {ITEM_PRESETS()
          .filter((p) => !used.has(p.name))
          .map((p) => (
            <button
              key={p.name}
              type="button"
              className="rounded-full border border-slate-300 px-2.5 py-0.5 text-xs hover:bg-slate-50"
              onClick={() => onChange([...value.filter((x) => x.name.trim()), { ...blankItem(), ...p }])}
            >
              + {p.name}
            </button>
          ))}
      </div>
      {value.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[42rem] text-sm">
            <thead className="text-left text-xs text-slate-500">
              <tr>
                <th className="py-1 font-medium">{t('Món đồ')}</th>
                <th className="w-28 py-1 font-medium">{t('Phòng')}</th>
                <th className="w-16 py-1 text-right font-medium">{t('SL')}</th>
                <th className="w-24 py-1 text-right font-medium" title={t('Thể tích mỗi món, lít (1 m³ = 1.000 lít)')}>
                  {t('Lít / món')}
                </th>
                <th className="w-14 py-1 text-center font-medium">{t('Dễ vỡ')}</th>
                <th className="w-16 py-1 text-center font-medium">{t('Tháo lắp')}</th>
                <th className="w-28 py-1 text-right font-medium">{t('Giá trị khai')}</th>
                <th className="w-8" />
              </tr>
            </thead>
            <tbody>
              {value.map((x, k) => {
                const locked = (x.loaded ?? 0) > 0;
                return (
                  <tr key={x.id ?? `n${k}`} className="border-t border-slate-100">
                    <td className="py-1 pr-1">
                      <Input className="h-8" value={x.name} onChange={(e) => set(k, { name: e.target.value })} placeholder={t('Tên món')} />
                    </td>
                    <td className="py-1 pr-1">
                      <Input className="h-8" value={x.room} onChange={(e) => set(k, { room: e.target.value })} placeholder={t('Bếp, phòng ngủ…')} />
                    </td>
                    <td className="py-1 pr-1">
                      <Input className="h-8 text-right" type="number" min={Math.max(1, x.loaded ?? 0)} value={x.qty} onChange={(e) => set(k, { qty: Math.max(1, num(e.target.value, 999)) })} />
                    </td>
                    <td className="py-1 pr-1">
                      <Input className="h-8 text-right" type="number" min={0} step={10} value={x.volumeL || ''} onChange={(e) => set(k, { volumeL: num(e.target.value, 50000) })} />
                    </td>
                    <td className="py-1 text-center">
                      <input type="checkbox" checked={x.fragile} onChange={(e) => set(k, { fragile: e.target.checked })} aria-label={t('Dễ vỡ')} />
                    </td>
                    <td className="py-1 text-center">
                      <input type="checkbox" checked={x.disassembly} onChange={(e) => set(k, { disassembly: e.target.checked })} aria-label={t('Tháo lắp')} />
                    </td>
                    <td className="py-1 pr-1">
                      <Input className="h-8 text-right" type="number" min={0} step={100000} value={x.declaredValue || ''} onChange={(e) => set(k, { declaredValue: num(e.target.value, 9_999_999_999) })} />
                    </td>
                    <td className="py-1 text-right">
                      <button
                        type="button"
                        disabled={locked}
                        className={cx('rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-rose-600', locked && 'cursor-not-allowed opacity-30')}
                        title={locked ? t('Đã bốc lên xe, không xóa được') : t('Bỏ món này')}
                        onClick={() => onChange(value.filter((_, i) => i !== k))}
                      >
                        <Trash2 size={15} />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <div className="flex items-center justify-between gap-2 text-sm">
        <Button size="sm" variant="outline" onClick={() => onChange([...value, blankItem()])}>
          <Plus size={14} /> {t('Thêm món')}
        </Button>
        <span className="text-slate-600">
          {t('{n} món, khoảng {m3} m³', { n: value.filter((x) => x.name.trim()).reduce((a, x) => a + x.qty, 0), m3: toM3(totalL(value)) })}
        </span>
      </div>
    </div>
  );
}
