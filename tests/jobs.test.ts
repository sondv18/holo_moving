// SPDX-License-Identifier: GPL-3.0-or-later
// Đơn chuyển nhà (BR-01 đến BR-22, BR-37, BR-38, BR-40), tiền công (TC-), kho vật tư đóng gói. Tên test theo mã quy tắc ở docs/02-dac-ta.md.
// Chuyến, xe, đội, kiểm đếm theo chuyến, chi phí chuyến, đối soát tài xế: tests/dispatch.test.ts.
import { createRequire } from 'node:module';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  AT14,
  DAY,
  HOUR,
  TOTAL,
  accept,
  approveAll,
  code,
  countAll,
  issueAll,
  key,
  makeWorld,
  moveTrip,
  newJob,
  ok,
  quoteStd,
  status,
  toBooked,
  toReady,
  visit,
  type World,
} from './helpers-mv.ts';

let w: World;
beforeEach(async () => {
  w = await makeWorld();
});
afterEach(async () => {
  await w.t.app.close();
});

describe('nhận yêu cầu', () => {
  it('BR-01 bắt buộc khách, địa chỉ đi, địa chỉ đến; khách cũ nhận theo số điện thoại', async () => {
    expect(await code(newJob(w, w.disp, { customerName: '', customerPhone: '' }))).toBe(422);
    expect(await code(newJob(w, w.disp, { address: '' }))).toBe(422);
    expect(await code(newJob(w, w.disp, { toAddress: '' }))).toBe(422);
    const a = (await ok(newJob(w, w.disp))).job;
    const b = (await ok(newJob(w, w.disp, { customerName: 'Lan', address: '30 Thái Hà' }))).job;
    expect(a.customerId).toBe(b.customerId);
    expect(a.customerPhone).toBe('0901234567');
    expect(a).toMatchObject({ status: 'new', inspectionFee: 100000, areaName: 'Đống Đa', priority: 'normal' });
    expect(a).toMatchObject({ fromFloor: 4, fromElevator: false, toAddress: '88 Trần Duy Hưng', toFloor: 10, toElevator: true, distanceKm: 8 });
    // địa chỉ đầu tiên lưu vào hồ sơ khách
    expect((await w.owner.ok('GET', `/customers/${a.customerId}`)).address).toBe('12 ngõ 5 Láng Hạ');
  });

  it('BR-01 cảnh báo khách đang có đơn chưa xong', async () => {
    await ok(newJob(w, w.disp));
    const r = await ok(newJob(w, w.disp));
    expect(r.warnings.join(' ')).toContain('CN-261215-001');
  });

  it('BR-02 mã đơn theo ngày CN-yyMMdd-NNN', async () => {
    const a = (await ok(newJob(w, w.disp))).job;
    const b = (await ok(newJob(w, w.disp, { customerPhone: '0911000222' }))).job;
    expect(a.code).toBe('CN-261215-001');
    expect(b.code).toBe('CN-261215-002');
  });

  it('BR-03 gửi lại cùng clientKey không tạo đơn, không cọc hai lần', async () => {
    const body = { clientKey: key(), customerName: 'Minh', address: '1 Phố Huế', toAddress: '5 Kim Mã', deposit: { method: 'cash', amount: 500000 } };
    const a = await ok(w.disp.req('POST', '/jobs', body));
    const b = await ok(w.disp.req('POST', '/jobs', body));
    expect(b.job.id).toBe(a.job.id);
    expect(b.job.paid).toBe(500000);
    expect((await w.owner.ok('GET', '/jobs?filter=all')).length).toBe(1);
  });

  it('BR-04 khu vực, kỹ năng phải có trong danh mục; mức ưu tiên và ngày khách muốn chuyển lưu đúng', async () => {
    expect(await code(newJob(w, w.disp, { areaId: 'khong-co' }))).toBe(404);
    expect(await code(newJob(w, w.disp, { skillId: 'khong-co' }))).toBe(404);
    const want = AT14 + 24 * HOUR;
    const j = (await ok(newJob(w, w.disp, { priority: 'urgent', requestedAt: want, accessNote: 'Xe tải chỉ vào sau 21 giờ' }))).job;
    expect([j.priority, j.requestedAt, j.accessNote]).toEqual(['urgent', want, 'Xe tải chỉ vào sau 21 giờ']);
    expect((await w.owner.ok('GET', '/jobs?priority=urgent')).map((x: any) => x.id)).toEqual([j.id]);
    expect((await w.owner.ok('GET', `/jobs?area=${w.area.CauGiay}`)).length).toBe(0);
  });

  it('BR-05 ảnh khảo sát / bốc xếp / giao / hỏng: đúng định dạng, tối đa 20 ảnh, gắn chuyến, xem lại được', async () => {
    const j = (await ok(newJob(w, w.disp))).job;
    const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    expect(await code(w.techAn.req('POST', `/jobs/${j.id}/photos`, { dataUrl: 'data:image/gif;base64,R0lGOD' }))).toBe(422);
    expect(await code(w.techAn.req('POST', `/jobs/${j.id}/photos`, { dataUrl: png, visitId: 'khong-co' }))).toBe(404);
    let last: any;
    for (let k = 0; k < 20; k++) last = await ok(w.techAn.req('POST', `/jobs/${j.id}/photos`, { kind: k < 10 ? 'survey' : 'loading', dataUrl: png, caption: `Góc ${k}` }));
    expect(last.photos.length).toBe(20);
    expect(last.photos.at(-1).kind).toBe('loading');
    expect(await code(w.techAn.req('POST', `/jobs/${j.id}/photos`, { dataUrl: png }))).toBe(422);
    const img = await w.disp.req('GET', `/jobs/${j.id}/photos/${last.photos[0].id}`);
    expect(img.statusCode).toBe(200);
    expect(img.headers['content-type']).toBe('image/png');
  });
});

