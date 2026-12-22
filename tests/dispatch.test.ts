// SPDX-License-Identifier: GPL-3.0-or-later
// Chuyến, xe, đội (BR-30 đến BR-34, BR-36, BR-39, BR-41, TC-07): xếp chuyến khảo sát / chở, chống trùng lịch người và xe
// kể cả thời gian di chuyển, gợi ý người và xe, check-in / check-out, kiểm đếm theo chuyến, chi phí chuyến,
// đối soát tài xế (tiền thu hộ và chi phí ứng), báo cáo công suất xe.
// Đây là khuôn chuyến / xe / đội dùng lại cho HOLO Delivery: giữ test gọn, đọc là hiểu luật.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AT14, DAY, HOUR, MIN, T0, TOTAL, accept, code, countAll, key, makeWorld, moveTrip, newJob, ok, toBooked, toReady, visit, type World } from './helpers-mv.ts';

let w: World;
beforeEach(async () => {
  w = await makeWorld();
});
afterEach(async () => {
  await w.t.app.close();
});

/** Đơn thứ hai, khác khách (không cảnh báo trùng khách). */
const other = (body: Record<string, unknown> = {}) => newJob(w, w.disp, { customerName: 'Anh Tú', customerPhone: '0988000111', address: '5 Kim Mã', ...body });

