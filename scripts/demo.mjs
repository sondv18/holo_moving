// SPDX-License-Identifier: GPL-3.0-or-later
// Tạo dữ liệu mẫu cho máy thử (KHÔNG dùng cho cơ sở thật): tài khoản theo vai trò, tài xế và thợ bốc xếp có kỹ năng, khu vực,
// 2 xe tải, vật tư đóng gói, bảng giá dịch vụ, đơn chuyển nhà ở đủ trạng thái (đã bàn giao, đang chuyển, chờ duyệt, đã chốt,
// trễ hẹn, thôi chuyển, hủy), kiểm đếm, chi phí chuyến, phát sinh, bồi thường, đối soát tài xế.
// Tên người, địa chỉ, số điện thoại, biển số xe đều là giả. Máy chủ phải đang chạy và chưa thiết lập lần đầu.
//   node scripts/demo.mjs http://127.0.0.1:48350 <file-ghi-tai-khoan>
// Mật khẩu sinh ngẫu nhiên, chỉ ghi vào file chỉ định (không in ra màn hình); MV_DEMO_OWNER_PASSWORD đặt sẵn mật khẩu chủ cơ sở khi thử.
import fs from 'node:fs';
import { randomBytes, randomUUID } from 'node:crypto';

const [base = 'http://127.0.0.1:48350', outFile] = process.argv.slice(2);
if (!outFile) {
  console.error('Cách dùng: node scripts/demo.mjs <địa chỉ máy chủ> <file ghi tài khoản>');
  process.exit(1);
}
const pw = () => randomBytes(9).toString('base64url');

