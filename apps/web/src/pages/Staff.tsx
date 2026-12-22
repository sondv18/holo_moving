// SPDX-License-Identifier: GPL-3.0-or-later
// Nhân viên: một danh sách chung cho người đi chuyến (tài xế, thợ bốc xếp, được xếp chuyến) và tài khoản đăng nhập.
// Một người có thể đi chuyến, có tài khoản, hoặc cả hai (xem chuyến, đơn và tiền công của mình).
// Người đi chuyến khai lái xe tải hay không, kỹ năng, khu vực, đơn giá giờ công để điều phối gợi ý đúng người và tính tiền giờ công.
import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ROLE_LABELS, type CommissionKind, type NamedDto, type ServiceDto, type StaffDto, type StaffRateDto, type StaffSalaryDto, type UserDto } from '@moving/shared';
import { api, errMsg } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { fmtAgo, fmtVnd, todayIso } from '../lib/format.ts';
import { toast, useApp } from '../lib/store.ts';
import { Badge, Button, Card, Field, Input, Loading, Modal, PageHeader, Select, cx } from '../components/ui.tsx';

type Person = { staff: StaffDto | null; user: UserDto | null };
type Role = 'manager' | 'dispatcher' | 'tech' | 'storekeeper';

export default function Staff() {
  const staff = useQuery({ queryKey: ['staff'], queryFn: () => api.get<StaffDto[]>('/staff') });
  const users = useQuery({ queryKey: ['users'], queryFn: () => api.get<UserDto[]>('/users') });
  const canPay = useApp((x) => x.can)('payroll.manage');
  const salaries = useQuery({ queryKey: ['staff-salary', 'all'], queryFn: () => api.get<Record<string, number>>('/staff-salaries'), enabled: canPay });
  const skills = useQuery({ queryKey: ['skills'], queryFn: () => api.get<NamedDto[]>('/skills') });
  const areas = useQuery({ queryKey: ['areas'], queryFn: () => api.get<NamedDto[]>('/areas') });
  const [edit, setEdit] = useState<Person | 'new' | null>(null);
  if (!staff.data || !users.data) return <Loading />;
  const skillName = new Map((skills.data ?? []).map((x) => [x.id, x.name]));
  const areaName = new Map((areas.data ?? []).map((x) => [x.id, x.name]));

  const byId = new Map(users.data.map((u) => [u.id, u]));
  const linked = new Set(staff.data.map((s) => s.userId).filter(Boolean));
  const people: Person[] = [
    ...staff.data.map((s) => ({ staff: s, user: s.userId ? (byId.get(s.userId) ?? null) : null })),
    ...users.data.filter((u) => !linked.has(u.id)).map((u) => ({ staff: null, user: u })),
  ];
  // Người đang làm lên trước
  const working = (p: Person) => (p.staff ? p.staff.active : !!p.user?.active);
  people.sort((a, b) => Number(working(b)) - Number(working(a)));

  return (
    <div>
      <PageHeader title={t('Nhân viên')} actions={<Button data-tour="staff-add" onClick={() => setEdit('new')}>{t('+ Thêm nhân viên')}</Button>} />
      <div data-tour="staff-list">
      <Card>
        <p className="mb-3 text-sm text-slate-500">
          {t(
            'Tài xế và thợ bốc xếp được xếp chuyến, có giờ công. Đánh dấu Lái xe tải cho người được chọn làm tài xế; khai kỹ năng, khu vực để màn Lịch chuyến gợi ý đúng người. Quản lý, điều phối, thủ kho cũng khai ở đây để lưu số điện thoại, lương cứng. Tài khoản đăng nhập không bắt buộc. Người nghỉ việc thì bỏ chọn Đang làm, lịch sử vẫn giữ.',
          )}
        </p>
        <div className="divide-y divide-slate-100">
          <div className="hidden items-center gap-3 pb-1.5 text-xs font-medium text-slate-400 sm:flex">
            <span className="flex-1">{t('Tên')}</span>
            <span className="w-32">{t('Số điện thoại')}</span>
            {canPay && <span className="w-32 text-right">{t('Lương cứng/tháng')}</span>}
            <span className="w-44" />
            <span className="w-28" />
          </div>
          {people.map((p) => {
            const name = p.staff?.name ?? p.user!.fullName;
            return (
              <button key={p.staff?.id ?? p.user!.id} className="flex w-full flex-wrap items-center gap-3 py-2 text-left hover:bg-slate-50" onClick={() => setEdit(p)}>
                <div className="min-w-0 flex-1">
                  <div className="font-medium">
                    {name} {!working(p) && <Badge>{t('Nghỉ việc')}</Badge>}
                  </div>
                  <div className="text-xs text-slate-500">{p.user ? `@${p.user.username}` : t('Không có tài khoản đăng nhập')}</div>
                  {p.staff?.isTech && (p.staff.skillIds.length > 0 || p.staff.areaIds.length > 0) && (
                    <div className="mt-0.5 text-xs text-slate-500">
                      {[...p.staff.skillIds.map((x) => skillName.get(x)), ...p.staff.areaIds.map((x) => areaName.get(x))].filter(Boolean).join(' · ')}
                    </div>
                  )}
                </div>
                <span className="w-32 text-sm text-slate-600 tabular">{p.staff?.phone || <span className="text-slate-300">—</span>}</span>
                {canPay && (
                  <span className="w-32 text-right text-sm tabular" title={t('Lương cứng mỗi tháng')}>
                    {p.staff && salaries.data?.[p.staff.id] ? <b className="font-semibold">{fmtVnd(salaries.data[p.staff.id]!)}</b> : <span className="text-slate-300">—</span>}
                  </span>
                )}
                <span className="flex w-44 flex-wrap justify-end gap-1">
                  {p.staff?.isTech && <Badge color="slate">{p.staff.isDriver ? t('Tài xế') : t('Thợ bốc xếp')}</Badge>}
                  {p.user && p.user.role !== 'tech' && <Badge color="brand">{t(ROLE_LABELS[p.user.role])}</Badge>}
                  {p.user && p.user.role !== 'owner' && !p.user.active && working(p) && <Badge>{t('Đã khóa đăng nhập')}</Badge>}
                </span>
                <span className="w-28 text-right text-xs text-slate-500">{p.user ? (p.user.lastLoginAt ? fmtAgo(p.user.lastLoginAt) : t('chưa đăng nhập')) : ''}</span>
              </button>
            );
          })}
          {people.length === 0 && <p className="py-2 text-sm text-slate-500">{t('Chưa có nhân viên nào.')}</p>}
        </div>
      </Card>
      </div>
      {edit && <PersonDialog p={edit === 'new' ? { staff: null, user: null } : edit} onClose={() => setEdit(null)} />}
    </div>
  );
}