describe('xếp chuyến, đội, xe', () => {
  it('BR-30 hẹn khảo sát: đơn sang Đã hẹn khảo sát, người đầu tiên làm trưởng đội và người phụ trách', async () => {
    const j = (await ok(newJob(w, w.disp))).job;
    expect(await code(visit(w.techAn, j.id, AT14, 60, [w.staff.An]))).toBe(403);
    const r = await ok(visit(w.disp, j.id, AT14, 90, [w.staff.An, w.staff.Binh]));
    expect(r.warnings.join(' ')).toContain('Bình không phụ trách khu vực này');
    expect(r.visit).toMatchObject({ status: 'planned', kind: 'survey', startAt: AT14, endAt: AT14 + 90 * MIN, vehicleId: null });
    expect(r.visit.staff.map((s: any) => [s.name, s.lead])).toEqual([
      ['An', true],
      ['Bình', false],
    ]);
    const x = await w.owner.ok('GET', `/jobs/${j.id}`);
    expect(x.status).toBe('scheduled');
    expect(x.techStaffId).toBe(w.staff.An);
    // đơn chưa có chuyến rời khỏi danh sách chờ điều phối
    expect((await w.disp.ok('GET', '/jobs?filter=unscheduled')).length).toBe(0);
  });

  it('BR-30 chuyến chở: phải có xe và tài xế lái được xe; tài xế tự vào đội; cảnh báo xe nhỏ hơn khối lượng còn lại', async () => {
    const j = (await ok(newJob(w, w.disp, { items: [{ name: 'Đồ văn phòng', qty: 1, volumeL: 12000 }] }))).job;
    await toBooked(w, j.id);
    const base = { kind: 'move', startAt: AT14, endAt: AT14 + 4 * HOUR, staffIds: [w.staff.Binh] };
    expect(await code(w.disp.req('POST', `/jobs/${j.id}/visits`, { clientKey: key(), ...base, driverStaffId: w.staff.An }))).toBe(422);
    expect(await code(w.disp.req('POST', `/jobs/${j.id}/visits`, { clientKey: key(), ...base, vehicleId: w.vehicle.nho }))).toBe(422);
    expect(await code(w.disp.req('POST', `/jobs/${j.id}/visits`, { clientKey: key(), ...base, vehicleId: w.vehicle.nho, driverStaffId: w.staff.Binh }))).toBe(422);
    const r = await ok(w.disp.req('POST', `/jobs/${j.id}/visits`, { clientKey: key(), ...base, vehicleId: w.vehicle.nho, driverStaffId: w.staff.An }));
    expect(r.warnings.join(' ')).toContain('cần thêm chuyến');
    expect(r.visit).toMatchObject({ kind: 'move', vehicleId: w.vehicle.nho, vehiclePlate: 'TEST-01', driverStaffId: w.staff.An, toAddress: '88 Trần Duy Hưng' });
    expect(r.visit.staff.map((s: any) => [s.name, s.lead, s.driver])).toEqual([
      ['An', true, true],
      ['Bình', false, false],
    ]);
    // xe còn chuyến chưa chạy thì không ngưng được; xe ngưng dùng không xếp được
    expect(await code(w.owner.req('PUT', `/vehicles/${w.vehicle.nho}`, { name: 'Xe tải nhỏ', plate: 'TEST-01', capacityL: 8000, active: false }))).toBe(422);
    await w.owner.ok('PUT', `/vehicles/${w.vehicle.lon}`, { name: 'Xe tải lớn', plate: 'TEST-02', capacityL: 16000, active: false });
    expect(await code(w.disp.req('POST', `/jobs/${j.id}/visits`, { clientKey: key(), ...base, startAt: AT14 + 24 * HOUR, endAt: AT14 + 26 * HOUR, vehicleId: w.vehicle.lon, driverStaffId: w.staff.Cuong }))).toBe(422);
  });

  it('BR-30 gợi ý người: rảnh trước, rồi đúng kỹ năng, đúng khu vực, ít việc trong ngày', async () => {
    const j = (await ok(newJob(w, w.disp, { skillId: w.skill.laixe }))).job;
    const o = (await ok(other())).job;
    await ok(visit(w.disp, o.id, AT14, 60, [w.staff.An]));
    const s = await w.disp.ok('GET', `/dispatch/suggest?jobId=${j.id}&startAt=${AT14 + 30 * MIN}&endAt=${AT14 + 90 * MIN}`);
    expect(s.map((x: any) => x.name)).toEqual(['Cường', 'Bình', 'An']);
    expect(s[0]).toMatchObject({ free: true, skillMatch: true, areaMatch: false, isDriver: true });
    expect(s[2]).toMatchObject({ free: false, skillMatch: true, areaMatch: true });
    expect(s[2].conflict.jobCode).toBe(o.code);
    expect(await code(w.techAn.req('GET', `/dispatch/suggest?jobId=${j.id}&startAt=${AT14}&endAt=${AT14 + HOUR}`))).toBe(403);
  });

  it('BR-30 gợi ý xe: rảnh trước, chở hết trong một chuyến, rồi xe nhỏ nhất đủ chở', async () => {
    const small = (await ok(newJob(w, w.disp))).job; // 2.900 lít
    const big = (await ok(other({ items: [{ name: 'Đồ văn phòng', qty: 1, volumeL: 12000 }] }))).job;
    const q = (id: string) => w.disp.ok('GET', `/dispatch/vehicles?jobId=${id}&startAt=${AT14}&endAt=${AT14 + 4 * HOUR}`);
    expect((await q(small.id)).map((x: any) => x.name)).toEqual(['Xe tải nhỏ', 'Xe tải lớn']);
    expect((await q(big.id)).map((x: any) => [x.name, x.fits])).toEqual([
      ['Xe tải lớn', true],
      ['Xe tải nhỏ', false],
    ]);
    // xe lớn đã có chuyến chồng giờ: xếp sau
    await toBooked(w, small.id);
    await ok(moveTrip(w, small.id, AT14, 240, { vehicleId: w.vehicle.lon }));
    const r = await q(big.id);
    expect(r.map((x: any) => [x.name, x.free])).toEqual([
      ['Xe tải nhỏ', true],
      ['Xe tải lớn', false],
    ]);
    expect(r[1].conflict.jobCode).toBe(small.code);
  });

  it('BR-31 chống trùng lịch người và xe: chồng giờ hoặc không đủ thời gian di chuyển thì từ chối', async () => {
    const a = (await ok(newJob(w, w.disp))).job;
    const b = (await ok(other())).job;
    await toBooked(w, a.id);
    await toBooked(w, b.id);
    await ok(moveTrip(w, a.id, AT14, 120)); // 14:00–16:00, xe nhỏ, An + Bình
    // người trùng giờ
    let r = await visit(w.disp, b.id, AT14 + 30 * MIN, 60, [w.staff.Cuong, w.staff.An]);
    expect(r.json().code).toBe('SCHEDULE_CONFLICT');
    expect(r.json().message).toContain('An đã có chuyến đơn');
    // xe trùng giờ (16:10 chỉ cách 10 phút, cần 30 phút quay xe)
    r = await visit(w.disp, b.id, AT14 + 130 * MIN, 120, [w.staff.Cuong], { kind: 'move', vehicleId: w.vehicle.nho, driverStaffId: w.staff.Cuong });
    expect(r.statusCode).toBe(409);
    expect(r.json().code).toBe('VEHICLE_CONFLICT');
    // 16:30 vừa đủ; xe khác giờ khác thì được
    await ok(visit(w.disp, b.id, AT14 + 150 * MIN, 120, [w.staff.Cuong], { kind: 'move', vehicleId: w.vehicle.nho, driverStaffId: w.staff.Cuong }));
    await ok(visit(w.disp, b.id, AT14 - 3 * HOUR, 60, [], { kind: 'move', vehicleId: w.vehicle.lon, driverStaffId: w.staff.Cuong }));
    // không cho chuyến ngược giờ hoặc dài quá 12 giờ
    expect(await code(visit(w.disp, b.id, AT14 + 24 * HOUR, -10, [w.staff.Cuong]))).toBe(422);
    expect(await code(visit(w.disp, b.id, AT14 + 24 * HOUR, 13 * 60, [w.staff.Cuong]))).toBe(422);
  });

  it('BR-31 chuyến đã hủy hoặc đã xong không chặn lịch mới; gửi lại cùng clientKey không tạo chuyến thứ hai', async () => {
    const a = (await ok(newJob(w, w.disp))).job;
    const body = { clientKey: key(), kind: 'survey', startAt: AT14, endAt: AT14 + HOUR, staffIds: [w.staff.An] };
    const v1 = (await ok(w.disp.req('POST', `/jobs/${a.id}/visits`, body))).visit;
    const v2 = (await ok(w.disp.req('POST', `/jobs/${a.id}/visits`, body))).visit;
    expect(v2.id).toBe(v1.id);
    expect(await code(w.disp.req('POST', `/visits/${v1.id}/cancel`, { reason: '' }))).toBe(422);
    const c = await ok(w.disp.req('POST', `/visits/${v1.id}/cancel`, { reason: 'Khách bận' }));
    expect(c.status).toBe('cancelled');
    // không còn chuyến: đơn quay về Mới nhận
    expect((await w.owner.ok('GET', `/jobs/${a.id}`)).status).toBe('new');
    await ok(visit(w.disp, a.id, AT14, 60, [w.staff.An]));
  });

  it('BR-32 đổi giờ chuyến phải có lý do, kiểm trùng lại, ghi lịch sử và nhật ký', async () => {
    const a = (await ok(newJob(w, w.disp))).job;
    const b = (await ok(other())).job;
    await ok(visit(w.disp, a.id, AT14, 60, [w.staff.An]));
    const v = (await ok(visit(w.disp, b.id, AT14 + 3 * HOUR, 60, [w.staff.An]))).visit;
    const move = { startAt: AT14 + 30 * MIN, endAt: AT14 + 90 * MIN, staffIds: [w.staff.An], note: '' };
    expect(await code(w.disp.req('PUT', `/visits/${v.id}`, { ...move, reason: '' }))).toBe(422);
    expect(await code(w.disp.req('PUT', `/visits/${v.id}`, { ...move, reason: 'Khách xin đổi' }))).toBe(409);
    const ok2 = await ok(w.disp.req('PUT', `/visits/${v.id}`, { ...move, staffIds: [w.staff.Cuong], reason: 'Khách xin đổi' }));
    expect(ok2.visit.startAt).toBe(AT14 + 30 * MIN);
    expect(ok2.visit.staff.map((s: any) => s.name)).toEqual(['Cường']);
    // đổi giờ chính nó (không tự trùng với mình)
    await ok(w.disp.req('PUT', `/visits/${v.id}`, { ...move, startAt: AT14 + 40 * MIN, staffIds: [w.staff.Cuong], reason: 'Lùi 10 phút' }));
    const x = await w.owner.ok('GET', `/jobs/${b.id}`);
    expect(x.events.at(-1).note).toContain('Lùi 10 phút');
    expect(w.t.ctx.db.get<{ n: number }>("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'visit.update'")!.n).toBe(2);
  });

  it('lịch theo ngày của cơ sở: người đi chuyến chỉ thấy chuyến của mình, điều phối thấy cả đơn chưa có chuyến và danh sách xe', async () => {
    const a = (await ok(newJob(w, w.disp))).job;
    const b = (await ok(other())).job;
    await ok(other({ customerPhone: '0988000222', address: '7 Hào Nam' }));
    await ok(visit(w.disp, a.id, AT14, 60, [w.staff.An]));
    // 23:30 giờ Việt Nam ngày 15 = 16:30 UTC: vẫn thuộc ngày 15 của cơ sở
    await ok(visit(w.disp, b.id, Date.UTC(2026, 11, 15, 16, 30), 20, [w.staff.Binh]));
    const all = await w.disp.ok('GET', `/schedule?from=${DAY}&to=${DAY}`);
    expect(all.visits.length).toBe(2);
    expect(all.unscheduled.length).toBe(1);
    expect(all.staff.map((s: any) => [s.name, s.isDriver])).toEqual([
      ['An', true],
      ['Bình', false],
      ['Cường', true],
    ]);
    expect(all.vehicles.map((v: any) => v.name).sort()).toEqual(['Xe tải lớn', 'Xe tải nhỏ']);
    const mine = await w.techAn.ok('GET', `/schedule?from=${DAY}&to=${DAY}`);
    expect(mine.visits.map((v: any) => v.jobId)).toEqual([a.id]);
    expect(mine.unscheduled).toEqual([]);
    expect((await w.disp.ok('GET', '/schedule?from=2026-12-16&to=2026-12-16')).visits.length).toBe(0);
  });
});