class Client {
  cookie = '';
  csrf = '';
  async login(username, password) {
    const r = await fetch(`${base}/api/v1/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username, password }) });
    if (!r.ok) throw new Error(`login ${username}: ${r.status} ${await r.text()}`);
    this.cookie = (r.headers.get('set-cookie') ?? '').split(';')[0];
    this.csrf = (await r.json()).csrfToken;
    return this;
  }
  async ok(method, url, body) {
    const r = await fetch(`${base}/api/v1${url}`, {
      method,
      headers: { cookie: this.cookie, 'x-csrf-token': this.csrf, ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!r.ok) throw new Error(`${method} ${url} → ${r.status} ${await r.text()}`);
    return r.json();
  }
}

const st = await (await fetch(`${base}/api/v1/setup/status`)).json();
if (st.setup) {
  console.error('Máy chủ đã thiết lập rồi; dữ liệu mẫu chỉ chạy trên thư mục dữ liệu trống.');
  process.exit(1);
}
const acc = { owner: process.env.MV_DEMO_OWNER_PASSWORD || pw(), quanly: pw(), dieuphoi: pw(), taixe_an: pw(), taixe_binh: pw(), boc_cuong: pw(), boc_dung: pw(), thukho: pw() };
const r = await fetch(`${base}/api/v1/setup`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ fullName: 'Chủ cơ sở', username: 'owner', password: acc.owner }) });
if (!r.ok) throw new Error(`setup ${r.status} ${await r.text()}`);
fs.writeFileSync(outFile, `Tài khoản dữ liệu mẫu HOLO Moving (${base}) - chỉ dùng thử\n` + Object.entries(acc).map(([u, p]) => `${u}\t${p}`).join('\n') + '\n');

const TZ = 'Asia/Ho_Chi_Minh';
const owner = await new Client().login('owner', acc.owner);
await owner.ok('PUT', '/shop', {
  name: 'Chuyển Nhà Mẫu 68',
  address: '68 Đường Mẫu, Phường Thử, Hà Nội',
  phone: '0900 000 068',
  timezone: TZ,
  inspectionFee: 100000,
  travelBufferMin: 30,
  visitMinutes: 240,
  depositPercent: 20,
  freeKm: 10,
  litersPerWorker: 5000,
  vehicleHoursPerDay: 10,
  intakeTerms: 'Báo giá theo khối lượng khảo sát. Đồ thêm, chờ đợi, đường xa, tầng đi bộ phát sinh sẽ báo khách trước khi tính. Đồ quý giá, giấy tờ, tiền mặt khách tự giữ.',
});

// Kỹ năng mặc định tạo sẵn lúc thiết lập: Lái xe tải, Tháo lắp đồ gỗ, Tháo lắp điều hòa, Đóng gói đồ dễ vỡ
const skills = Object.fromEntries((await owner.ok('GET', '/skills')).map((s) => [s.name, s.id]));
const area = {};
for (const name of ['Đống Đa', 'Cầu Giấy', 'Thanh Xuân', 'Ba Đình']) area[name] = (await owner.ok('POST', '/areas', { name })).id;

const users = {};
for (const [u, fullName, role] of [
  ['quanly', 'Trần Quản Lý', 'manager'],
  ['dieuphoi', 'Lê Điều Phối', 'dispatcher'],
  ['taixe_an', 'Nguyễn Văn An', 'tech'],
  ['taixe_binh', 'Phạm Văn Bình', 'tech'],
  ['boc_cuong', 'Đỗ Văn Cường', 'tech'],
  ['boc_dung', 'Hoàng Văn Dũng', 'tech'],
  ['thukho', 'Võ Thủ Kho', 'storekeeper'],
])
  users[u] = (await owner.ok('POST', '/users', { username: u, fullName, role, password: acc[u] })).id;
const S = (name, phone, userId, isDriver, skillNames, areaNames, hourlyRate) =>
  owner.ok('POST', '/staff', { name, phone, userId, isTech: true, isDriver, skillIds: skillNames.map((n) => skills[n]), areaIds: areaNames.map((n) => area[n]), hourlyRate }).then((s) => s.id);
const staff = {
  an: await S('An', '0900000001', users.taixe_an, true, ['Lái xe tải', 'Tháo lắp đồ gỗ'], ['Đống Đa', 'Ba Đình'], 50000),
  binh: await S('Bình', '0900000002', users.taixe_binh, true, ['Lái xe tải'], ['Cầu Giấy', 'Thanh Xuân'], 50000),
  cuong: await S('Cường', '0900000003', users.boc_cuong, false, ['Tháo lắp điều hòa', 'Đóng gói đồ dễ vỡ'], ['Cầu Giấy', 'Đống Đa'], 40000),
  dung: await S('Dũng', '0900000004', users.boc_dung, false, ['Tháo lắp đồ gỗ', 'Đóng gói đồ dễ vỡ'], ['Thanh Xuân', 'Ba Đình'], 40000),
};
await owner.ok('POST', '/staff', { name: 'Điều Phối', userId: users.dieuphoi, isTech: false });

// Xe mẫu: biển số giả, không phải biển số thật
const car = {
  nho: (await owner.ok('POST', '/vehicles', { name: 'Xe tải nhỏ', plate: 'MẪU-01', capacityL: 8000, payloadKg: 990, fuelPer100km: 10, sort: 1 })).id,
  lon: (await owner.ok('POST', '/vehicles', { name: 'Xe thùng 2 tấn', plate: 'MẪU-02', capacityL: 16000, payloadKg: 1990, fuelPer100km: 14, sort: 2 })).id,
};

const svc = {};
for (const [k, name, groupName, unit, price, kind, value] of [
  ['xenho', 'Chuyến xe tải nhỏ (nội thành)', 'Xe tải', 'trip', 800000, 'fixed', 50000],
  ['xelon', 'Chuyến xe thùng 2 tấn (nội thành)', 'Xe tải', 'trip', 1500000, 'fixed', 80000],
  ['nhancong', 'Nhân công bốc xếp', 'Nhân công', 'worker', 300000, 'percent', 20],
  ['tang', 'Phụ phí tầng đi bộ (mỗi tầng)', 'Phát sinh', 'floor', 100000, 'percent', 20],
  ['km', 'Phụ phí km vượt', 'Phát sinh', 'km', 20000, 'percent', 0],
  ['cho', 'Giờ chờ', 'Phát sinh', 'hour', 150000, 'percent', 0],
  ['thaolap', 'Tháo lắp tủ, giường', 'Tháo lắp', 'item', 150000, 'percent', 30],
  ['dieuhoa', 'Tháo lắp điều hòa', 'Tháo lắp', 'other', 400000, 'percent', 30],
])
  svc[k] = (await owner.ok('POST', '/services', { name, groupName, unit, price, commissionKind: kind, commissionValue: value })).id;

const part = {};
const STOCK = [
  ['thung', 'TC-60', 'Thùng carton 60x40x40', 'cái', 25000, 12000, 200, 50],
  ['mang', 'PE-50', 'Màng PE quấn đồ (cuộn)', 'cuộn', 120000, 75000, 20, 5],
  ['xop', 'XOP-1M', 'Xốp hơi chống sốc (mét)', 'mét', 8000, 4000, 300, 100],
  ['bangkeo', 'BK-5', 'Băng keo 5 phân', 'cuộn', 15000, 8000, 60, 20],
  ['goc', 'GOC-01', 'Bọc góc đồ gỗ', 'cái', 10000, 5000, 0, 20],
];
for (const [k, sku, name, unit, price, , , min] of STOCK) part[k] = (await owner.ok('POST', '/parts', { sku, name, unit, price, minStock: min })).id;
const keeper = await new Client().login('thukho', acc.thukho);
for (const [k, , , , , cost, qty] of STOCK) if (qty) await keeper.ok('POST', '/stock/in', { clientKey: randomUUID(), partId: part[k], qty, unitCost: cost, supplier: 'Nhà cung cấp mẫu' });

const disp = await new Client().login('dieuphoi', acc.dieuphoi);
const an = await new Client().login('taixe_an', acc.taixe_an);
const binh = await new Client().login('taixe_binh', acc.taixe_binh);
const MIN = 60_000;
const H = 60 * MIN;
const now = Math.floor(Date.now() / (15 * MIN)) * 15 * MIN;

const job = async (body) => (await disp.ok('POST', '/jobs', { clientKey: randomUUID(), ...body })).job;
const get = (j) => owner.ok('GET', `/jobs/${j.id}`);
const visit = async (j, startAt, minutes, team, kind = 'survey', note = '') =>
  (await disp.ok('POST', `/jobs/${j.id}/visits`, { clientKey: randomUUID(), kind, startAt, endAt: startAt + minutes * MIN, note, ...team })).visit;
const quote = (c, j, from, lines, diagnosis) => c.ok('POST', `/jobs/${j.id}/quote`, { from, diagnosis, lines });
const approveAll = async (j, channel = 'on_site') => {
  const d = await get(j);
  return disp.ok('POST', `/jobs/${j.id}/approve`, { from: 'quoted', approve: d.lines.filter((l) => l.state === 'pending').map((l) => l.id), channel });
};
const issueAll = async (c, j) => {
  const d = await get(j);
  for (const l of d.lines.filter((x) => x.kind === 'part' && x.state === 'approved' && x.issuedQty < x.qty))
    await c.ok('POST', `/jobs/${j.id}/issue`, { clientKey: randomUUID(), lineId: l.id, qty: l.qty - l.issuedQty });
};
const deposit = async (j, method = 'transfer') => {
  const d = await get(j);
  const need = Math.ceil((d.depositRequired || 0) / 1000) * 1000;
  if (need > 0) await owner.ok('POST', `/jobs/${j.id}/payments`, { clientKey: randomUUID(), method, amount: need, note: 'Cọc giữ lịch' });
};
const surveyDone = async (c, v, minutes, staffIds, note) => {
  await c.ok('POST', `/visits/${v.id}/checkout`, { resultNote: note });
  for (const s of staffIds) await disp.ok('POST', `/visits/${v.id}/labor`, { staffId: s, minutes, reason: 'Ghi giờ công theo giờ thực tế (dữ liệu mẫu)' });
};
/** Bốc đủ mọi món còn lại lên xe; giao đủ (trừ món trong `short`). */
const countAll = async (c, j, v, stage, short = {}) => {
  const d = await get(j);
  const items = d.items.filter((it) => it.qty > 0).map((it) => ({ itemId: it.id, qty: stage === 'load' ? it.qty - it.loaded : Math.max(0, it.qty - it.loaded + 0) }));
  if (stage === 'deliver') {
    const trip = await get(j);
    return c.ok('POST', `/visits/${v.id}/count`, { stage, items: trip.items.map((it) => ({ itemId: it.id, qty: Math.max(0, it.loaded - it.delivered - (short[it.name] ?? 0)) })).filter((x) => x.qty >= 0) });
  }
  return c.ok('POST', `/visits/${v.id}/count`, { stage, items });
};
const moveTrip = async (c, j, v, minutes, staffIds, { receiver, km, costs = [], shortageReason = '' }) => {
  for (const [kind, amount, liters, paidBy] of costs) await c.ok('POST', `/visits/${v.id}/costs`, { clientKey: randomUUID(), kind, amount, liters, paidBy, method: 'cash' });
  await c.ok('POST', `/visits/${v.id}/checkout`, { receiverName: receiver, km, shortageReason, resultNote: '' });
  for (const s of staffIds) await disp.ok('POST', `/visits/${v.id}/labor`, { staffId: s, minutes, reason: 'Ghi giờ công theo giờ thực tế (dữ liệu mẫu)' });
};
const accept = async (c, j, signerName, payments) => {
  const d = await get(j);
  return c.ok('POST', `/jobs/${j.id}/accept`, { clientKey: randomUUID(), from: 'ready', payments: d.balance > 0 ? payments(d.balance) : [], signerName });
};
const cust = (name, phone, address, a, toAddress, extra = {}) => ({ customerName: name, customerPhone: phone, address, areaId: area[a], toAddress, ...extra });
const ITEMS_SMALL = [
  { name: 'Thùng carton đồ dùng', room: 'Phòng khách', qty: 12, volumeL: 60 },
  { name: 'Tủ lạnh nhỏ', room: 'Bếp', qty: 1, volumeL: 400 },
  { name: 'Giường đôi', room: 'Phòng ngủ', qty: 1, volumeL: 1500, disassembly: true },
  { name: 'Tủ quần áo hai cánh', room: 'Phòng ngủ', qty: 1, volumeL: 1500, disassembly: true },
  { name: 'Ti vi', room: 'Phòng khách', qty: 1, volumeL: 150, fragile: true, declaredValue: 8000000 },
];
const ITEMS_BIG = [
  { name: 'Thùng carton đồ dùng', room: 'Các phòng', qty: 25, volumeL: 60 },
  { name: 'Tủ lạnh hai cánh', room: 'Bếp', qty: 1, volumeL: 800, declaredValue: 15000000 },
  { name: 'Sofa ba chỗ', room: 'Phòng khách', qty: 1, volumeL: 1800 },
  { name: 'Bàn ăn kèm ghế', room: 'Bếp', qty: 1, volumeL: 1200 },
  { name: 'Giường đôi', room: 'Phòng ngủ 1', qty: 2, volumeL: 1500, disassembly: true },
  { name: 'Đồ thủy tinh, gốm sứ', room: 'Bếp', qty: 3, volumeL: 60, fragile: true, declaredValue: 1500000 },
];

// 1. Hai hôm trước: chuyển phòng trọ xe nhỏ, Bình lái, Cường bốc; khách trả tiền mặt cho Bình, Bình đã đối soát cuối ca
const j1 = await job({ ...cust('Anh Mẫu Một', '0900100001', 'Số 1 ngõ Mẫu, Cầu Giấy', 'Cầu Giấy', 'Số 21 phố Mẫu, Thanh Xuân', { fromFloor: 3, toFloor: 2, distanceKm: 6 }), issue: 'Chuyển phòng trọ', items: ITEMS_SMALL, priority: 'normal' });
await quote(owner, j1, 'new', [{ kind: 'labor', serviceId: svc.xenho, qty: 1 }, { kind: 'labor', serviceId: svc.nhancong, qty: 2 }, { kind: 'labor', serviceId: svc.thaolap, qty: 2 }, { kind: 'part', partId: part.thung, qty: 10 }], 'Báo giá qua điện thoại theo danh sách khách gửi');
await approveAll(j1, 'phone');
await deposit(j1);
await issueAll(owner, j1);
const v1 = await visit(j1, now - 50 * H, 180, { vehicleId: car.nho, driverStaffId: staff.binh, staffIds: [staff.cuong], leadStaffId: staff.binh }, 'move', 'Gọi khách trước 30 phút');
await binh.ok('POST', `/visits/${v1.id}/checkin`, {});
await countAll(binh, j1, v1, 'load');
await countAll(binh, j1, v1, 'deliver');
await moveTrip(binh, j1, v1, 170, [staff.binh, staff.cuong], { receiver: 'Anh Mẫu Một', km: 22, costs: [['fuel', 60000, 2, 'driver'], ['parking', 30000, 0, 'driver']] });
await accept(binh, j1, 'Anh Mẫu Một', (due) => [{ method: 'cash', amount: due, collectorStaffId: staff.binh }]);
const held = (await disp.ok('GET', '/cod')).staff.find((s) => s.staffId === staff.binh);
if (held) await disp.ok('POST', '/cod/remit', { clientKey: randomUUID(), staffId: staff.binh, cod: held.amount, expense: held.expense, note: 'Đối soát cuối ca' });

// 2. Hôm qua: chuyển căn hộ xe lớn, An lái, Cường và Dũng bốc; phát sinh chờ thang máy; vỡ một món, bồi thường, trừ tiền công Dũng
const j2 = await job({ ...cust('Chị Mẫu Hai', '0900100002', 'Căn 1203 tòa Mẫu A, Đống Đa', 'Đống Đa', 'Số 22 phố Mẫu, Ba Đình', { fromFloor: 12, fromElevator: true, toFloor: 3, distanceKm: 14 }), skillId: skills['Đóng gói đồ dễ vỡ'], issue: 'Chuyển căn hộ chung cư', items: ITEMS_BIG, accessNote: 'Đăng ký thang máy chở hàng với ban quản lý, xe tải đỗ cổng sau' });
const s2 = await visit(j2, now - 30 * H, 60, { staffIds: [staff.an] }, 'survey');
await an.ok('POST', `/visits/${s2.id}/checkin`, {});
await quote(an, j2, 'surveying', [{ kind: 'labor', serviceId: svc.xelon, qty: 1 }, { kind: 'labor', serviceId: svc.nhancong, qty: 3 }, { kind: 'labor', serviceId: svc.km, qty: 4 }, { kind: 'labor', serviceId: svc.tang, qty: 2 }, { kind: 'part', partId: part.mang, qty: 2 }, { kind: 'part', partId: part.xop, qty: 30 }], 'Khoảng 10 m³, thang máy chở hàng, nơi đến tầng 3 đi bộ');
await surveyDone(an, s2, 50, [staff.an], 'Đã khảo sát, khách đồng ý giá');
await approveAll(j2);
await deposit(j2);
await issueAll(an, j2);
const v2 = await visit(j2, now - 26 * H, 240, { vehicleId: car.lon, driverStaffId: staff.an, staffIds: [staff.cuong, staff.dung], leadStaffId: staff.an }, 'move', 'Mang chăn bọc, xe đẩy');
await an.ok('POST', `/visits/${v2.id}/checkin`, {});
await owner.ok('POST', `/jobs/${j2.id}/surcharges`, { clientKey: randomUUID(), kind: 'wait', qty: 1, visitId: v2.id, channel: 'on_site', reason: 'Chờ thang máy chở hàng hơn 1 giờ' });
await countAll(an, j2, v2, 'load');
await countAll(an, j2, v2, 'deliver');
const d2 = await get(j2);
const glass = d2.items.find((it) => it.name === 'Đồ thủy tinh, gốm sứ');
await owner.ok('POST', `/jobs/${j2.id}/claims`, { clientKey: randomUUID(), itemId: glass.id, visitId: v2.id, kind: 'damage', qty: 1, description: 'Vỡ một bộ bát đĩa khi bốc xuống', requested: 600000 });
await moveTrip(an, j2, v2, 230, [staff.an, staff.cuong, staff.dung], { receiver: 'Chị Mẫu Hai', km: 38, costs: [['fuel', 170000, 6, 'driver'], ['toll', 40000, 0, 'driver']] });
const claim2 = (await get(j2)).claims.find((c) => c.state === 'open');
if (claim2) await owner.ok('POST', `/claims/${claim2.id}/decide`, { from: 'open', decision: 'accepted', amount: 500000, responsibleStaffId: staff.dung, deductAmount: 200000, reason: 'Đóng gói chưa đủ xốp, cơ sở chịu phần lớn' });
await accept(an, j2, 'Chị Mẫu Hai', (due) => [{ method: 'transfer', amount: due }]);

// 3. Đang chuyển: Bình lái xe nhỏ, Cường bốc; đã bốc lên xe, chưa giao
const j3 = await job({ ...cust('Anh Mẫu Ba', '0900100003', 'Số 3 ngách Mẫu, Thanh Xuân', 'Thanh Xuân', 'Số 33 đường Mẫu, Cầu Giấy', { fromFloor: 2, toFloor: 1, distanceKm: 5 }), issue: 'Chuyển nhà trọn gói', items: ITEMS_SMALL });
await quote(owner, j3, 'new', [{ kind: 'labor', serviceId: svc.xenho, qty: 1 }, { kind: 'labor', serviceId: svc.nhancong, qty: 2 }], 'Báo giá qua điện thoại');
await approveAll(j3, 'phone');
await deposit(j3, 'cash');
const v3 = await visit(j3, now - H, 180, { vehicleId: car.nho, driverStaffId: staff.binh, staffIds: [staff.cuong] }, 'move');
await binh.ok('POST', `/visits/${v3.id}/checkin`, {});
await countAll(binh, j3, v3, 'load');
await binh.ok('POST', `/visits/${v3.id}/costs`, { clientKey: randomUUID(), kind: 'fuel', amount: 150000, liters: 7, paidBy: 'driver', method: 'cash' });

// 4. Đã báo giá, chờ khách duyệt
const j4 = await job({ ...cust('Chị Mẫu Bốn', '0900100004', 'Số 4 phố Mẫu, Ba Đình', 'Ba Đình', 'Số 44 đường Mẫu, Đống Đa', { fromFloor: 4, toFloor: 6, toElevator: true, distanceKm: 8 }), issue: 'Chuyển văn phòng', items: [{ name: 'Bàn làm việc', qty: 8, volumeL: 600, disassembly: true }, { name: 'Thùng carton đồ dùng', qty: 30, volumeL: 60 }] });
await quote(owner, j4, 'new', [{ kind: 'labor', serviceId: svc.xelon, qty: 1 }, { kind: 'labor', serviceId: svc.nhancong, qty: 3 }, { kind: 'labor', serviceId: svc.tang, qty: 4 }, { kind: 'labor', serviceId: svc.thaolap, qty: 8 }], 'Bàn cần tháo chân, thang bộ hẹp');

// 5. Đã chốt và cọc, chuyến chở ngày mai
const j5 = await job({ ...cust('Anh Mẫu Năm', '0900100005', 'Số 5 ngõ Mẫu, Cầu Giấy', 'Cầu Giấy', 'Số 55 phố Mẫu, Thanh Xuân', { fromFloor: 1, toFloor: 5, toElevator: true, distanceKm: 9 }), issue: 'Chuyển nhà trọn gói', items: ITEMS_BIG, requestedAt: now + 24 * H });
await quote(owner, j5, 'new', [{ kind: 'labor', serviceId: svc.xelon, qty: 1 }, { kind: 'labor', serviceId: svc.nhancong, qty: 3 }, { kind: 'part', partId: part.thung, qty: 20 }], 'Báo giá theo danh sách đồ');
await approveAll(j5, 'message');
await deposit(j5);
await visit(j5, now + 24 * H, 240, { vehicleId: car.lon, driverStaffId: staff.an, staffIds: [staff.cuong, staff.dung] }, 'move', 'Mang chăn bọc, gọi khách trước 30 phút');

// 6. Hẹn khảo sát chiều nay
const j6 = await job({ ...cust('Chị Mẫu Sáu', '0900100006', 'Căn 806 tòa Mẫu B, Thanh Xuân', 'Thanh Xuân', 'Số 66 đường Mẫu, Đống Đa', { fromFloor: 8, fromElevator: true, distanceKm: 7 }), skillId: skills['Tháo lắp điều hòa'], issue: 'Chuyển căn hộ, có 2 điều hòa cần tháo lắp' });
await visit(j6, now + 3 * H, 60, { staffIds: [staff.binh] }, 'survey', 'Mang thước đo, chụp ảnh lối vào');

// 7. Trễ hẹn: hẹn khảo sát 2 giờ trước, chưa ai check-in
const j7 = await job({ ...cust('Anh Mẫu Bảy', '0900100007', 'Số 7 ngõ Mẫu, Đống Đa', 'Đống Đa', 'Số 77 phố Mẫu, Cầu Giấy', { distanceKm: 4 }), issue: 'Chuyển phòng trọ' });
await visit(j7, now - 2 * H, 60, { staffIds: [staff.dung] }, 'survey');

// 8. Chưa có chuyến: một đơn khẩn, một đơn thường
await job({ ...cust('Bà Mẫu Tám', '0900100008', 'Số 8 phố Mẫu, Ba Đình', 'Ba Đình', 'Số 88 đường Mẫu, Hà Đông', { distanceKm: 25 }), issue: 'Chỉ thuê xe và tài xế', priority: 'urgent', requestedAt: now + 4 * H });
await job({ ...cust('Anh Mẫu Chín', '0900100009', 'Số 9 phố Mẫu, Cầu Giấy', 'Cầu Giấy', 'Số 99 đường Mẫu, Thanh Xuân', { fromFloor: 5, distanceKm: 6 }), issue: 'Chuyển nhà trọn gói', requestedAt: now + 72 * H });

// 9. Khách thôi chuyển sau khảo sát: thu phí khảo sát
const j10 = await job({ ...cust('Chị Mẫu Mười', '0900100010', 'Số 10 ngõ Mẫu, Đống Đa', 'Đống Đa', 'Số 100 phố Mẫu, Ba Đình', { distanceKm: 5 }), issue: 'Chuyển căn hộ chung cư' });
const s10 = await visit(j10, now - 6 * H, 60, { staffIds: [staff.an] }, 'survey');
await an.ok('POST', `/visits/${s10.id}/checkin`, {});
await quote(an, j10, 'surveying', [{ kind: 'labor', serviceId: svc.xenho, qty: 1 }, { kind: 'labor', serviceId: svc.nhancong, qty: 2 }], 'Khoảng 5 m³');
await surveyDone(an, s10, 45, [staff.an], 'Khách hẹn trả lời sau');
await disp.ok('POST', `/jobs/${j10.id}/approve`, { from: 'quoted', approve: [], decline: (await get(j10)).lines.filter((l) => l.state === 'pending').map((l) => l.id), channel: 'phone', note: 'Khách đổi ý, chưa chuyển' });
await accept(disp, j10, 'Chị Mẫu Mười', (due) => (due > 0 ? [{ method: 'cash', amount: due }] : []));

// 10. Đơn hủy
const j11 = await job({ ...cust('Anh Mẫu Mười Một', '0900100011', 'Số 11 phố Mẫu, Thanh Xuân', 'Thanh Xuân', 'Số 111 đường Mẫu, Cầu Giấy'), issue: 'Chuyển phòng trọ' });
await owner.ok('POST', `/jobs/${j11.id}/cancel`, { reason: 'Khách tự chuyển', refundMethod: 'cash' });

await owner.ok('POST', '/cash/entries', { kind: 'out', category: 'Gửi xe, bến bãi', amount: 1500000, method: 'cash', note: 'Thuê bãi đỗ xe tải tháng này' }).catch(() => undefined);
console.log('Đã tạo dữ liệu mẫu: 11 đơn chuyển nhà ở đủ trạng thái, 2 xe tải, 5 vật tư đóng gói, 8 dịch vụ, 8 tài khoản. Tài khoản ghi ở file chỉ định.');
