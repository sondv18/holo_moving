// SPDX-License-Identifier: GPL-3.0-or-later
// Dữ liệu dựng sẵn cho test nghiệp vụ chuyển nhà: cơ sở, tài khoản theo vai trò, tài xế / thợ bốc xếp có khu vực,
// hai xe, bảng giá theo chuyến / nhân công / tầng / km / giờ chờ, vật tư đóng gói.
import { randomUUID } from 'node:crypto';
import { Client, makeApp, setupOwner, type TestApp } from './helpers.ts';

export const DAY = '2026-12-15';
export const HOUR = 3_600_000;
export const MIN = 60_000;
export const DAY_MS = 86_400_000;
/** 09:00 ngày 15/12/2026 giờ Việt Nam. */
export const T0 = Date.UTC(2026, 11, 15, 2, 0, 0);
/** 14:00 ngày 15/12 giờ Việt Nam. */
export const AT14 = T0 + 5 * HOUR;
export const key = () => randomUUID();

export interface World {
  t: TestApp;
  owner: Client;
  disp: Client;
  techAn: Client;
  techBinh: Client;
  keeper: Client;
  staff: Record<'An' | 'Binh' | 'Cuong', string>;
  skill: Record<'laixe' | 'thaolap', string>;
  area: Record<'DongDa' | 'CauGiay', string>;
  vehicle: Record<'nho' | 'lon', string>;
  svc: Record<'xe' | 'nhancong' | 'tang' | 'km' | 'cho' | 'thaolap', string>;
  part: Record<'thung' | 'mang', string>;
  clock: { now: number };
}

export async function makeWorld(): Promise<World> {
  const clock = { now: T0 };
  const t = await makeApp();
  (t.ctx.opts as { now?: () => number }).now = () => clock.now++;
  const owner = await setupOwner(t.app);
  await owner.ok('PUT', '/shop', { name: 'Chuyển Nhà Thử', timezone: 'Asia/Ho_Chi_Minh', inspectionFee: 100000, travelBufferMin: 30, freeKm: 10, litersPerWorker: 1000 });
  const users: Record<string, string> = {};
  for (const [u, role] of [
    ['dieuphoi', 'dispatcher'],
    ['thoan', 'tech'],
    ['thobinh', 'tech'],
    ['thukho', 'storekeeper'],
  ] as const)
    users[u] = (await owner.ok('POST', '/users', { username: u, fullName: u, role, password: 'matkhau123' })).id;
  const skill = {
    laixe: (await owner.ok('POST', '/skills', { name: 'Lái xe tải (thử)' })).id,
    thaolap: (await owner.ok('POST', '/skills', { name: 'Tháo lắp (thử)' })).id,
  };
  const area = { DongDa: (await owner.ok('POST', '/areas', { name: 'Đống Đa' })).id, CauGiay: (await owner.ok('POST', '/areas', { name: 'Cầu Giấy' })).id };
  const staff = {
    An: (await owner.ok('POST', '/staff', { name: 'An', userId: users.thoan, isDriver: true, skillIds: [skill.laixe], areaIds: [area.DongDa], hourlyRate: 60000 })).id,
    Binh: (await owner.ok('POST', '/staff', { name: 'Bình', userId: users.thobinh, skillIds: [skill.thaolap], areaIds: [area.CauGiay], hourlyRate: 40000 })).id,
    Cuong: (await owner.ok('POST', '/staff', { name: 'Cường', isDriver: true, skillIds: [skill.laixe], areaIds: [area.CauGiay] })).id,
  };
  const vehicle = {
    nho: (await owner.ok('POST', '/vehicles', { name: 'Xe tải nhỏ', plate: 'TEST-01', capacityL: 8000, payloadKg: 1250, fuelPer100km: 12 })).id,
    lon: (await owner.ok('POST', '/vehicles', { name: 'Xe tải lớn', plate: 'TEST-02', capacityL: 16000, payloadKg: 2500, fuelPer100km: 16 })).id,
  };
  const svc = {
    xe: (await owner.ok('POST', '/services', { name: 'Xe tải chở trọn chuyến', unit: 'trip', price: 800000, commissionKind: 'percent', commissionValue: 10 })).id,
    nhancong: (await owner.ok('POST', '/services', { name: 'Nhân công bốc xếp', unit: 'worker', price: 300000, commissionKind: 'fixed', commissionValue: 30000 })).id,
    tang: (await owner.ok('POST', '/services', { name: 'Khiêng bộ mỗi tầng', unit: 'floor', price: 50000 })).id,
    km: (await owner.ok('POST', '/services', { name: 'Km vượt', unit: 'km', price: 15000 })).id,
    cho: (await owner.ok('POST', '/services', { name: 'Chờ mỗi giờ', unit: 'hour', price: 100000 })).id,
    thaolap: (await owner.ok('POST', '/services', { name: 'Tháo lắp mỗi món', unit: 'item', price: 150000 })).id,
  };
  const part = {
    thung: (await owner.ok('POST', '/parts', { sku: 'THUNG-60', name: 'Thùng carton 60 lít', unit: 'thùng', price: 25000, minStock: 50 })).id,
    mang: (await owner.ok('POST', '/parts', { sku: 'PE-50', name: 'Màng bọc PE cuộn', unit: 'cuộn', price: 120000, minStock: 5 })).id,
  };
  await owner.ok('POST', '/stock/in', { clientKey: key(), partId: part.thung, qty: 100, unitCost: 12000 });
  const login = async (u: string) => {
    const c = new Client(t.app);
    await c.login(u, 'matkhau123');
    return c;
  };
  return { t, owner, disp: await login('dieuphoi'), techAn: await login('thoan'), techBinh: await login('thobinh'), keeper: await login('thukho'), staff, skill, area, vehicle, svc, part, clock };
}

