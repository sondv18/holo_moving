// SPDX-License-Identifier: GPL-3.0-or-later
// Cài đặt: 5 tab gọn (cơ sở, bảng giá công, kỹ năng và khu vực, giao diện, tài khoản). Màn rộng dàn các khối thành nhiều cột; màn hẹp xếp dọc.
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { VN_BANKS, type NamedDto, type ShopDto } from '@moving/shared';
import { Download, FileSpreadsheet } from 'lucide-react';
import { api, download, errMsg } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { toast, useApp } from '../lib/store.ts';
import { Appearance } from '../components/Appearance.tsx';
import { LegalSummary } from '../components/Terms.tsx';
import { ServicesTab } from './Catalog.tsx';
import { OnboardingSettingsCard } from '../onboarding/index.ts';
import { Button, Card, Field, Input, Loading, PageHeader, Select, Switch, Tabs, Textarea } from '../components/ui.tsx';

type Tab = 'shop' | 'services' | 'dispatch' | 'appearance' | 'account';
const ALIAS: Record<string, Tab> = { about: 'account' };

export default function Settings() {
  const can = useApp((s) => s.can);
  // Giữ tab trên địa chỉ (?tab=): đổi ngôn ngữ vẽ lại cả ứng dụng nhưng vẫn ở đúng tab
  const [sp, setSp] = useSearchParams();
  const items: { id: Tab; label: string }[] = [
    ...(can('settings.manage') ? [{ id: 'shop' as Tab, label: t('Cơ sở') }] : []),
    ...(can('catalog.manage') ? [{ id: 'services' as Tab, label: t('Bảng giá dịch vụ') }, { id: 'dispatch' as Tab, label: t('Kỹ năng, khu vực') }] : []),
    { id: 'appearance', label: t('Giao diện & ngôn ngữ') },
    { id: 'account', label: t('Tài khoản & điều khoản') },
  ];
  const want = sp.get('tab') ?? '';
  const tab: Tab = items.find((i) => i.id === (ALIAS[want] ?? want))?.id ?? items[0]!.id;
  const setTab = (v: Tab) => setSp({ tab: v }, { replace: true });
  return (
    <div>
      <PageHeader title={t('Cài đặt')} />
      <div data-tour="settings-tabs">
        <Tabs value={tab} onChange={setTab} items={items} />
      </div>
      {tab === 'shop' && <Shop />}
      {tab === 'services' && <ServicesTab />}
      {tab === 'dispatch' && (
        <div data-tour="settings-dispatch" className="grid items-start gap-4 lg:grid-cols-2">
          <NamedList kind="skills" title={t('Kỹ năng')} hint={t('Ví dụ: Lái xe tải, Tháo lắp đồ gỗ, Đóng gói đồ dễ vỡ. Gắn cho đơn và cho người đi chuyến để gợi ý đúng người.')} />
          <NamedList kind="areas" title={t('Khu vực')} hint={t('Ví dụ: quận, phường hoặc tuyến đường. Người phụ trách khu vực nào thì được gợi ý trước.')} />
        </div>
      )}
      {tab === 'appearance' && (
        <div className="space-y-4">
          <Appearance />
          <OnboardingSettingsCard />
        </div>
      )}
      {tab === 'account' && (
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
          <Account />
          <Card title={t('Điều khoản sử dụng và miễn trừ trách nhiệm')}>
            <LegalSummary />
          </Card>
        </div>
      )}
    </div>
  );
}