function PersonDialog({ p, onClose }: { p: Person; onClose: () => void }) {
  const qc = useQueryClient();
  const { staff: s, user: u } = p;
  const owner = u?.role === 'owner';
  const [name, setName] = useState(s?.name ?? u?.fullName ?? '');
  const [phone, setPhone] = useState(s?.phone ?? '');
  const [isTech, setIsTech] = useState(s ? s.isTech : !u);
  const [working, setWorking] = useState(s?.active ?? true);
  const [hasLogin, setHasLogin] = useState(!!u);
  const [username, setUsername] = useState(u?.username ?? '');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<Role>(u && u.role !== 'owner' ? u.role : 'tech');
  const [canLogin, setCanLogin] = useState(u?.active ?? true);
  const [skillIds, setSkillIds] = useState<string[]>(s?.skillIds ?? []);
  const [areaIds, setAreaIds] = useState<string[]>(s?.areaIds ?? []);
  const [hourlyRate, setHourlyRate] = useState(s?.hourlyRate ?? 0);
  const [isDriver, setIsDriver] = useState(s?.isDriver ?? false);
  const skills = useQuery({ queryKey: ['skills'], queryFn: () => api.get<NamedDto[]>('/skills') });
  const areas = useQuery({ queryKey: ['areas'], queryFn: () => api.get<NamedDto[]>('/areas') });
  const [busy, setBusy] = useState(false);
  // Lương cứng mỗi tháng (tài xế, thợ, quản lý, điều phối, thủ kho): chỉ người quản lý tiền công xem và sửa; đổi mức thì chọn ngày áp dụng
  const canPay = useApp((x) => x.can)('payroll.manage') && !owner;
  const salary = useQuery({ queryKey: ['staff-salary', s?.id], queryFn: () => api.get<StaffSalaryDto>(`/staff/${s!.id}/salary`), enabled: !!s && canPay });
  const [pay, setPay] = useState<number | null>(s ? null : 0);
  const [payFrom, setPayFrom] = useState(todayIso());
  useEffect(() => {
    if (salary.data) setPay(salary.data.amount);
  }, [salary.data]);
  const payChanged = pay !== null && pay !== (salary.data?.amount ?? 0);

  const services = useQuery({ queryKey: ['services'], queryFn: () => api.get<ServiceDto[]>('/services') });
  const rates = useQuery({ queryKey: ['staff-rates', s?.id], queryFn: () => api.get<StaffRateDto[]>(`/staff/${s!.id}/rates`), enabled: !!s });
  // Hoa hồng riêng: serviceId → {kind, value}; không có = dùng mức chung của dịch vụ
  const [own, setOwn] = useState<Record<string, { kind: CommissionKind; value: number }> | null>(s ? null : {});
  useEffect(() => {
    if (rates.data) setOwn(Object.fromEntries(rates.data.map((r) => [r.serviceId, { kind: r.kind, value: r.value }])));
  }, [rates.data]);

  const showRates = isTech && !!own && !!services.data?.some((sv) => sv.active);
  const save = async () => {
    setBusy(true);
    try {
      // Tài khoản trước (dễ lỗi nhất: trùng tên đăng nhập, mật khẩu ngắn), rồi mới tới hồ sơ nhân viên gắn với tài khoản đó
      let userId = u?.id ?? null;
      if (hasLogin) {
        const body = { username, fullName: name, role, password: password || undefined, active: working ? canLogin : false };
        const r = u ? await api.put<UserDto>(`/users/${u.id}`, body) : await api.post<UserDto>('/users', body);
        userId = r.id;
      }
      // Mọi nhân viên đều có hồ sơ (SĐT, lương cứng, tiền công); chỉ người đi chuyến mới được xếp chuyến
      if (!owner || isTech || s) {
        const body = { name, phone, userId, sort: s?.sort ?? 0, active: working, isTech, isDriver, skillIds, areaIds, hourlyRate };
        const r = s ? await api.put<StaffDto>(`/staff/${s.id}`, body) : await api.post<StaffDto>('/staff', body);
        if (own && Object.keys(own).length + (rates.data?.length ?? 0) > 0) await api.put(`/staff/${r.id}/rates`, { rates: Object.entries(own).map(([serviceId, x]) => ({ serviceId, ...x })) });
        if (canPay && working && payChanged) await api.put(`/staff/${r.id}/salary`, { amount: pay, from: payFrom });
      }
      for (const k of ['staff', 'users', 'staff-rates', 'staff-salary', 'payroll', 'schedule', 'suggest']) void qc.invalidateQueries({ queryKey: [k] });
      toast(t('Đã lưu'));
      onClose();
    } catch (e) {
      toast(errMsg(e), 'error');
      // Có thể tài khoản đã tạo xong mà hồ sơ lỗi: tải lại để danh sách đúng
      void qc.invalidateQueries({ queryKey: ['users'] });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={s || u ? t('Sửa nhân viên') : t('Thêm nhân viên')}
      wide={showRates}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('Hủy')}
          </Button>
          <Button onClick={save} loading={busy}>
            {t('Lưu')}
          </Button>
        </>
      }
    >
      <div className={showRates ? 'grid gap-6 md:grid-cols-2' : ''}>
        <div className="space-y-3">
          <Field label={t('Tên')} hint={isTech ? t('Tên ngắn, dễ đọc trên lịch chuyến') : undefined}>
            <Input value={name} onChange={(e) => setName(e.target.value)} autoFocus />
          </Field>
          {(!owner || isTech || s) && (
            <Field label={t('Số điện thoại')}>
              <Input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
            </Field>
          )}
          <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={isTech} onChange={(e) => setIsTech(e.target.checked)} /> {t('Đi chuyến (tài xế, thợ bốc xếp, được xếp chuyến)')}
            </label>
            {!owner && (
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={working} onChange={(e) => setWorking(e.target.checked)} /> {t('Đang làm')}
              </label>
            )}
          </div>

          {isTech && (
            <div className="space-y-2 rounded-lg border border-slate-200 p-3">
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={isDriver} onChange={(e) => setIsDriver(e.target.checked)} /> {t('Lái xe tải (được chọn làm tài xế chuyến chở)')}
              </label>
              <Field label={t('Kỹ năng')}>
                <Chips all={skills.data ?? []} value={skillIds} onChange={setSkillIds} />
              </Field>
              <Field label={t('Khu vực phụ trách')}>
                <Chips all={areas.data ?? []} value={areaIds} onChange={setAreaIds} />
              </Field>
              {canPay && (
                <Field label={t('Đơn giá giờ công (đồng/giờ)')} hint={t('Tiền giờ công = số phút check-in đến check-out × đơn giá. Để 0 nếu chỉ tính hoa hồng.')}>
                  <Input type="number" min={0} step={5000} value={hourlyRate || ''} placeholder="0" onChange={(e) => setHourlyRate(Math.max(0, Number(e.target.value) || 0))} />
                </Field>
              )}
            </div>
          )}

          {canPay && working && pay !== null && (
            <div className="rounded-lg border border-slate-200 p-3">
              <div className="flex flex-wrap items-end gap-3">
                <Field label={t('Lương cứng mỗi tháng (đồng)')} className="min-w-40 flex-1">
                  <Input type="number" min={0} step={100000} value={pay || ''} placeholder={t('Không có')} onChange={(e) => setPay(Math.max(0, Number(e.target.value) || 0))} />
                </Field>
                {payChanged && (
                  <Field label={t('Áp dụng từ ngày')}>
                    <Input type="date" value={payFrom} onChange={(e) => setPayFrom(e.target.value)} className="w-40!" />
                  </Field>
                )}
              </div>
              <p className="mt-1.5 text-xs text-slate-500">
                {t('Bảng tiền công chia theo ngày: trọn tháng nhận đủ, kỳ ngắn hơn nhận theo số ngày. Đổi mức chỉ tính từ ngày áp dụng, kỳ trước giữ nguyên.')}
              </p>
              {salary.data && salary.data.history.length > 0 && (
                <details className="mt-1.5 text-xs text-slate-500">
                  <summary className="cursor-pointer">{t('Lịch sử lương cứng')}</summary>
                  <ul className="mt-1 space-y-0.5">
                    {salary.data.history.map((h) => (
                      <li key={h.from}>
                        {t('Từ {day}: {amount}', { day: h.from, amount: h.amount ? fmtVnd(h.amount) : t('không có') })}
                        {h.by && <span className="text-slate-400"> · {h.by}</span>}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </div>
          )}

          <div className="rounded-lg border border-slate-200 p-3">
            <label className="flex items-center gap-2 text-sm font-medium">
              <input type="checkbox" checked={hasLogin} disabled={!!u} onChange={(e) => setHasLogin(e.target.checked)} /> {t('Có tài khoản đăng nhập')}
            </label>
            {hasLogin && (
              <div className="mt-3 space-y-3">
                <Field label={t('Tên đăng nhập')}>
                  <Input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="off" />
                </Field>
                <Field label={u ? t('Mật khẩu mới (để trống nếu không đổi)') : t('Mật khẩu (tối thiểu 8 ký tự)')}>
                  <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" />
                </Field>
                {!owner && (
                  <>
                    <Field label={t('Vai trò')}>
                      <Select value={role} onChange={(e) => setRole(e.target.value as Role)}>
                        <option value="manager">{t('Quản lý (điều phối, sửa giá, bồi thường, hủy đơn, kho, thu chi, báo cáo)')}</option>
                        <option value="dispatcher">{t('Tiếp nhận, điều phối (nhận yêu cầu, xếp chuyến, xe, đội, đối soát tài xế)')}</option>
                        <option value="tech">{t('Tài xế, thợ bốc xếp (check-in, khảo sát, báo giá, kiểm đếm, bàn giao)')}</option>
                        <option value="storekeeper">{t('Thủ kho (vật tư đóng gói, nhập kho, kiểm kê)')}</option>
                      </Select>
                    </Field>
                    {working && (
                      <label className="flex items-center gap-2 text-sm">
                        <input type="checkbox" checked={canLogin} onChange={(e) => setCanLogin(e.target.checked)} /> {t('Cho phép đăng nhập')}
                      </label>
                    )}
                  </>
                )}
              </div>
            )}
          </div>
        </div>
        {showRates && own && services.data && (
          <div className="md:border-l md:border-slate-100 md:pl-6">
            <div className="mb-1 text-sm font-medium text-slate-700">{t('Hoa hồng riêng của người này')}</div>
            <p className="mb-2 text-xs text-slate-500">{t('Để trống thì dùng mức chung của dịch vụ. Hoa hồng chốt lúc bàn giao.')}</p>
            <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 text-sm">
              {services.data
                .filter((sv) => sv.active)
                .map((sv) => {
                  const o = own[sv.id];
                  const set = (x: { kind: CommissionKind; value: number } | null) => {
                    const n = { ...own };
                    if (x) n[sv.id] = x;
                    else delete n[sv.id];
                    setOwn(n);
                  };
                  return (
                    <li key={sv.id} className="flex items-center gap-2 px-2 py-1.5">
                      <span className="flex-1 truncate">{sv.name}</span>
                      <span className="w-20 text-right text-xs text-slate-400">{sv.commissionKind === 'percent' ? `${sv.commissionValue}%` : fmtVnd(sv.commissionValue)}</span>
                      <Input
                        type="number"
                        min={0}
                        value={o ? o.value : ''}
                        placeholder={t('chung')}
                        onChange={(e) => set(e.target.value === '' ? null : { kind: o?.kind ?? sv.commissionKind, value: Math.max(0, Number(e.target.value) || 0) })}
                        className="h-8 w-24!"
                      />
                      <Select value={o?.kind ?? sv.commissionKind} disabled={!o} onChange={(e) => o && set({ ...o, kind: e.target.value as CommissionKind })} className="h-8 w-20! text-xs">
                        <option value="percent">%</option>
                        <option value="fixed">đ</option>
                      </Select>
                    </li>
                  );
                })}
            </ul>
          </div>
        )}
      </div>
    </Modal>
  );
}

/** Chọn nhiều mục (kỹ năng, khu vực) bằng nút bấm. */
function Chips({ all, value, onChange }: { all: NamedDto[]; value: string[]; onChange: (v: string[]) => void }) {
  const list = all.filter((x) => x.active || value.includes(x.id));
  if (!list.length) return <p className="text-xs text-slate-500">{t('Chưa có danh mục. Thêm ở Cài đặt.')}</p>;
  return (
    <div className="flex flex-wrap gap-1">
      {list.map((x) => {
        const on = value.includes(x.id);
        return (
          <button
            key={x.id}
            type="button"
            onClick={() => onChange(on ? value.filter((v) => v !== x.id) : [...value, x.id])}
            className={cx('rounded-full border px-2.5 py-0.5 text-xs font-medium', on ? 'border-brand-600 bg-brand-600 text-white' : 'border-slate-300 bg-white text-slate-600 hover:border-brand-400')}
          >
            {x.name}
          </button>
        );
      })}
    </div>
  );
}