describe('danh sách đồ', () => {
  it('BR-38 danh sách đồ: tổng khối lượng, đồ dễ vỡ, cần tháo lắp; đơn đã chốt sửa phải có lý do', async () => {
    const j = (await ok(newJob(w, w.disp))).job;
    expect(j.items.length).toBe(3);
    expect(j.volumeL).toBe(800 + 1500 + 10 * 60);
    expect(j.items.find((i: any) => i.name === 'Thùng sách')).toMatchObject({ qty: 10, fragile: true, loaded: 0, delivered: 0 });
    expect(j.items.find((i: any) => i.name === 'Giường 1m8').disassembly).toBe(true);
    // Trước khi chốt: sửa tự do, thêm món mới
    const items = j.items.map((i: any) => ({ id: i.id, name: i.name, room: i.room, qty: i.qty, volumeL: i.volumeL, fragile: i.fragile, disassembly: i.disassembly }));
    let x = await ok(w.disp.req('PUT', `/jobs/${j.id}/items`, { items: [...items, { name: 'Máy giặt', qty: 1, volumeL: 400 }] }));
    expect(x.volumeL).toBe(3300);
    await toBooked(w, j.id);
    const cur = x.items.map((i: any) => ({ id: i.id, name: i.name, qty: i.qty, volumeL: i.volumeL }));
    expect(await code(w.disp.req('PUT', `/jobs/${j.id}/items`, { items: cur }))).toBe(422);
    x = await ok(w.disp.req('PUT', `/jobs/${j.id}/items`, { items: cur.filter((i: any) => i.name !== 'Máy giặt'), reason: 'Khách để lại máy giặt' }));
    expect(x.items.length).toBe(3);
    expect(x.events.at(-1)).toMatchObject({ kind: 'items' });
  });

  it('BR-38 món đã bốc lên xe không xóa, không giảm dưới số đã bốc', async () => {
    const j = (await ok(newJob(w, w.disp))).job;
    await toBooked(w, j.id);
    const v = (await ok(moveTrip(w, j.id, AT14))).visit;
    await ok(w.techAn.req('POST', `/visits/${v.id}/checkin`, {}));
    const sach = j.items.find((i: any) => i.name === 'Thùng sách');
    await ok(w.techAn.req('POST', `/visits/${v.id}/count`, { stage: 'load', items: [{ itemId: sach.id, qty: 6 }] }));
    const all = j.items.map((i: any) => ({ id: i.id, name: i.name, qty: i.qty, volumeL: i.volumeL }));
    expect(await code(w.disp.req('PUT', `/jobs/${j.id}/items`, { items: all.filter((i: any) => i.id !== sach.id), reason: 'x' }))).toBe(422);
    expect(await code(w.disp.req('PUT', `/jobs/${j.id}/items`, { items: all.map((i: any) => (i.id === sach.id ? { ...i, qty: 5 } : i)), reason: 'x' }))).toBe(422);
    const x = await ok(w.disp.req('PUT', `/jobs/${j.id}/items`, { items: all.map((i: any) => (i.id === sach.id ? { ...i, qty: 12 } : i)), reason: 'Thêm 2 thùng' }));
    expect(x.items.find((i: any) => i.id === sach.id)).toMatchObject({ qty: 12, loaded: 6 });
  });
});