// ---------- cơ sở: thông tin, quy định dịch vụ và điều phối, chuyển khoản, in; một nút Lưu cho cả tab
function Shop() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['shop'], queryFn: () => api.get<ShopDto>('/shop') });
  const [f, setF] = useState<ShopDto | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (q.data) setF(q.data);
  }, [q.data]);
  if (!f) return <Loading />;
  const dirty = JSON.stringify(f) !== JSON.stringify(q.data);
  const save = async () => {
    setBusy(true);
    try {
      await api.put('/shop', f);
      await qc.invalidateQueries({ queryKey: ['shop'] });
      toast(t('Đã lưu'));
    } catch (e) {
      toast(errMsg(e), 'error');
    } finally {
      setBusy(false);
    }
  };
  const num = (v: string) => Math.max(0, Math.round(Number(v) || 0));
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-slate-500">{t('Hiện trên giao diện, báo giá và biên bản bàn giao.')}</p>
        <Button data-tour="settings-save" onClick={save} loading={busy} disabled={!dirty}>
          {dirty ? t('Lưu thay đổi') : t('Đã lưu')}
        </Button>
      </div>
      <div className="grid items-start gap-4 xl:grid-cols-2">
        <div data-tour="settings-shop">
        <Card title={t('Thông tin cơ sở')}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t('Tên cơ sở')} className="sm:col-span-2">
              <Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
            </Field>
            <Field label={t('Địa chỉ')}>
              <Input value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} />
            </Field>
            <Field label={t('Số điện thoại')}>
              <Input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} />
            </Field>
            <Field label={t('Múi giờ')} hint={t('Dùng để tính ngày của đơn. Để trống: theo giờ của máy chạy phần mềm.')} className="sm:col-span-2">
              <Input value={f.timezone} placeholder="Asia/Ho_Chi_Minh" onChange={(e) => setF({ ...f, timezone: e.target.value })} />
            </Field>
          </div>
        </Card>
        </div>
        <div data-tour="settings-rules">
        <Card title={t('Quy định báo giá, điều phối')}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t('Phí khảo sát (đồng)')} hint={t('Thu khi khách thôi chuyển sau khảo sát.')}>
              <Input type="number" min={0} step={10000} value={f.inspectionFee} onChange={(e) => setF({ ...f, inspectionFee: num(e.target.value) })} />
            </Field>
            <Field label={t('Cọc tối thiểu trước chuyến chở (% báo giá)')} hint={t('Để 0 nếu không bắt buộc cọc. Chưa đủ cọc thì chưa xếp chuyến chở được.')}>
              <Input type="number" min={0} max={100} value={f.depositPercent} onChange={(e) => setF({ ...f, depositPercent: Math.min(100, num(e.target.value)) })} />
            </Field>
            <Field label={t('Số km miễn phí')} hint={t('Gợi ý báo giá chỉ tính km vượt quá số này.')}>
              <Input type="number" min={0} value={f.freeKm} onChange={(e) => setF({ ...f, freeKm: num(e.target.value) })} />
            </Field>
            <Field label={t('Mỗi nhân công bốc khoảng (lít đồ)')} hint={t('Dùng để gợi ý số nhân công từ tổng khối lượng đồ. 1 m³ = 1.000 lít.')}>
              <Input type="number" min={500} step={500} value={f.litersPerWorker} onChange={(e) => setF({ ...f, litersPerWorker: Math.max(500, num(e.target.value)) })} />
            </Field>
            <Field label={t('Giờ chạy chuẩn của xe mỗi ngày')} hint={t('Mẫu số khi tính công suất xe trong báo cáo.')}>
              <Input type="number" min={1} max={24} value={f.vehicleHoursPerDay} onChange={(e) => setF({ ...f, vehicleHoursPerDay: Math.max(1, Math.min(24, num(e.target.value))) })} />
            </Field>
            <Field label={t('Thời gian di chuyển, quay xe tối thiểu (phút)')} hint={t('Hai chuyến của cùng người hoặc cùng xe phải cách nhau ít nhất chừng này; dùng để chặn trùng lịch.')}>
              <Input type="number" min={0} max={240} value={f.travelBufferMin} onChange={(e) => setF({ ...f, travelBufferMin: Math.min(240, num(e.target.value)) })} />
            </Field>
            <Field label={t('Thời lượng một chuyến mặc định (phút)')}>
              <Input type="number" min={15} max={720} step={15} value={f.visitMinutes} onChange={(e) => setF({ ...f, visitMinutes: Math.max(15, Math.min(720, num(e.target.value))) })} />
            </Field>
            <Field label={t('Điều khoản in trên báo giá, biên bản')} className="sm:col-span-2">
              <Textarea rows={3} value={f.intakeTerms} onChange={(e) => setF({ ...f, intakeTerms: e.target.value })} />
            </Field>
          </div>
        </Card>
        </div>
        <Card title={t('Tài khoản nhận chuyển khoản')}>
          <p className="mb-3 text-sm text-slate-500">{t('Khi khách chuyển khoản, màn bàn giao hiện mã VietQR đúng số tiền. Mã tạo ngay trên máy, không cần mạng.')}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t('Ngân hàng')}>
              <Select value={f.bankBin} onChange={(e) => setF({ ...f, bankBin: e.target.value })}>
                <option value="">{t('Chưa chọn')}</option>
                {VN_BANKS.map((b) => (
                  <option key={b.bin} value={b.bin}>
                    {b.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={t('Số tài khoản')}>
              <Input value={f.bankAccountNo} onChange={(e) => setF({ ...f, bankAccountNo: e.target.value.trim() })} />
            </Field>
            <Field label={t('Tên chủ tài khoản')} className="sm:col-span-2">
              <Input value={f.bankAccountName} onChange={(e) => setF({ ...f, bankAccountName: e.target.value.toUpperCase() })} />
            </Field>
          </div>
        </Card>
        <Card title={t('In báo giá, biên bản')}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t('Khổ giấy máy in nhiệt')}>
              <Select value={f.paperWidth} onChange={(e) => setF({ ...f, paperWidth: e.target.value as '80' | '58' })}>
                <option value="80">80 mm (K80)</option>
                <option value="58">58 mm (K58)</option>
              </Select>
            </Field>
            <label className="flex items-center gap-2 self-end pb-2 text-sm">
              <input type="checkbox" checked={f.autoPrint} onChange={(e) => setF({ ...f, autoPrint: e.target.checked })} /> {t('Tự in phiếu nhận yêu cầu sau khi lưu')}
            </label>
            <Field label={t('Lời chào cuối trang in')} className="sm:col-span-2">
              <Input value={f.receiptFooter} onChange={(e) => setF({ ...f, receiptFooter: e.target.value })} />
            </Field>
          </div>
        </Card>
        <OrdersExcel />
      </div>
    </div>
  );
}

// ---------- Excel đơn hằng ngày: lưu tự động cạnh bản sao lưu, giữ vài bản gần nhất
const size = (b: number) => (b > 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.ceil(b / 1024)} KB`);
type OrdersExcelDto = { enabled: boolean; keep: number; items: { name: string; size: number; createdAt: number }[] };

function OrdersExcel() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['orders-excel'], queryFn: () => api.get<OrdersExcelDto>('/admin/orders-excel') });
  const [busy, setBusy] = useState(false);
  const toggle = async (on: boolean) => {
    setBusy(true);
    try {
      qc.setQueryData(['orders-excel'], await api.put<OrdersExcelDto>('/admin/orders-excel', { enabled: on }));
      toast(on ? t('Đã bật xuất Excel đơn hàng hằng ngày') : t('Đã tắt xuất Excel đơn hàng hằng ngày'));
    } catch (e) {
      toast(errMsg(e), 'error');
    } finally {
      setBusy(false);
    }
  };
  const d = q.data;
  return (
    <Card title={t('Excel đơn hàng hằng ngày')}>
      <div className="space-y-3 text-sm" data-tour="orders-excel">
        <div className="flex items-start gap-3">
          <Switch checked={d?.enabled ?? true} disabled={!d || busy} onChange={(v) => void toggle(v)} label={t('Xuất Excel danh sách đơn hàng mỗi ngày')} />
          <div>
            <div className="font-medium">{t('Xuất Excel danh sách đơn hàng mỗi ngày')}</div>
            <p className="text-slate-500">
              {t('Sau mỗi ngày làm việc, tự lưu file Excel các đơn của ngày đó cạnh bản sao lưu. Giữ {n} bản gần nhất. Mở được bằng Excel hoặc Google Sheets mà không cần phần mềm.', { n: d?.keep ?? 5 })}
            </p>
          </div>
        </div>
        {(d?.items.length ?? 0) > 0 ? (
          <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 dark:divide-slate-700 dark:border-slate-700">
            {d!.items.map((f) => (
              <li key={f.name} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                <span className="flex items-center gap-2 font-mono text-xs">
                  <FileSpreadsheet size={14} className="text-emerald-600" /> {f.name}
                </span>
                <span className="flex items-center gap-3">
                  <span className="text-xs text-slate-500">{size(f.size)}</span>
                  <Button size="sm" variant="secondary" onClick={() => void download(`/admin/orders-excel/${encodeURIComponent(f.name)}/download`, f.name).catch((e) => toast(errMsg(e), 'error'))}>
                    <Download size={14} /> {t('Tải về')}
                  </Button>
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-slate-500">{t('Chưa có file nào. File của một ngày được tạo sau khi ngày đó kết thúc (ngày không có đơn thì không tạo file).')}</p>
        )}
      </div>
    </Card>
  );
}

// ---------- tài khoản
function Account() {
  const me = useApp((s) => s.me)!;
  const [f, setF] = useState({ current: '', next: '', next2: '' });
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (f.next !== f.next2) return toast(t('Hai mật khẩu không khớp'), 'error');
    setBusy(true);
    try {
      await api.post('/auth/password', { current: f.current, next: f.next });
      setF({ current: '', next: '', next2: '' });
      toast(t('Đã đổi mật khẩu'));
    } catch (e) {
      toast(errMsg(e), 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card title={t('Đổi mật khẩu · {name}', { name: `${me.fullName} (@${me.username})` })}>
      <div className="space-y-3">
        <Field label={t('Mật khẩu hiện tại')}>
          <Input type="password" value={f.current} onChange={(e) => setF({ ...f, current: e.target.value })} autoComplete="current-password" />
        </Field>
        <Field label={t('Mật khẩu mới')}>
          <Input type="password" value={f.next} onChange={(e) => setF({ ...f, next: e.target.value })} autoComplete="new-password" />
        </Field>
        <Field label={t('Nhập lại mật khẩu mới')}>
          <Input type="password" value={f.next2} onChange={(e) => setF({ ...f, next2: e.target.value })} autoComplete="new-password" />
        </Field>
        <Button onClick={save} loading={busy} disabled={!f.current || f.next.length < 8}>
          {t('Đổi mật khẩu')}
        </Button>
      </div>
    </Card>
  );
}

/** Danh mục tên ngắn (kỹ năng, khu vực): thêm, đổi tên, ngưng dùng. */
function NamedList({ kind, title, hint }: { kind: 'skills' | 'areas'; title: string; hint: string }) {
  const qc = useQueryClient();
  const list = useQuery({ queryKey: [kind], queryFn: () => api.get<NamedDto[]>(`/${kind}`) });
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
      await qc.invalidateQueries({ queryKey: [kind] });
      toast(t('Đã lưu'));
      return true;
    } catch (e) {
      toast(errMsg(e), 'error');
      return false;
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card title={title}>
      <p className="mb-3 text-sm text-slate-500">{hint}</p>
      <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 text-sm">
        {(list.data ?? []).map((x) => (
          <li key={x.id} className="flex items-center gap-2 px-3 py-1.5">
            <Input
              className="h-8 flex-1"
              defaultValue={x.name}
              onBlur={(e) => e.target.value.trim() && e.target.value.trim() !== x.name && void save(() => api.put(`/${kind}/${x.id}`, { ...x, name: e.target.value.trim() }))}
            />
            <label className="flex items-center gap-1 text-xs text-slate-600">
              <input type="checkbox" checked={x.active} onChange={(e) => void save(() => api.put(`/${kind}/${x.id}`, { ...x, active: e.target.checked }))} /> {t('Đang dùng')}
            </label>
          </li>
        ))}
        {list.data && !list.data.length && <li className="px-3 py-2 text-slate-500">{t('Chưa có mục nào.')}</li>}
      </ul>
      <div className="mt-3 flex gap-2">
        <Input value={name} onChange={(e) => setName(e.target.value)} placeholder={t('Tên mới')} className="h-9" />
        <Button
          size="sm"
          loading={busy}
          disabled={!name.trim()}
          onClick={async () => {
            if (await save(() => api.post(`/${kind}`, { name: name.trim(), sort: (list.data?.length ?? 0) + 1, active: true }))) setName('');
          }}
        >
          {t('Thêm')}
        </Button>
      </div>
    </Card>
  );
}