describe('trên đường', () => {
  it('BR-34 TC-07 check-in → check-out tính giờ công theo phút, tiền giờ công theo đơn giá của từng người', async () => {
    const j = (await ok(newJob(w, w.disp))).job;
    const v = (await ok(visit(w.disp, j.id, AT14, 120, [w.staff.An, w.staff.Binh]))).visit;
    expect(await code(w.techAn.req('POST', `/visits/${v.id}/checkout`, {}))).toBe(409);
    w.clock.now = AT14 + 10 * MIN;
    const ci = await ok(w.techAn.req('POST', `/visits/${v.id}/checkin`, {}));
    expect(ci.status).toBe('in_progress');
    // bấm lại không ghi hai lần
    await ok(w.techAn.req('POST', `/visits/${v.id}/checkin`, {}));
    let x = await w.owner.ok('GET', `/jobs/${j.id}`);
    expect(x.status).toBe('surveying');
    expect(x.responseMinutes).toBe(Math.round((AT14 + 10 * MIN - T0) / MIN));
    // đang chạy thì không đổi / hủy chuyến
    expect(await code(w.disp.req('POST', `/visits/${v.id}/cancel`, { reason: 'x' }))).toBe(409);
    w.clock.now = AT14 + 100 * MIN;
    const co = await ok(w.techBinh.req('POST', `/visits/${v.id}/checkout`, { resultNote: 'Đã khảo sát, khoảng 3 m³' }));
    expect(co.status).toBe('done');
    expect(co.staff.map((s: any) => [s.name, s.minutes, s.pay])).toEqual([
      ['An', 90, 90000],
      ['Bình', 90, 60000],
    ]);
    x = await w.owner.ok('GET', `/jobs/${j.id}`);
    expect(x.laborMinutes).toBe(180);
    const p = await w.owner.ok('GET', `/payroll?from=${DAY}&to=${DAY}`);
    expect(p.rows.find((r: any) => r.name === 'An')).toMatchObject({ laborMinutes: 90, hourlyPay: 90000, net: 90000 });
  });

  it('BR-34 người không có tên trong đội không check-in được; chưa check-out chuyến trước thì không sang chuyến khác; xe đang chạy thì không chạy chuyến khác', async () => {
    const a = (await ok(newJob(w, w.disp))).job;
    const b = (await ok(other())).job;
    const va = (await ok(visit(w.disp, a.id, AT14, 60, [w.staff.An]))).visit;
    const vb = (await ok(visit(w.disp, b.id, AT14 + 2 * HOUR, 60, [w.staff.An]))).visit;
    expect(await code(w.techBinh.req('POST', `/visits/${va.id}/checkin`, {}))).toBe(403);
    await ok(w.techAn.req('POST', `/visits/${va.id}/checkin`, {}));
    const r = await w.techAn.req('POST', `/visits/${vb.id}/checkin`, {});
    expect(r.statusCode).toBe(409);
    expect(r.json().code).toBe('STILL_ON_SITE');
    await ok(w.techAn.req('POST', `/visits/${va.id}/checkout`, {}));
    await ok(w.techAn.req('POST', `/visits/${vb.id}/checkin`, {}));
    await ok(w.techAn.req('POST', `/visits/${vb.id}/checkout`, {}));
    // xe: chuyến trước chạy quá giờ, chuyến sau (người khác) chưa chạy được
    await toBooked(w, a.id, 'surveying');
    await toBooked(w, b.id, 'surveying');
    const m1 = (await ok(moveTrip(w, a.id, AT14 + 24 * HOUR, 60))).visit;
    const m2 = (await ok(visit(w.disp, b.id, AT14 + 26 * HOUR, 60, [], { kind: 'move', vehicleId: w.vehicle.nho, driverStaffId: w.staff.Cuong }))).visit;
    await ok(w.techAn.req('POST', `/visits/${m1.id}/checkin`, {}));
    const r2 = await w.disp.req('POST', `/visits/${m2.id}/checkin`, {});
    expect(r2.json().code).toBe('VEHICLE_BUSY');
  });

  it('BR-34 sửa giờ công cần quyền và lý do, ghi nhật ký; kỳ lương đã chốt thì khóa', async () => {
    const j = (await ok(newJob(w, w.disp))).job;
    const v = (await ok(visit(w.disp, j.id, AT14, 60, [w.staff.An]))).visit;
    expect(await code(w.disp.req('POST', `/visits/${v.id}/labor`, { staffId: w.staff.An, minutes: 60, reason: 'x' }))).toBe(422);
    w.clock.now = AT14;
    await ok(w.techAn.req('POST', `/visits/${v.id}/checkin`, {}));
    w.clock.now = AT14 + 5 * HOUR; // quên check-out
    await ok(w.techAn.req('POST', `/visits/${v.id}/checkout`, {}));
    expect(await code(w.techAn.req('POST', `/visits/${v.id}/labor`, { staffId: w.staff.An, minutes: 60, reason: 'Quên check-out' }))).toBe(403);
    expect(await code(w.disp.req('POST', `/visits/${v.id}/labor`, { staffId: w.staff.An, minutes: 60, reason: '' }))).toBe(422);
    const e = await ok(w.disp.req('POST', `/visits/${v.id}/labor`, { staffId: w.staff.An, minutes: 75, reason: 'Quên check-out' }));
    expect(e.staff[0]).toMatchObject({ minutes: 75, pay: 75000 });
    expect(w.t.ctx.db.get<{ n: number }>("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'visit.labor'")!.n).toBe(1);
    await w.owner.ok('POST', '/payroll/periods', { from: '2026-12-01', to: '2026-12-31' });
    expect(await code(w.disp.req('POST', `/visits/${v.id}/labor`, { staffId: w.staff.An, minutes: 60, reason: 'Sửa lại' }))).toBe(409);
  });

  it('BR-16 bàn giao khi còn chuyến đang chạy thì phải check-out trước; chuyến đã xếp còn lại tự hủy', async () => {
    const j = (await ok(newJob(w, w.disp))).job;
    const v = (await ok(visit(w.disp, j.id, AT14 - 2 * HOUR, 60, [w.staff.Cuong]))).visit;
    const later = (await ok(visit(w.disp, j.id, AT14 + 24 * HOUR, 60, [w.staff.Cuong], { kind: 'unpack' }))).visit;
    await ok(w.disp.req('POST', `/visits/${v.id}/checkin`, {}));
    await toReady(w, j.id, 'surveying');
    expect(await code(accept(w.techAn, j.id, [{ method: 'transfer', amount: TOTAL }]))).toBe(409);
    await ok(w.disp.req('POST', `/visits/${v.id}/checkout`, {}));
    await ok(accept(w.techAn, j.id, [{ method: 'transfer', amount: TOTAL }]));
    const vs = await w.owner.ok('GET', `/jobs/${j.id}/visits`);
    expect(vs.find((x: any) => x.id === later.id).status).toBe('cancelled');
  });
});