describe('trạng thái và lịch sử', () => {
  it('BR-06 chỉ chuyển theo bảng, sai trạng thái đang thấy thì báo xung đột', async () => {
    const j = (await ok(newJob(w, w.disp))).job;
    expect(await code(status(w.techAn, j.id, 'new', 'moving'))).toBe(422);
    expect(await code(status(w.techAn, j.id, 'new', 'surveying'))).toBe(422);
    await ok(visit(w.disp, j.id, w.clock.now + HOUR, 60, [w.staff.An]));
    await ok(status(w.techAn, j.id, 'scheduled', 'surveying'));
    // máy khác vẫn thấy Đã hẹn khảo sát
    expect(await code(status(w.techAn, j.id, 'scheduled', 'surveying'))).toBe(409);
    expect(await code(quoteStd(w, w.owner, j.id, 'scheduled'))).toBe(409);
    await ok(quoteStd(w, w.owner, j.id, 'surveying'));
    await ok(approveAll(w, w.disp, j.id));
    // chưa chở thì không sang Chờ bàn giao (trừ khi khách thôi chuyển)
    expect(await code(status(w.owner, j.id, 'booked', 'ready'))).toBe(422);
    expect((await w.owner.ok('GET', `/jobs/${j.id}`)).status).toBe('booked');
  });

  it('BR-06 chưa giao đủ đồ thì không sang Chờ bàn giao', async () => {
    const j = (await ok(newJob(w, w.disp))).job;
    await toBooked(w, j.id);
    const v = (await ok(moveTrip(w, j.id, AT14))).visit;
    await ok(w.techAn.req('POST', `/visits/${v.id}/checkin`, {}));
    const tl = j.items.find((i: any) => i.name === 'Tủ lạnh hai cánh');
    await ok(w.techAn.req('POST', `/visits/${v.id}/count`, { stage: 'load', items: [{ itemId: tl.id, qty: 1 }] }));
    await ok(w.techAn.req('POST', `/visits/${v.id}/count`, { stage: 'deliver', items: [{ itemId: tl.id, qty: 1 }] }));
    await ok(w.techAn.req('POST', `/visits/${v.id}/checkout`, { receiverName: 'Chị Lan' }));
    expect((await w.owner.ok('GET', `/jobs/${j.id}`)).status).toBe('moving');
    const r = await status(w.owner, j.id, 'moving', 'ready');
    expect(r.statusCode).toBe(409);
    expect(r.json().code).toBe('ITEMS_NOT_DELIVERED');
  });

  it('BR-07 mọi thay đổi ghi lịch sử: người, thời điểm, từ → tới; sửa đơn cần lý do', async () => {
    const j = (await ok(newJob(w, w.disp))).job;
    await ok(visit(w.disp, j.id, w.clock.now + HOUR, 60, [w.staff.An]));
    await ok(status(w.techAn, j.id, 'scheduled', 'surveying', { note: 'Bắt đầu khảo sát' }));
    await ok(w.owner.req('POST', `/jobs/${j.id}/notes`, { note: 'Khách gọi hỏi giá' }));
    const x = await w.owner.ok('GET', `/jobs/${j.id}`);
    expect(x.events.map((e: any) => e.kind)).toEqual(['create', 'visit', 'status', 'note']);
    expect(x.events[1]).toMatchObject({ fromStatus: 'new', toStatus: 'scheduled', by: 'dieuphoi' });
    expect(x.events[2]).toMatchObject({ fromStatus: 'scheduled', toStatus: 'surveying', note: 'Bắt đầu khảo sát', by: 'thoan' });
    const edit = await ok(
      w.disp.req('PUT', `/jobs/${j.id}`, { customerName: 'Chị Lan', customerPhone: '0901234567', address: '12 ngõ 5 Láng Hạ', toAddress: '90 Trần Duy Hưng', toFloor: 12, toElevator: true, reason: 'Khách đổi căn hộ' }),
    );
    expect(edit.toAddress).toBe('90 Trần Duy Hưng');
    expect(edit.events.at(-1)).toMatchObject({ kind: 'edit', note: 'Khách đổi căn hộ' });
    expect(await code(w.disp.req('PUT', `/jobs/${j.id}`, { customerName: 'A', address: 'B', toAddress: 'C', reason: '' }))).toBe(422);
  });

  it('tìm theo số điện thoại, địa chỉ đi / đến, mã đơn; lọc theo người phụ trách; xuất Excel', async () => {
    const a = (await ok(newJob(w, w.disp))).job;
    await ok(newJob(w, w.disp, { customerName: 'Anh Tú', customerPhone: '0988000111', address: '7 Nguyễn Trãi', toAddress: '45 Hoàng Quốc Việt' }));
    expect((await w.owner.ok('GET', '/jobs?q=234567')).map((x: any) => x.id)).toEqual([a.id]);
    expect((await w.owner.ok('GET', `/jobs?q=${encodeURIComponent('Hoàng Quốc')}`)).length).toBe(1);
    expect((await w.owner.ok('GET', `/jobs?q=${encodeURIComponent('Láng Hạ')}`)).length).toBe(1);
    expect((await w.owner.ok('GET', `/jobs?q=${a.code}`)).length).toBe(1);
    await ok(w.owner.req('POST', `/jobs/${a.id}/assign`, { techStaffId: w.staff.An }));
    expect((await w.techAn.ok('GET', '/jobs?filter=mine')).map((x: any) => x.id)).toEqual([a.id]);
    const x = await w.owner.req('GET', '/jobs/export?filter=all');
    expect(x.statusCode).toBe(200);
    expect(x.headers['content-type']).toContain('spreadsheetml');
  });
});