export const ok = async (p: Promise<{ statusCode: number; body: string; json: () => any }>) => {
  const r = await p;
  if (r.statusCode >= 300) throw new Error(`${r.statusCode} ${r.body}`);
  return r.json();
};
export const code = async (p: Promise<{ statusCode: number }>) => (await p).statusCode;

/** Danh sách đồ mẫu: tủ lạnh 800 lít, giường cần tháo lắp 1500 lít, 10 thùng sách 60 lít = 2900 lít. */
export const ITEMS = [
  { name: 'Tủ lạnh hai cánh', room: 'Bếp', qty: 1, volumeL: 800 },
  { name: 'Giường 1m8', room: 'Phòng ngủ', qty: 1, volumeL: 1500, disassembly: true },
  { name: 'Thùng sách', room: 'Phòng khách', qty: 10, volumeL: 60, fragile: true },
];

export const newJob = (w: World, c: Client, body: Record<string, unknown> = {}) =>
  c.req('POST', '/jobs', {
    clientKey: key(),
    customerName: 'Chị Lan',
    customerPhone: '0901 234 567',
    address: '12 ngõ 5 Láng Hạ',
    fromFloor: 4,
    fromElevator: false,
    toAddress: '88 Trần Duy Hưng',
    toFloor: 10,
    toElevator: true,
    distanceKm: 8,
    areaId: w.area.DongDa,
    issue: 'Chuyển nhà trọn gói',
    items: ITEMS,
    ...body,
  });

/** Báo giá chuẩn: 20 thùng carton (vật tư) + 1 chuyến xe + 3 nhân công = 2.200.000 đ. */
export const quoteStd = (w: World, c: Client, id: string, from = 'new', extra: Record<string, unknown> = {}) =>
  c.req('POST', `/jobs/${id}/quote`, {
    from,
    diagnosis: 'Khoảng 3 m³, tầng 4 không thang máy',
    lines: [
      { kind: 'part', partId: w.part.thung, qty: 20 },
      { kind: 'labor', serviceId: w.svc.xe, qty: 1 },
      { kind: 'labor', serviceId: w.svc.nhancong, qty: 3 },
    ],
    ...extra,
  });