describe('kiểm đếm theo chuyến', () => {
  it('BR-39 chở nhiều chuyến: bốc không vượt số khai, giao không vượt số đã bốc; giao đủ thì đơn tự sang Chờ bàn giao', async () => {
    const j = (await ok(newJob(w, w.disp))).job;
    await toBooked(w, j.id);
    const [tl, giuong, sach] = ['Tủ lạnh hai cánh', 'Giường 1m8', 'Thùng sách'].map((n) => j.items.find((i: any) => i.name === n));
    const v1 = (await ok(moveTrip(w, j.id, AT14, 120))).visit;
    const v2 = (await ok(moveTrip(w, j.id, AT14 + 3 * HOUR, 120))).visit;
    expect(await code(w.techAn.req('POST', `/visits/${v1.id}/count`, { stage: 'deliver', items: [{ itemId: tl.id, qty: 1 }] }))).toBe(409);
    await ok(w.techAn.req('POST', `/visits/${v1.id}/checkin`, {}));
    expect((await w.owner.ok('GET', `/jobs/${j.id}`)).status).toBe('moving');
    const c1 = await ok(w.techAn.req('POST', `/visits/${v1.id}/count`, { stage: 'load', items: [{ itemId: tl.id, qty: 1 }, { itemId: giuong.id, qty: 1 }, { itemId: sach.id, qty: 4 }] }));
    expect(c1.visit.loadedL).toBe(800 + 1500 + 240);
    expect(await code(w.techAn.req('POST', `/visits/${v1.id}/count`, { stage: 'deliver', items: [{ itemId: sach.id, qty: 5 }] }))).toBe(422);
    // giao thiếu 1 thùng: check-out phải đếm lại hoặc ghi lý do
    await ok(w.techAn.req('POST', `/visits/${v1.id}/count`, { stage: 'deliver', items: [{ itemId: tl.id, qty: 1 }, { itemId: giuong.id, qty: 1 }, { itemId: sach.id, qty: 3 }] }));
    const r = await w.techAn.req('POST', `/visits/${v1.id}/checkout`, { receiverName: 'Chị Lan' });
    expect(r.json().code).toBe('COUNT_MISMATCH');
    expect(r.json().message).toContain('Thùng sách 3/4');
    expect(await code(w.techAn.req('POST', `/visits/${v1.id}/checkout`, {}))).toBe(422); // thiếu tên người nhận
    await ok(w.techAn.req('POST', `/visits/${v1.id}/count`, { stage: 'deliver', items: [{ itemId: sach.id, qty: 4 }] }));
    await ok(w.techAn.req('POST', `/visits/${v1.id}/checkout`, { receiverName: 'Chị Lan', km: 9 }));
    let x = await w.owner.ok('GET', `/jobs/${j.id}`);
    expect(x.status).toBe('moving');
    expect(x.items.find((i: any) => i.id === sach.id)).toMatchObject({ loaded: 4, delivered: 4 });
    // chuyến 2: còn 6 thùng, bốc 7 thì vượt số khai
    expect(await code(w.techAn.req('POST', `/visits/${v2.id}/count`, { stage: 'load', items: [{ itemId: sach.id, qty: 7 }] }))).toBe(422);
    await ok(w.techAn.req('POST', `/visits/${v2.id}/checkin`, {}));
    await countAll(w, w.techAn, v2, 'load');
    await countAll(w, w.techAn, v2, 'deliver');
    await ok(w.techAn.req('POST', `/visits/${v2.id}/checkout`, { receiverName: 'Chị Lan', km: 9 }));
    x = await w.owner.ok('GET', `/jobs/${j.id}`);
    expect(x).toMatchObject({ status: 'ready', result: 'moved' });
    expect(x.items.every((i: any) => i.delivered === i.qty)).toBe(true);
    expect(x.events.filter((e: any) => e.kind === 'count').length).toBeGreaterThanOrEqual(4);
  });

  it('BR-39 BR-40 giao thiếu có lý do: tự ghi yêu cầu bồi thường mất, chờ quyết định mới bàn giao', async () => {
    const j = (await ok(newJob(w, w.disp))).job;
    await toBooked(w, j.id);
    const v = (await ok(moveTrip(w, j.id, AT14))).visit;
    await ok(w.techAn.req('POST', `/visits/${v.id}/checkin`, {}));
    await countAll(w, w.techAn, v, 'load');
    const sach = j.items.find((i: any) => i.name === 'Thùng sách');
    const items = j.items.map((i: any) => ({ itemId: i.id, qty: i.id === sach.id ? 9 : i.qty }));
    await ok(w.techAn.req('POST', `/visits/${v.id}/count`, { stage: 'deliver', items }));
    await ok(w.techAn.req('POST', `/visits/${v.id}/checkout`, { receiverName: 'Chị Lan', shortageReason: 'Không tìm thấy 1 thùng khi dỡ' }));
    const x = await w.owner.ok('GET', `/jobs/${j.id}`);
    expect(x.status).toBe('ready');
    expect(x.claims).toMatchObject([{ kind: 'loss', qty: 1, state: 'open', itemName: 'Thùng sách' }]);
    expect(x.items.find((i: any) => i.id === sach.id)).toMatchObject({ loaded: 10, delivered: 9, lost: 1 });
    expect((await accept(w.disp, j.id, [{ method: 'cash', amount: TOTAL }])).json().code).toBe('CLAIM_OPEN');
    await ok(w.owner.req('POST', `/claims/${x.claims[0].id}/decide`, { from: 'open', decision: 'accepted', amount: 200000, reason: 'Đền sách theo giá khách khai' }));
    await ok(accept(w.disp, j.id, [{ method: 'cash', amount: TOTAL - 200000 }]));
  });

  it('BR-39 đồ bốc lên vượt thùng xe thì cảnh báo (không chặn)', async () => {
    const j = (await ok(newJob(w, w.disp, { items: [{ name: 'Kệ kho', qty: 3, volumeL: 3000 }] }))).job;
    await toBooked(w, j.id);
    const v = (await ok(moveTrip(w, j.id, AT14))).visit;
    const r = await ok(w.techAn.req('POST', `/visits/${v.id}/count`, { stage: 'load', items: [{ itemId: j.items[0].id, qty: 3 }] }));
    expect(r.warnings.join(' ')).toContain('vượt thùng xe Xe tải nhỏ');
  });
});