describe('báo giá và duyệt', () => {
  it('BR-08 giá máy chủ tính theo bảng giá; sửa giá cần quyền; dịch vụ tự nhập phải có giá', async () => {
    const j = (await ok(newJob(w, w.disp))).job;
    const q = await ok(quoteStd(w, w.techAn, j.id));
    expect(q.status).toBe('quoted');
    expect(q.pendingAmount).toBe(TOTAL);
    expect(q.lines.map((l: any) => [l.name, l.qty, l.price])).toEqual([
      ['Thùng carton 60 lít', 20, 25000],
      ['Xe tải chở trọn chuyến', 1, 800000],
      ['Nhân công bốc xếp', 3, 300000],
    ]);
    const j2 = (await ok(newJob(w, w.disp, { customerPhone: '0911222333' }))).job;
    expect(await code(w.techAn.req('POST', `/jobs/${j2.id}/quote`, { from: 'new', lines: [{ kind: 'labor', serviceId: w.svc.xe, qty: 1, price: 1 }] }))).toBe(403);
    expect(await code(w.disp.req('POST', `/jobs/${j2.id}/quote`, { from: 'new', lines: [{ kind: 'labor', serviceId: w.svc.xe, qty: 1 }] }))).toBe(403);
    expect(await code(w.owner.req('POST', `/jobs/${j2.id}/quote`, { from: 'new', lines: [{ kind: 'labor', name: 'Cẩu đàn piano', qty: 1 }] }))).toBe(422);
    const own = await ok(w.owner.req('POST', `/jobs/${j2.id}/quote`, { from: 'new', lines: [{ kind: 'labor', name: 'Cẩu đàn piano', qty: 1, price: 1500000 }] }));
    expect(own.pendingAmount).toBe(1500000);
  });

  it('BR-09 khách duyệt từng hạng mục; chưa duyệt thì không xuất vật tư, không xếp chuyến chở', async () => {
    const j = (await ok(newJob(w, w.disp))).job;
    const q = await ok(quoteStd(w, w.owner, j.id));
    const part = q.lines.find((l: any) => l.kind === 'part');
    expect(await code(w.keeper.req('POST', `/jobs/${j.id}/issue`, { clientKey: key(), lineId: part.id, qty: 1 }))).toBe(422);
    const r = await moveTrip(w, j.id, AT14);
    expect(r.statusCode).toBe(409);
    expect(r.json().code).toBe('NOT_BOOKED');
    // phải ghi nhận cho mọi hạng mục
    expect(await code(w.disp.req('POST', `/jobs/${j.id}/approve`, { from: 'quoted', approve: [part.id] }))).toBe(422);
    const others = q.lines.filter((l: any) => l.id !== part.id).map((l: any) => l.id);
    const a = await ok(w.disp.req('POST', `/jobs/${j.id}/approve`, { from: 'quoted', approve: others, decline: [part.id], channel: 'message' }));
    expect(a.status).toBe('booked');
    expect(a.approvedAmount).toBe(TOTAL - 500000);
    expect(a.events.at(-1)).toMatchObject({ kind: 'approve' });
  });

  it('BR-10 khách thôi chuyển sau khảo sát: chờ bàn giao, thu phí khảo sát', async () => {
    const j = (await ok(newJob(w, w.disp))).job;
    const q = await ok(quoteStd(w, w.owner, j.id));
    const d = await ok(w.disp.req('POST', `/jobs/${j.id}/approve`, { from: 'quoted', decline: q.lines.map((l: any) => l.id) }));
    expect(d).toMatchObject({ status: 'ready', result: 'not_moved', due: 100000 });
    const done = await ok(accept(w.disp, j.id, [{ method: 'cash', amount: 100000 }]));
    expect(done.status).toBe('done');
  });

  it('BR-21 giảm giá cần quyền và lý do, không quá tiền báo giá', async () => {
    const j = (await ok(newJob(w, w.disp))).job;
    expect(await code(quoteStd(w, w.techAn, j.id, 'new', { discount: 100000, discountReason: 'Khách quen' }))).toBe(403);
    expect(await code(quoteStd(w, w.owner, j.id, 'new', { discount: 100000 }))).toBe(422);
    expect(await code(quoteStd(w, w.owner, j.id, 'new', { discount: TOTAL + 1, discountReason: 'x' }))).toBe(422);
    const q = await ok(quoteStd(w, w.owner, j.id, 'new', { discount: 200000, discountReason: 'Khách quen' }));
    expect(q.discount).toBe(200000);
    await ok(approveAll(w, w.disp, j.id));
    expect((await w.owner.ok('GET', `/jobs/${j.id}`)).due).toBe(TOTAL - 200000);
  });

  it('BR-37 phát sinh khi đang chuyển: giá theo bảng, ghi kênh khách đồng ý và lý do, duyệt luôn, không gửi trùng', async () => {
    const j = (await ok(newJob(w, w.disp))).job;
    // chưa chốt thì không ghi phát sinh (đưa vào báo giá)
    expect(await code(w.techAn.req('POST', `/jobs/${j.id}/surcharges`, { clientKey: key(), kind: 'wait', qty: 2, channel: 'on_site', reason: 'Chờ thang' }))).toBe(422);
    await toBooked(w, j.id);
    expect(await code(w.techAn.req('POST', `/jobs/${j.id}/surcharges`, { clientKey: key(), kind: 'wait', qty: 2, channel: 'on_site', reason: '' }))).toBe(422);
    const body = { clientKey: key(), kind: 'wait', qty: 2, channel: 'on_site', reason: 'Chờ bảo vệ tòa nhà mở thang' };
    const a = await ok(w.techAn.req('POST', `/jobs/${j.id}/surcharges`, body));
    const b = await ok(w.techAn.req('POST', `/jobs/${j.id}/surcharges`, body));
    const s = b.lines.filter((l: any) => l.surcharge);
    expect(s.length).toBe(1);
    expect(s[0]).toMatchObject({ name: 'Chờ mỗi giờ', qty: 2, price: 100000, amount: 200000, state: 'approved' });
    expect(a.status).toBe('booked');
    expect(b.approvedAmount).toBe(TOTAL + 200000);
    expect(b.events.at(-1)).toMatchObject({ kind: 'surcharge' });
    // người đi chuyến không tự đổi giá phát sinh; loại khác phải có giá
    expect(await code(w.techAn.req('POST', `/jobs/${j.id}/surcharges`, { clientKey: key(), kind: 'distance', qty: 5, price: 1, channel: 'on_site', reason: 'Đường cấm' }))).toBe(403);
    expect(await code(w.techAn.req('POST', `/jobs/${j.id}/surcharges`, { clientKey: key(), kind: 'other', qty: 1, channel: 'on_site', reason: 'Cẩu đồ' }))).toBe(422);
    const c = await ok(w.owner.req('POST', `/jobs/${j.id}/surcharges`, { clientKey: key(), kind: 'other', name: 'Cẩu tủ qua ban công', qty: 1, price: 500000, channel: 'phone', reason: 'Tủ không lọt cầu thang' }));
    expect(c.approvedAmount).toBe(TOTAL + 700000);
  });
});