export const TOTAL = 2_200_000;
export const approveAll = async (w: World, c: Client, id: string) => {
  const j = await w.owner.ok('GET', `/jobs/${id}`);
  const pending = j.lines.filter((l: any) => l.state === 'pending').map((l: any) => l.id);
  return c.req('POST', `/jobs/${id}/approve`, { from: 'quoted', approve: pending, channel: 'phone' });
};
export const issueAll = async (w: World, c: Client, id: string) => {
  const j = await w.owner.ok('GET', `/jobs/${id}`);
  for (const l of j.lines.filter((x: any) => x.kind === 'part' && x.state === 'approved' && x.issuedQty < x.qty))
    await ok(c.req('POST', `/jobs/${id}/issue`, { clientKey: key(), lineId: l.id, qty: l.qty - l.issuedQty }));
};
export const status = (c: Client, id: string, from: string, to: string, body: Record<string, unknown> = {}) => c.req('POST', `/jobs/${id}/status`, { from, to, ...body });
/** Báo giá chuẩn và khách duyệt hết: đơn Đã chốt, chờ chuyển. */
export const toBooked = async (w: World, id: string, from = 'new') => {
  await ok(quoteStd(w, w.owner, id, from));
  await ok(approveAll(w, w.disp, id));
};
/** Xếp một chuyến (mặc định khảo sát). */
export const visit = (c: Client, jobId: string, startAt: number, minutes: number, staffIds: string[], extra: Record<string, unknown> = {}) =>
  c.req('POST', `/jobs/${jobId}/visits`, { clientKey: key(), kind: 'survey', startAt, endAt: startAt + minutes * MIN, staffIds, ...extra });
/** Xếp chuyến chở: xe nhỏ, tài xế An, thợ Bình. */
export const moveTrip = (w: World, jobId: string, startAt: number, minutes = 240, extra: Record<string, unknown> = {}) =>
  visit(w.disp, jobId, startAt, minutes, [w.staff.An, w.staff.Binh], { kind: 'move', vehicleId: w.vehicle.nho, driverStaffId: w.staff.An, ...extra });
/** Kiểm đếm cả danh sách của đơn trên một chuyến: bốc hết phần còn lại, hoặc giao hết số đã bốc của chuyến. */
export const countAll = async (w: World, c: Client, v: { id: string; jobId: string }, stage: 'load' | 'deliver') => {
  const cur = (await w.owner.ok('GET', `/jobs/${v.jobId}/visits`)).find((x: any) => x.id === v.id);
  const j = await w.owner.ok('GET', `/jobs/${v.jobId}`);
  const mine = (id: string) => cur.items.find((t: any) => t.itemId === id)?.loaded ?? 0;
  const items = stage === 'load' ? j.items.map((i: any) => ({ itemId: i.id, qty: i.qty - i.loaded + mine(i.id) })) : cur.items.map((t: any) => ({ itemId: t.itemId, qty: t.loaded }));
  return ok(c.req('POST', `/visits/${v.id}/count`, { stage, items }));
};
/** Chạy trọn một chuyến chở: check-in, bốc hết, giao hết, check-out (người nhận Chị Lan, 12 km). */
export const runMove = async (w: World, jobId: string, startAt = AT14) => {
  const v = (await ok(moveTrip(w, jobId, startAt))).visit;
  await ok(w.techAn.req('POST', `/visits/${v.id}/checkin`, {}));
  await countAll(w, w.techAn, v, 'load');
  await countAll(w, w.techAn, v, 'deliver');
  await ok(w.techAn.req('POST', `/visits/${v.id}/checkout`, { receiverName: 'Chị Lan', km: 12 }));
  return v;
};
/** Đi trọn từ báo giá tới Chờ bàn giao. */
export const toReady = async (w: World, id: string, from = 'new') => {
  await toBooked(w, id, from);
  await issueAll(w, w.keeper, id);
  return runMove(w, id);
};
export const accept = (c: Client, id: string, payments: { method: string; amount: number; collectorStaffId?: string }[], extra: Record<string, unknown> = {}) =>
  c.req('POST', `/jobs/${id}/accept`, { clientKey: key(), from: 'ready', payments, signerName: 'Chị Lan', ...extra });