describe('chi phí chuyến, đối soát tài xế', () => {
  it('BR-41 chi phí chuyến: tài xế ứng hoặc cơ sở trả (vào sổ chi); chỉ nhiên liệu ghi số lít; không ghi trùng', async () => {
    const j = (await ok(newJob(w, w.disp))).job;
    await toBooked(w, j.id);
    const v = (await ok(moveTrip(w, j.id, AT14))).visit;
    const fuel = { clientKey: key(), kind: 'fuel', amount: 150000, liters: 6, paidBy: 'driver' };
    expect(await code(w.techAn.req('POST', `/visits/${v.id}/costs`, fuel))).toBe(422); // chưa chạy
    await ok(w.techAn.req('POST', `/visits/${v.id}/checkin`, {}));
    await ok(w.techAn.req('POST', `/visits/${v.id}/costs`, fuel));
    const y = await ok(w.techAn.req('POST', `/visits/${v.id}/costs`, fuel));
    expect(y.costs.length).toBe(1);
    expect(y.costs[0]).toMatchObject({ kind: 'fuel', amount: 150000, liters: 6, paidBy: 'driver', staffId: w.staff.An });
    expect(await code(w.techAn.req('POST', `/visits/${v.id}/costs`, { clientKey: key(), kind: 'toll', amount: 40000, liters: 2, paidBy: 'driver' }))).toBe(422);
    expect(await code(w.techAn.req('POST', `/visits/${v.id}/costs`, { clientKey: key(), kind: 'toll', amount: 40000, paidBy: 'company', method: 'cash' }))).toBe(403);
    // người trong đội ghi giúp: vẫn tính vào tài xế của chuyến; người ngoài đội không ghi được
    await ok(w.techBinh.req('POST', `/visits/${v.id}/costs`, { clientKey: key(), kind: 'parking', amount: 20000, paidBy: 'driver' }));
    expect(await code(w.keeper.req('POST', `/visits/${v.id}/costs`, { clientKey: key(), kind: 'parking', amount: 20000, paidBy: 'driver' }))).toBe(403);
    await ok(w.owner.req('POST', `/visits/${v.id}/costs`, { clientKey: key(), kind: 'toll', amount: 40000, paidBy: 'company', method: 'cash', note: 'Trạm cầu' }));
    const book = await w.owner.ok('GET', `/cash?day=${DAY}`);
    expect(book.cashOut).toBe(40000);
    const cod = await w.disp.ok('GET', '/cod');
    expect(cod.staff).toMatchObject([{ name: 'An', amount: 0, expense: 170000, expenseCount: 2, net: -170000 }]);
  });

  it('BR-33 BR-41 tài xế thu tiền mặt khi bàn giao, ứng chi phí; đối soát nộp phần chênh, phải đúng số đang thấy', async () => {
    const j = (await ok(newJob(w, w.disp))).job;
    const v = await toReady(w, j.id);
    await ok(w.techAn.req('POST', `/visits/${v.id}/costs`, { clientKey: key(), kind: 'fuel', amount: 150000, liters: 6, paidBy: 'driver' }));
    expect(await code(accept(w.techAn, j.id, [{ method: 'transfer', amount: TOTAL, collectorStaffId: w.staff.An }]))).toBe(422);
    await ok(accept(w.techAn, j.id, [{ method: 'cash', amount: TOTAL, collectorStaffId: w.staff.An }]));
    let book = await w.owner.ok('GET', `/cash?day=${DAY}`);
    expect(book.ticketCash).toBe(0);
    let cod = await w.disp.ok('GET', '/cod');
    expect(cod.staff).toMatchObject([{ name: 'An', amount: TOTAL, count: 1, expense: 150000, net: TOTAL - 150000 }]);
    expect(await code(w.techAn.req('GET', '/cod'))).toBe(403);
    const rep = await w.owner.ok('GET', `/reports?from=${DAY}&to=${DAY}`);
    expect([rep.codHeld, rep.expenseHeld]).toEqual([TOTAL, 150000]);
    // lệch số đang thấy (máy khác vừa ghi thêm) thì báo tải lại
    expect(await code(w.disp.req('POST', '/cod/remit', { clientKey: key(), staffId: w.staff.An, cod: TOTAL, expense: 0 }))).toBe(409);
    expect(await code(w.disp.req('POST', '/cod/remit', { clientKey: key(), staffId: w.staff.An, cod: 0, expense: 0 }))).toBe(422);
    const k = key();
    cod = await ok(w.disp.req('POST', '/cod/remit', { clientKey: k, staffId: w.staff.An, cod: TOTAL, expense: 150000, note: 'Nộp cuối ngày' }));
    await ok(w.disp.req('POST', '/cod/remit', { clientKey: k, staffId: w.staff.An, cod: TOTAL, expense: 150000 }));
    expect(cod.staff).toEqual([]);
    expect(cod.remits).toMatchObject([{ name: 'An', cod: TOTAL, expense: 150000, amount: TOTAL - 150000 }]);
    book = await w.owner.ok('GET', `/cash?day=${DAY}`);
    expect(book).toMatchObject({ ticketCash: TOTAL - 150000, codRemitted: TOTAL - 150000 });
  });

  it('BR-33 hủy đơn khi tài xế còn giữ tiền cọc thu hộ thì phải đối soát trước', async () => {
    const j = (await ok(newJob(w, w.disp))).job;
    await ok(w.techAn.req('POST', `/jobs/${j.id}/payments`, { clientKey: key(), method: 'cash', amount: 200000, collectorStaffId: w.staff.An }));
    const r = await w.owner.req('POST', `/jobs/${j.id}/cancel`, { reason: 'Khách hủy', refundMethod: 'cash' });
    expect(r.json().code).toBe('COD_HELD');
    await ok(w.disp.req('POST', '/cod/remit', { clientKey: key(), staffId: w.staff.An, cod: 200000, expense: 0 }));
    await ok(w.owner.req('POST', `/jobs/${j.id}/cancel`, { reason: 'Khách hủy', refundMethod: 'cash' }));
  });
});