describe('vật tư đóng gói', () => {
  it('BR-11 xuất đúng dòng đã duyệt, không vượt số lượng, không âm kho, chốt giá vốn', async () => {
    const j = (await ok(newJob(w, w.disp))).job;
    await toBooked(w, j.id);
    const line = (await w.owner.ok('GET', `/jobs/${j.id}`)).lines.find((l: any) => l.kind === 'part');
    expect(await code(w.keeper.req('POST', `/jobs/${j.id}/issue`, { clientKey: key(), lineId: line.id, qty: 21 }))).toBe(422);
    const k = key();
    await ok(w.keeper.req('POST', `/jobs/${j.id}/issue`, { clientKey: k, lineId: line.id, qty: 20 }));
    const x = await ok(w.keeper.req('POST', `/jobs/${j.id}/issue`, { clientKey: k, lineId: line.id, qty: 20 }));
    expect(x.lines.find((l: any) => l.id === line.id)).toMatchObject({ issuedQty: 20, cost: 240000 });
    expect((await w.keeper.ok('GET', '/parts')).find((p: any) => p.id === w.part.thung).stock).toBe(80);
    // vật tư chưa nhập kho: không đủ tồn
    const j2 = (await ok(newJob(w, w.disp, { customerPhone: '0911222333' }))).job;
    await ok(w.owner.req('POST', `/jobs/${j2.id}/quote`, { from: 'new', lines: [{ kind: 'part', partId: w.part.mang, qty: 2 }] }));
    await ok(approveAll(w, w.disp, j2.id));
    const l2 = (await w.owner.ok('GET', `/jobs/${j2.id}`)).lines[0];
    const r = await w.keeper.req('POST', `/jobs/${j2.id}/issue`, { clientKey: key(), lineId: l2.id, qty: 2 });
    expect(r.statusCode).toBe(409);
    expect(r.json().code).toBe('OUT_OF_STOCK');
  });

  it('BR-12 BR-20 hoàn vật tư thừa về kho; hủy đơn cần quyền, tự hoàn hết', async () => {
    const j = (await ok(newJob(w, w.disp))).job;
    await toBooked(w, j.id);
    await issueAll(w, w.keeper, j.id);
    const line = (await w.owner.ok('GET', `/jobs/${j.id}`)).lines.find((l: any) => l.kind === 'part');
    expect(await code(w.keeper.req('POST', `/jobs/${j.id}/return`, { lineId: line.id, qty: 5, reason: '' }))).toBe(422);
    await ok(w.keeper.req('POST', `/jobs/${j.id}/return`, { lineId: line.id, qty: 5, reason: 'Dùng thiếu 5 thùng' }));
    expect((await w.keeper.ok('GET', '/parts')).find((p: any) => p.id === w.part.thung).stock).toBe(85);
    expect(await code(w.disp.req('POST', `/jobs/${j.id}/cancel`, { reason: 'Khách đổi ngày' }))).toBe(403);
    const c = await ok(w.owner.req('POST', `/jobs/${j.id}/cancel`, { reason: 'Khách đổi công ty khác' }));
    expect(c.status).toBe('cancelled');
    expect((await w.keeper.ok('GET', '/parts')).find((p: any) => p.id === w.part.thung).stock).toBe(100);
  });

  it('BR-13 giá vốn bình quân khi nhập; kiểm kê điều chỉnh có lý do', async () => {
    await w.keeper.ok('POST', '/stock/in', { clientKey: key(), partId: w.part.thung, qty: 100, unitCost: 14000 });
    let p = (await w.keeper.ok('GET', '/parts')).find((x: any) => x.id === w.part.thung);
    expect(p.cost).toBe(13000);
    expect(p.stock).toBe(200);
    expect(await code(w.keeper.req('POST', '/stock/adjust', { partId: w.part.thung, counted: 190, reason: '' }))).toBe(422);
    p = await w.keeper.ok('POST', '/stock/adjust', { partId: w.part.thung, counted: 190, reason: 'Kiểm kê thiếu 10 thùng rách' });
    expect(p.stock).toBe(190);
    // người đi chuyến không thấy giá vốn, không nhập kho
    expect((await w.techAn.ok('GET', '/parts')).find((x: any) => x.id === w.part.thung).cost).toBe(0);
    expect(await code(w.techAn.req('POST', '/stock/in', { clientKey: key(), partId: w.part.thung, qty: 1, unitCost: 1 }))).toBe(403);
  });
});

describe('hỏng, mất, bồi thường', () => {
  it('BR-40 ghi hỏng / mất theo món, không quá số lượng; chưa xử lý thì chưa bàn giao', async () => {
    const j = (await ok(newJob(w, w.disp))).job;
    await toReady(w, j.id);
    const sach = j.items.find((i: any) => i.name === 'Thùng sách');
    expect(await code(w.techAn.req('POST', `/jobs/${j.id}/claims`, { clientKey: key(), itemId: sach.id, kind: 'damage', qty: 11, description: 'Rách' }))).toBe(422);
    const body = { clientKey: key(), itemId: sach.id, kind: 'damage', qty: 1, description: 'Thùng bị ướt, sách hỏng', requested: 300000 };
    await ok(w.techAn.req('POST', `/jobs/${j.id}/claims`, body));
    const x = await ok(w.techAn.req('POST', `/jobs/${j.id}/claims`, body));
    expect(x.claims.length).toBe(1);
    expect(x.claims[0]).toMatchObject({ state: 'open', kind: 'damage', qty: 1, requested: 300000, itemName: 'Thùng sách' });
    expect(x.items.find((i: any) => i.id === sach.id).damaged).toBe(1);
    const r = await accept(w.disp, j.id, [{ method: 'cash', amount: TOTAL }]);
    expect(r.statusCode).toBe(409);
    expect(r.json().code).toBe('CLAIM_OPEN');
  });

  it('BR-40 chấp nhận bồi thường: cần quyền, trừ vào tiền khách phải trả, trừ tiền công người chịu trách nhiệm', async () => {
    const j = (await ok(newJob(w, w.disp, { deposit: { method: 'cash', amount: 500000 } }))).job;
    await ok(w.owner.req('POST', `/jobs/${j.id}/assign`, { techStaffId: w.staff.An }));
    await toReady(w, j.id);
    const tl = j.items.find((i: any) => i.name === 'Tủ lạnh hai cánh');
    const c = (await ok(w.techAn.req('POST', `/jobs/${j.id}/claims`, { clientKey: key(), itemId: tl.id, kind: 'damage', description: 'Móp cửa tủ lạnh', requested: 1000000 }))).claims[0];
    const decide = { from: 'open', decision: 'accepted', amount: 600000, responsibleStaffId: w.staff.Binh, deductAmount: 200000, reason: 'Thỏa thuận với khách' };
    expect(await code(w.disp.req('POST', `/claims/${c.id}/decide`, decide))).toBe(403);
    expect(await code(w.owner.req('POST', `/claims/${c.id}/decide`, { ...decide, responsibleStaffId: undefined }))).toBe(422);
    const x = await ok(w.owner.req('POST', `/claims/${c.id}/decide`, decide));
    expect(x.claims[0]).toMatchObject({ state: 'accepted', amount: 600000, deductAmount: 200000 });
    expect(x.compensation).toBe(600000);
    expect(x.due).toBe(TOTAL - 600000);
    expect(await code(w.owner.req('POST', `/claims/${c.id}/decide`, decide))).toBe(409);
    const d = await ok(accept(w.disp, j.id, [{ method: 'cash', amount: TOTAL - 600000 - 500000 }]));
    expect(d).toMatchObject({ status: 'done', due: TOTAL - 600000, balance: 0 });
    const p = await w.owner.ok('GET', `/payroll?from=${DAY}&to=${DAY}`);
    expect(p.rows.find((r: any) => r.name === 'Bình').penalty).toBe(200000);
  });

  it('BR-40 BR-18 bồi thường sau bàn giao: chứng từ hoàn tiền liên kết, không quá số khách đã trả', async () => {
    const j = (await ok(newJob(w, w.disp))).job;
    await toReady(w, j.id);
    await ok(accept(w.disp, j.id, [{ method: 'cash', amount: TOTAL }]));
    const tl = j.items.find((i: any) => i.name === 'Tủ lạnh hai cánh');
    const c = (await ok(w.owner.req('POST', `/jobs/${j.id}/claims`, { clientKey: key(), itemId: tl.id, kind: 'damage', description: 'Khách báo tủ không lạnh sau khi chuyển' }))).claims[0];
    expect(await code(w.owner.req('POST', `/claims/${c.id}/decide`, { from: 'open', decision: 'accepted', amount: TOTAL + 1, reason: 'x' }))).toBe(422);
    const x = await ok(w.owner.req('POST', `/claims/${c.id}/decide`, { from: 'open', decision: 'accepted', amount: 400000, refundMethod: 'transfer', reason: 'Hỗ trợ sửa tủ' }));
    expect(x).toMatchObject({ status: 'done', due: TOTAL, paid: TOTAL - 400000, balance: 0 });
    expect(x.payments.at(-1)).toMatchObject({ kind: 'refund', amount: 400000, method: 'transfer' });
    const rep = await w.owner.ok('GET', `/reports?from=${DAY}&to=${DAY}`);
    expect(rep.compensation).toBe(400000);
    expect(rep.refunds).toBe(400000);
  });
});

describe('phân công, bàn giao, tiền', () => {
  it('BR-14 đổi người phụ trách: dòng dịch vụ chuyển theo, ghi lịch sử', async () => {
    const j = (await ok(newJob(w, w.disp))).job;
    await ok(w.owner.req('POST', `/jobs/${j.id}/assign`, { techStaffId: w.staff.An }));
    await ok(quoteStd(w, w.owner, j.id));
    const x = await ok(w.disp.req('POST', `/jobs/${j.id}/assign`, { techStaffId: w.staff.Cuong, note: 'An nghỉ phép' }));
    expect(x.techStaffId).toBe(w.staff.Cuong);
    expect(x.lines.filter((l: any) => l.kind === 'labor').every((l: any) => l.staffId === w.staff.Cuong)).toBe(true);
    expect(x.events.at(-1)).toMatchObject({ kind: 'assign', note: 'An nghỉ phép' });
    expect(await code(w.techAn.req('POST', `/jobs/${j.id}/assign`, { techStaffId: w.staff.An }))).toBe(403);
  });

  it('BR-16 bàn giao: có tên người nhận, thu đúng số còn lại, chốt hoa hồng; gửi lại không ghi hai lần', async () => {
    const j = (await ok(newJob(w, w.disp, { deposit: { method: 'cash', amount: 500000 } }))).job;
    await ok(w.owner.req('POST', `/jobs/${j.id}/assign`, { techStaffId: w.staff.An }));
    await toReady(w, j.id);
    expect(await code(accept(w.disp, j.id, [{ method: 'cash', amount: TOTAL }]))).toBe(422);
    expect(await code(accept(w.disp, j.id, [{ method: 'transfer', amount: TOTAL - 500000 }], { signerName: '' }))).toBe(422);
    const body = { clientKey: key(), from: 'ready', payments: [{ method: 'transfer', amount: TOTAL - 500000 }], signerName: 'Chị Lan', signerPhone: '0901234567' };
    const d = await ok(w.techAn.req('POST', `/jobs/${j.id}/accept`, body));
    expect(d).toMatchObject({ status: 'done', due: TOTAL, balance: 0, signerName: 'Chị Lan', result: 'moved' });
    const labor = d.lines.filter((l: any) => l.kind === 'labor');
    expect(labor.map((l: any) => l.commission)).toEqual([80000, 90000]);
    const again = await ok(w.techAn.req('POST', `/jobs/${j.id}/accept`, body));
    expect(again.payments.length).toBe(2);
  });

  it('BR-17 cọc theo tỷ lệ báo giá trước khi xếp chuyến chở; hủy đơn hoàn tiền đã thu và hủy chuyến', async () => {
    await w.owner.ok('PUT', '/shop', { name: 'Chuyển Nhà Thử', timezone: 'Asia/Ho_Chi_Minh', inspectionFee: 100000, depositPercent: 30 });
    const j = (await ok(newJob(w, w.disp, { deposit: { method: 'cash', amount: 300000 } }))).job;
    await toBooked(w, j.id);
    const x = await w.owner.ok('GET', `/jobs/${j.id}`);
    expect(x.depositRequired).toBe(660000);
    const r = await moveTrip(w, j.id, AT14);
    expect(r.statusCode).toBe(409);
    expect(r.json().code).toBe('DEPOSIT_REQUIRED');
    const k = key();
    await ok(w.disp.req('POST', `/jobs/${j.id}/payments`, { clientKey: k, method: 'transfer', amount: 360000 }));
    const p = await ok(w.disp.req('POST', `/jobs/${j.id}/payments`, { clientKey: k, method: 'transfer', amount: 360000 }));
    expect(p.paid).toBe(660000);
    const v = (await ok(moveTrip(w, j.id, AT14))).visit;
    const c = await ok(w.owner.req('POST', `/jobs/${j.id}/cancel`, { reason: 'Khách hoãn chuyển', refundMethod: 'cash' }));
    expect(c.paid).toBe(0);
    expect(c.payments.at(-1)).toMatchObject({ kind: 'refund', amount: 660000 });
    expect((await w.owner.ok('GET', `/jobs/${j.id}/visits`)).find((y: any) => y.id === v.id).status).toBe('cancelled');
    const book = await w.owner.ok('GET', `/cash?day=${DAY}`);
    expect(book.ticketCash).toBe(300000 - 660000);
    expect(book.ticketTransfer).toBe(360000);
  });

  it('BR-20 còn chuyến đang chạy hoặc đồ đã bốc lên xe chưa giao thì không hủy đơn', async () => {
    const j = (await ok(newJob(w, w.disp))).job;
    await toBooked(w, j.id);
    const v = (await ok(moveTrip(w, j.id, AT14))).visit;
    // bốc trước lên xe từ tối hôm trước (chuyến chưa check-in)
    await countAll(w, w.techAn, v, 'load');
    let r = await w.owner.req('POST', `/jobs/${j.id}/cancel`, { reason: 'Khách hoãn' });
    expect(r.json().code).toBe('ITEMS_ON_TRUCK');
    await ok(w.techAn.req('POST', `/visits/${v.id}/checkin`, {}));
    r = await w.owner.req('POST', `/jobs/${j.id}/cancel`, { reason: 'Khách hoãn' });
    expect(r.json().code).toBe('VISIT_OPEN');
  });

  it('BR-16 khách trả trước dư thì hoàn tiền thừa khi bàn giao', async () => {
    const j = (await ok(newJob(w, w.disp, { deposit: { method: 'cash', amount: 300000 } }))).job;
    const q = await ok(quoteStd(w, w.owner, j.id));
    await ok(w.disp.req('POST', `/jobs/${j.id}/approve`, { from: 'quoted', decline: q.lines.map((l: any) => l.id) }));
    const d = await ok(accept(w.disp, j.id, []));
    expect(d.due).toBe(100000);
    expect(d.paid).toBe(100000);
    expect(d.payments.at(-1)).toMatchObject({ kind: 'refund', amount: 200000 });
  });

  it('BR-16 tiền thừa trả lúc bàn giao không trừ vào lãi, hoàn sau bàn giao thì có', async () => {
    // Đồng hồ test nhích 1 ms mỗi lần đọc: tiền thừa ghi muộn hơn giờ bàn giao như trên máy thật
    const gross = async () => (await w.owner.ok('GET', `/reports?from=${DAY}&to=${DAY}`)).grossProfit as number;
    const j = (await ok(newJob(w, w.disp, { deposit: { method: 'cash', amount: 300000 } }))).job;
    const q = await ok(quoteStd(w, w.owner, j.id));
    await ok(w.disp.req('POST', `/jobs/${j.id}/approve`, { from: 'quoted', decline: q.lines.map((l: any) => l.id) }));
    const d = await ok(accept(w.disp, j.id, []));
    expect(d.due).toBe(100000);
    expect(d.balance).toBe(0);
    expect(await gross()).toBe(100000);
    const r = await ok(w.owner.req('POST', `/jobs/${j.id}/refund`, { clientKey: key(), method: 'cash', amount: 30000, reason: 'Giảm cho khách' }));
    expect(r.balance).toBe(0);
    expect(await gross()).toBe(70000);
  });

  it('BR-18 đơn đã bàn giao không sửa; điều chỉnh bằng chứng từ hoàn tiền', async () => {
    const j = (await ok(newJob(w, w.disp))).job;
    await toReady(w, j.id);
    await ok(accept(w.disp, j.id, [{ method: 'cash', amount: TOTAL }]));
    expect(await code(w.disp.req('PUT', `/jobs/${j.id}`, { customerName: 'A', address: 'B', toAddress: 'C', reason: 'z' }))).toBe(409);
    expect(await code(w.owner.req('POST', `/jobs/${j.id}/cancel`, { reason: 'x' }))).toBe(409);
    expect(await code(w.owner.req('POST', `/jobs/${j.id}/surcharges`, { clientKey: key(), kind: 'wait', qty: 1, channel: 'phone', reason: 'x' }))).toBe(422);
    expect(await code(w.disp.req('POST', `/jobs/${j.id}/refund`, { clientKey: key(), method: 'cash', amount: 100000, reason: 'Giảm cho khách' }))).toBe(403);
    expect(await code(w.owner.req('POST', `/jobs/${j.id}/refund`, { clientKey: key(), method: 'cash', amount: 9000000, reason: 'x' }))).toBe(422);
    const r = await ok(w.owner.req('POST', `/jobs/${j.id}/refund`, { clientKey: key(), method: 'cash', amount: 100000, reason: 'Giảm cho khách' }));
    expect(r.paid).toBe(TOTAL - 100000);
    expect(r.due).toBe(TOTAL);
    expect((await w.owner.ok('GET', `/reports?from=${DAY}&to=${DAY}`)).refunds).toBe(100000);
  });

  it('BR-22 TC-01 hoa hồng riêng của người phụ trách ghi đè mức chung, chốt lúc bàn giao', async () => {
    await w.owner.ok('PUT', `/staff/${w.staff.An}/rates`, { rates: [{ serviceId: w.svc.xe, kind: 'percent', value: 20 }] });
    const j = (await ok(newJob(w, w.disp))).job;
    await ok(w.owner.req('POST', `/jobs/${j.id}/assign`, { techStaffId: w.staff.An }));
    await toReady(w, j.id);
    await ok(accept(w.disp, j.id, [{ method: 'cash', amount: TOTAL }]));
    await w.owner.ok('PUT', `/staff/${w.staff.An}/rates`, { rates: [] });
    const p = await w.owner.ok('GET', `/payroll?from=${DAY}&to=${DAY}`);
    expect(p.rows.find((r: any) => r.name === 'An')).toMatchObject({ jobs: 1, revenue: 1700000, commission: 160000 + 90000 });
    // người đi chuyến xem được tiền công của mình, không xem người khác
    const mine = await w.techAn.ok('GET', `/payroll?from=${DAY}&to=${DAY}`);
    expect(mine.rows.map((r: any) => r.name)).toEqual(['An']);
  });

  it('TC-06 kỳ tiền công đã chốt: không bàn giao, không hoàn tiền vào ngày trong kỳ', async () => {
    const j = (await ok(newJob(w, w.disp))).job;
    await toReady(w, j.id);
    await w.owner.ok('POST', '/payroll/periods', { from: '2026-12-01', to: '2026-12-31' });
    expect(await code(accept(w.disp, j.id, [{ method: 'cash', amount: TOTAL }]))).toBe(409);
    const periods = await w.owner.ok('GET', '/payroll/periods');
    await w.owner.ok('POST', `/payroll/periods/${periods[0].id}/reopen`, { reason: 'Bàn giao cuối tháng' });
    await ok(accept(w.disp, j.id, [{ method: 'cash', amount: TOTAL }]));
  });

  it('TC-04 TC-05 thưởng, phạt, tạm ứng vào bảng tiền công', async () => {
    await w.owner.ok('POST', '/payroll/items', { staffId: w.staff.An, day: DAY, kind: 'bonus', amount: 50000 });
    await w.owner.ok('POST', '/payroll/items', { staffId: w.staff.An, day: DAY, kind: 'advance', amount: 20000 });
    const p = await w.owner.ok('GET', `/payroll?from=${DAY}&to=${DAY}`);
    expect(p.rows.find((r: any) => r.name === 'An').net).toBe(30000);
    expect((await w.owner.req('GET', `/payroll/export?from=${DAY}&to=${DAY}`)).statusCode).toBe(200);
  });
});