describe('báo cáo điều phối', () => {
  it('BR-36 công suất xe, km, nhiên liệu so định mức, tỷ lệ đúng giờ, thời gian phản hồi theo mức ưu tiên', async () => {
    const a = (await ok(newJob(w, w.disp, { priority: 'urgent' }))).job; // nhận lúc 09:00
    const va = (await ok(visit(w.disp, a.id, T0 + HOUR, 60, [w.staff.Cuong]))).visit;
    w.clock.now = T0 + HOUR + 5 * MIN; // đến sau 5 phút: đúng giờ
    await ok(w.disp.req('POST', `/visits/${va.id}/checkin`, {}));
    w.clock.now = T0 + 2 * HOUR;
    await ok(w.disp.req('POST', `/visits/${va.id}/checkout`, {}));
    await toBooked(w, a.id, 'surveying');
    const m = (await ok(moveTrip(w, a.id, AT14, 300))).visit;
    w.clock.now = AT14 + 40 * MIN; // đến trễ 40 phút
    await ok(w.techAn.req('POST', `/visits/${m.id}/checkin`, {}));
    await countAll(w, w.techAn, m, 'load');
    await countAll(w, w.techAn, m, 'deliver');
    await ok(w.techAn.req('POST', `/visits/${m.id}/costs`, { clientKey: key(), kind: 'fuel', amount: 100000, liters: 4, paidBy: 'driver' }));
    w.clock.now = AT14 + 40 * MIN + 4 * HOUR;
    await ok(w.techAn.req('POST', `/visits/${m.id}/checkout`, { receiverName: 'Chị Lan', km: 25 }));
    await ok(accept(w.disp, a.id, [{ method: 'transfer', amount: TOTAL }]));
    const r = await w.owner.ok('GET', `/reports?from=${DAY}&to=${DAY}`);
    expect(r.responseByPriority).toEqual([{ priority: 'urgent', jobs: 1, avgMin: 65 }]);
    expect(r.onTimeRate).toBe(50);
    const byName = Object.fromEntries(r.byVehicle.map((x: any) => [x.name, x]));
    expect(byName['Xe tải lớn']).toMatchObject({ trips: 0, minutes: 0, utilization: 0 });
    expect(byName['Xe tải nhỏ']).toMatchObject({ trips: 1, minutes: 240, utilization: 40, km: 25, fuelLiters: 4, fuelNormLiters: 3, fuelCost: 100000 });
    expect(r.byTech.find((x: any) => x.name === 'An')).toMatchObject({ laborMinutes: 240, visits: 1 });
    expect(r.laborCost).toBe(240000 + 160000);
  });
});