describe('báo cáo', () => {
  it('BR-25 doanh thu, phát sinh, giá vốn vật tư, chi phí chuyến, lãi gộp, lãi từng đơn, tồn thấp', async () => {
    const j = (await ok(newJob(w, w.disp))).job;
    await ok(w.owner.req('POST', `/jobs/${j.id}/assign`, { techStaffId: w.staff.An }));
    const v = await toReady(w, j.id);
    await ok(w.owner.req('POST', `/jobs/${j.id}/surcharges`, { clientKey: key(), kind: 'floor', qty: 4, channel: 'on_site', reason: 'Thang máy hỏng', visitId: v.id }));
    await ok(w.techAn.req('POST', `/visits/${v.id}/costs`, { clientKey: key(), kind: 'fuel', amount: 150000, liters: 6, paidBy: 'driver' }));
    await ok(w.owner.req('POST', `/visits/${v.id}/costs`, { clientKey: key(), kind: 'toll', amount: 50000, paidBy: 'company', method: 'cash' }));
    await ok(accept(w.disp, j.id, [{ method: 'cash', amount: TOTAL + 200000 }]));
    const k = (await ok(newJob(w, w.disp, { customerPhone: '0911222333', areaId: w.area.CauGiay }))).job;
    const q = await ok(quoteStd(w, w.owner, k.id));
    await ok(w.disp.req('POST', `/jobs/${k.id}/approve`, { from: 'quoted', decline: q.lines.map((l: any) => l.id) }));
    await ok(accept(w.disp, k.id, [{ method: 'card', amount: 100000 }]));
    await ok(newJob(w, w.disp, { customerPhone: '0911222444' }));
    const r = await w.owner.ok('GET', `/reports?from=${DAY}&to=${DAY}`);
    expect(r).toMatchObject({
      received: 3,
      done: 2,
      notMoved: 1,
      revenue: TOTAL + 200000 + 100000,
      laborRevenue: 1700000,
      partsRevenue: 500000,
      surchargeRevenue: 200000,
      inspectionFees: 100000,
      partsCost: 240000,
      tripCosts: 200000,
      grossProfit: TOTAL + 300000 - 240000 - 200000,
    });
    expect(r.byMethod).toMatchObject({ cash: TOTAL + 200000, card: 100000 });
    expect(r.byTech[0]).toMatchObject({ name: 'An', jobs: 1 });
    expect(r.byVehicle.find((x: any) => x.vehicleId === w.vehicle.nho)).toMatchObject({ trips: 1, km: 12, fuelCost: 150000, fuelLiters: 6, otherCosts: 50000 });
    const jp = r.jobProfit.find((x: any) => x.id === j.id);
    expect(jp).toMatchObject({ revenue: TOTAL + 200000, partsCost: 240000, tripCosts: 200000, route: '12 ngõ 5 Láng Hạ → 88 Trần Duy Hưng' });
    expect(jp.profit).toBe(TOTAL + 200000 - 240000 - 200000 - jp.labor);
    expect(r.lowStock.map((x: any) => x.name)).toContain('Màng bọc PE cuộn');
    expect(r.wip.new).toBe(1);
    expect(r.expenseHeld).toBe(150000);
    expect((await w.owner.req('GET', `/reports/export?from=${DAY}&to=${DAY}`)).statusCode).toBe(200);
  });

  it('file Excel đơn ghi ngày nhận, giờ chuyến theo múi giờ của cơ sở (không theo UTC)', async () => {
    w.clock.now = Date.UTC(2026, 11, 14, 20, 0, 0); // 03:00 sáng 15/12 giờ Việt Nam
    const j = (await ok(newJob(w, w.disp))).job;
    await ok(visit(w.disp, j.id, Date.UTC(2026, 11, 15, 9, 30, 0), 60, [w.staff.An])); // 16:30 giờ Việt Nam
    const r = await w.owner.req('GET', '/jobs/export?filter=all');
    expect(r.statusCode).toBe(200);
    const ExcelJS = createRequire(new URL('../apps/server/package.json', import.meta.url))('exceljs');
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(r.rawPayload);
    const rows: string[] = [];
    wb.worksheets[0].eachRow((row: any) => rows.push(row.values.join('|')));
    expect(rows.join('\n')).toContain('2026-12-15');
    expect(rows.join('\n')).toContain('2026-12-15 16:30');
    expect(rows.join('\n')).not.toContain('2026-12-14');
  });
});
