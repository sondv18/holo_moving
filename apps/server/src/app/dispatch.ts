// SPDX-License-Identifier: GPL-3.0-or-later
// ĐIỀU PHỐI CHUYẾN (docs/02-dac-ta.md mục 2.3): chuyến có xe, tài xế và đội; chống trùng lịch cho người VÀ xe
// (tính cả thời gian quay xe); gợi ý người và xe; check-in / check-out, giờ công; kiểm đếm đồ lên xe / giao tới nơi;
// chi phí chuyến (nhiên liệu, phí đường); đối soát tài xế (tiền thu hộ − chi phí đã ứng).
// Khuôn điều phối chuyến cho HOLO Delivery: mọi thứ về chuyến nằm ở file này và shared/dispatch.ts.
import type { z } from 'zod';
import {
  BUSY_VISIT,
  MAX_VISIT_MS,
  TRIP_COST_LABELS,
  VISIT_KIND_LABELS,
  depositRequired,
  laborMinutes,
  laborPay,
  needsVehicle,
  rankSuggestions,
  rankVehicles,
  roleCan,
  type CheckInInput,
  type CheckOutInput,
  type CodDto,
  type CountInput,
  type LaborEditInput,
  type RemitInput,
  type ScheduleDto,
  type ScheduleQuery,
  type SuggestQuery,
  type TechSuggestionDto,
  type TripCostDto,
  type TripCostInput,
  type VehicleSuggestionDto,
  type VisitCancelInput,
  type VisitDto,
  type VisitInput,
  type VisitKind,
  type VisitResultDto,
  type VisitUpdateInput,
} from '@moving/shared';
import type { Actor, AppContext } from '../core/context.ts';
import type { Row } from '../db/database.ts';
import { badRequest, conflict, forbidden, notFound } from '../core/errors.ts';
import { uuidv7 } from '../core/ids.ts';
import { requirePerm } from './perm.ts';
import { getShop, shopDateTime, shopDay } from './shop.ts';
import { assertOpen } from './payroll.ts';
import { assertNotFinal, event, itemsOf, load, money, setStatus, techStaff, undelivered, unscheduledJobs } from './jobs.ts';
import { insertClaim } from './moving.ts';

const DAY_MS = 86_400_000;
const busy = BUSY_VISIT.map((s) => `'${s}'`).join(',');

// ---------- đọc
const VISIT_SQL = `SELECT v.*, j.code AS job_code, j.status AS job_status, j.address, j.to_address, j.priority,
  c.name AS c_name, c.phone AS c_phone, a.name AS area_name, k.name AS skill_name,
  h.name AS vehicle_name, h.plate AS vehicle_plate, h.capacity_l
  FROM visits v JOIN jobs j ON j.id = v.job_id JOIN customers c ON c.id = j.customer_id
  LEFT JOIN areas a ON a.id = j.area_id LEFT JOIN skills k ON k.id = j.skill_id LEFT JOIN vehicles h ON h.id = v.vehicle_id`;

const inQ = (ids: string[]) => ids.map(() => '?').join(',');

function costDto(r: Row, names: Map<string, string>, users: Map<string, string>): TripCostDto {
  return {
    id: r.id,
    visitId: r.visit_id,
    jobId: r.job_id,
    jobCode: r.job_code ?? '',
    kind: r.kind,
    amount: r.amount,
    liters: r.liters,
    paidBy: r.paid_by,
    staffId: r.staff_id ?? null,
    staffName: r.staff_id ? (names.get(r.staff_id) ?? '') : '',
    note: r.note,
    settled: !!r.remit_id,
    by: r.created_by ? (users.get(r.created_by) ?? null) : null,
    at: r.created_at,
  };
}
const staffNames = (ctx: AppContext) => new Map(ctx.db.all<Row>('SELECT id, name FROM staff').map((s) => [s.id as string, s.name as string]));
const userNames = (ctx: AppContext) => new Map(ctx.db.all<Row>('SELECT id, full_name FROM users').map((u) => [u.id as string, u.full_name as string]));

function toDtos(ctx: AppContext, rows: Row[]): VisitDto[] {
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id as string);
  const team = ctx.db.all<Row>(`SELECT vs.*, s.name FROM visit_staff vs JOIN staff s ON s.id = vs.staff_id WHERE vs.visit_id IN (${inQ(ids)}) ORDER BY vs.lead DESC, s.name`, ...ids);
  const items = ctx.db.all<Row>(
    `SELECT t.*, i.name, i.room, i.fragile, i.volume_l FROM trip_items t JOIN job_items i ON i.id = t.item_id WHERE t.visit_id IN (${inQ(ids)}) ORDER BY i.sort, i.created_at`,
    ...ids,
  );
  const costs = ctx.db.all<Row>(`SELECT c.*, j.code AS job_code FROM trip_costs c JOIN jobs j ON j.id = c.job_id WHERE c.visit_id IN (${inQ(ids)}) ORDER BY c.created_at`, ...ids);
  const names = staffNames(ctx);
  const users = userNames(ctx);
  const now = ctx.now();
  return rows.map((r) => {
    const its = items.filter((t) => t.visit_id === r.id);
    return {
      id: r.id,
      jobId: r.job_id,
      jobCode: r.job_code,
      jobStatus: r.job_status,
      kind: r.kind,
      status: r.status,
      startAt: r.start_at,
      endAt: r.end_at,
      checkinAt: r.checkin_at ?? null,
      checkoutAt: r.checkout_at ?? null,
      note: r.note,
      resultNote: r.result_note,
      cancelReason: r.cancel_reason ?? null,
      customerName: r.c_name,
      customerPhone: r.c_phone,
      address: r.address,
      toAddress: r.to_address,
      areaName: r.area_name ?? '',
      skillName: r.skill_name ?? '',
      priority: r.priority,
      late: r.status === 'planned' && r.start_at < now,
      vehicleId: r.vehicle_id ?? null,
      vehicleName: r.vehicle_name ?? '',
      vehiclePlate: r.vehicle_plate ?? '',
      capacityL: r.capacity_l ?? 0,
      driverStaffId: r.driver_staff_id ?? null,
      receiverName: r.receiver_name,
      km: r.km,
      loadedL: its.reduce((a, t) => a + t.loaded * t.volume_l, 0),
      items: its.map((t) => ({ itemId: t.item_id, name: t.name, room: t.room, fragile: !!t.fragile, volumeL: t.volume_l, loaded: t.loaded, delivered: t.delivered })),
      costs: costs.filter((c) => c.visit_id === r.id).map((c) => costDto(c, names, users)),
      staff: team
        .filter((t) => t.visit_id === r.id)
        .map((t) => ({ staffId: t.staff_id, name: t.name, lead: !!t.lead, driver: t.staff_id === r.driver_staff_id, minutes: t.minutes, rate: t.rate, pay: t.pay })),
    };
  });
}

export function visitDto(ctx: AppContext, id: string): VisitDto {
  const r = ctx.db.get<Row>(`${VISIT_SQL} WHERE v.id = ?`, id);
  if (!r) throw notFound('Chuyến');
  return toDtos(ctx, [r])[0]!;
}

export function visitsOfJob(ctx: AppContext, actor: Actor, jobId: string): VisitDto[] {
  requirePerm(actor, 'job.view');
  return toDtos(ctx, ctx.db.all<Row>(`${VISIT_SQL} WHERE v.job_id = ? ORDER BY v.start_at`, jobId));
}

// ---------- chống trùng lịch người và xe (BR-31)
function bufferMs(ctx: AppContext): number {
  return getShop(ctx).travelBufferMin * 60_000;
}

/** Chuyến khác của người còn chiếm lịch và chạm khoảng [start, end) khi cộng thời gian di chuyển. */
function conflictOf(ctx: AppContext, staffId: string, start: number, end: number, excludeVisitId: string | null): Row | undefined {
  const buf = bufferMs(ctx);
  return ctx.db.get<Row>(
    `SELECT v.id, v.start_at, v.end_at, j.code FROM visits v JOIN visit_staff vs ON vs.visit_id = v.id JOIN jobs j ON j.id = v.job_id
     WHERE vs.staff_id = ? AND v.status IN (${busy}) AND v.id <> ? AND v.start_at < ? AND v.end_at > ? ORDER BY v.start_at LIMIT 1`,
    staffId,
    excludeVisitId ?? '',
    end + buf,
    start - buf,
  );
}
/** Chuyến khác của xe còn chiếm lịch và chạm khoảng [start, end) khi cộng thời gian quay xe. */
function vehicleConflictOf(ctx: AppContext, vehicleId: string, start: number, end: number, excludeVisitId: string | null): Row | undefined {
  const buf = bufferMs(ctx);
  return ctx.db.get<Row>(
    `SELECT v.id, v.start_at, v.end_at, j.code FROM visits v JOIN jobs j ON j.id = v.job_id
     WHERE v.vehicle_id = ? AND v.status IN (${busy}) AND v.id <> ? AND v.start_at < ? AND v.end_at > ? ORDER BY v.start_at LIMIT 1`,
    vehicleId,
    excludeVisitId ?? '',
    end + buf,
    start - buf,
  );
}

function checkWindow(start: number, end: number): void {
  if (end <= start) throw badRequest('Giờ kết thúc phải sau giờ bắt đầu');
  if (end - start > MAX_VISIT_MS) throw badRequest('Một chuyến dài tối đa 12 giờ');
}

type Team = { staffIds: string[]; leadStaffId: string | null; vehicleId: string | null; driverStaffId: string | null };
/** Thể tích đồ còn chưa bốc của đơn, lít (để gợi ý xe và cảnh báo thùng xe). */
function remainingL(ctx: AppContext, jobId: string): number {
  return itemsOf(ctx, jobId).reduce((a, x) => a + Math.max(0, x.qty - x.loaded) * x.volumeL, 0);
}

/**
 * Kiểm tra chuyến (BR-30, BR-31, BR-17): người đi chuyến đang làm, không trùng lịch; chuyến chở phải có xe đang dùng,
 * không trùng lịch xe, tài xế lái được xe và nằm trong đội; đơn đã chốt và đủ cọc tối thiểu.
 * Trả cảnh báo không chặn: thiếu kỹ năng, khác khu vực, xe nhỏ hơn khối lượng còn lại.
 */
function checkTeam(ctx: AppContext, job: Row, kind: VisitKind, t: Team, start: number, end: number, excludeVisitId: string | null): { ids: string[]; lead: string; warnings: string[] } {
  const ids = [...new Set(t.driverStaffId && !t.staffIds.includes(t.driverStaffId) ? [t.driverStaffId, ...t.staffIds] : t.staffIds)];
  if (t.leadStaffId && !ids.includes(t.leadStaffId)) throw badRequest('Trưởng đội phải nằm trong đội đi');
  const warnings: string[] = [];
  if (needsVehicle(kind)) {
    if (!['booked', 'moving', 'ready', 'quoted'].includes(job.status) || (job.status === 'quoted' && !ctx.db.get("SELECT 1 FROM job_lines WHERE job_id = ? AND state = 'approved'", job.id)))
      throw conflict('NOT_BOOKED', 'Khách chưa duyệt báo giá, chưa xếp chuyến chở được');
    if (!t.vehicleId) throw badRequest('Chọn xe cho chuyến chở');
    if (!t.driverStaffId) throw badRequest('Chọn tài xế cho chuyến chở');
    const req = depositRequired(money(ctx, job.id).approved, job.discount, getShop(ctx).depositPercent);
    const paid = money(ctx, job.id).paid;
    if (paid < req) throw conflict('DEPOSIT_REQUIRED', `Chưa đủ cọc: cần ${req.toLocaleString('vi-VN')} đ, đã thu ${paid.toLocaleString('vi-VN')} đ`);
  }
  if (t.vehicleId) {
    const v = ctx.db.get<Row>('SELECT * FROM vehicles WHERE id = ?', t.vehicleId);
    if (!v) throw notFound('Xe');
    if (!v.active) throw badRequest(`Xe ${v.name} đã ngưng dùng`);
    const c = vehicleConflictOf(ctx, t.vehicleId, start, end, excludeVisitId);
    if (c) throw conflict('VEHICLE_CONFLICT', `Xe ${v.name} đã có chuyến đơn ${c.code} lúc ${shopDateTime(ctx, c.start_at as number)}`);
    const left = remainingL(ctx, job.id);
    if (left > v.capacity_l) warnings.push(`Đồ còn lại khoảng ${Math.round(left / 100) / 10} m³, xe ${v.name} chở ${Math.round(v.capacity_l / 100) / 10} m³: cần thêm chuyến`);
  }
  if (t.driverStaffId) {
    const d = techStaff(ctx, t.driverStaffId);
    if (!d.is_driver) throw badRequest(`${d.name} không lái xe tải`);
  }
  for (const sid of ids) {
    const s = techStaff(ctx, sid);
    const c = conflictOf(ctx, sid, start, end, excludeVisitId);
    if (c) throw conflict('SCHEDULE_CONFLICT', `${s.name} đã có chuyến đơn ${c.code} lúc ${shopDateTime(ctx, c.start_at as number)}`);
    if (job.skill_id && !ctx.db.get('SELECT 1 FROM staff_skills WHERE staff_id = ? AND skill_id = ?', sid, job.skill_id)) warnings.push(`${s.name} chưa có kỹ năng của đơn này`);
    if (job.area_id && !ctx.db.get('SELECT 1 FROM staff_areas WHERE staff_id = ? AND area_id = ?', sid, job.area_id)) warnings.push(`${s.name} không phụ trách khu vực này`);
  }
  return { ids, lead: t.leadStaffId ?? ids[0]!, warnings };
}

function writeTeam(ctx: AppContext, visitId: string, staffIds: string[], lead: string): void {
  ctx.db.run('DELETE FROM visit_staff WHERE visit_id = ?', visitId);
  for (const sid of new Set(staffIds)) ctx.db.run('INSERT INTO visit_staff(visit_id, staff_id, lead) VALUES (?,?,?)', visitId, sid, sid === lead ? 1 : 0);
}

function loadVisit(ctx: AppContext, id: string): Row {
  const v = ctx.db.get<Row>('SELECT * FROM visits WHERE id = ?', id);
  if (!v) throw notFound('Chuyến');
  return v;
}

// ---------- xếp chuyến, đổi chuyến, hủy chuyến (BR-30 đến BR-32)
export function scheduleVisit(ctx: AppContext, actor: Actor, jobId: string, i: z.infer<typeof VisitInput>): VisitResultDto {
  requirePerm(actor, 'dispatch.manage');
  // BR-03: gửi lại cùng clientKey không tạo chuyến thứ hai
  const dup = ctx.db.get<Row>('SELECT id FROM visits WHERE client_key = ?', i.clientKey);
  if (dup) return { visit: visitDto(ctx, dup.id), warnings: [] };
  checkWindow(i.startAt, i.endAt);
  const id = uuidv7();
  let warnings: string[] = [];
  ctx.db.tx(() => {
    const job = load(ctx, jobId);
    assertNotFinal(job);
    const team = checkTeam(ctx, job, i.kind, i, i.startAt, i.endAt, null);
    warnings = team.warnings;
    const now = ctx.now();
    ctx.db.run(
      `INSERT INTO visits(id, job_id, kind, vehicle_id, driver_staff_id, status, start_at, end_at, note, client_key, created_by, created_at, updated_by, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      id,
      jobId,
      i.kind,
      i.vehicleId,
      i.driverStaffId,
      'planned',
      i.startAt,
      i.endAt,
      i.note,
      i.clientKey,
      actor.userId,
      now,
      actor.userId,
      now,
    );
    writeTeam(ctx, id, team.ids, team.lead);
    if (!job.tech_staff_id) ctx.db.run('UPDATE jobs SET tech_staff_id = ? WHERE id = ?', team.lead, jobId);
    const names = ctx.db.all<Row>('SELECT s.name FROM visit_staff vs JOIN staff s ON s.id = vs.staff_id WHERE vs.visit_id = ? ORDER BY vs.lead DESC', id).map((r) => r.name);
    const veh = i.vehicleId ? (ctx.db.get<Row>('SELECT name FROM vehicles WHERE id = ?', i.vehicleId)?.name as string) : '';
    const note = `${VISIT_KIND_LABELS[i.kind]} ${shopDateTime(ctx, i.startAt)}${veh ? `, xe ${veh}` : ''}: ${names.join(', ')}`;
    if (job.status === 'new') setStatus(ctx, actor, job, 'scheduled', 'visit', note, { visitId: id });
    else event(ctx, actor, jobId, 'visit', null, null, note, { visitId: id });
  });
  ctx.notify('jobs', 'schedule');
  return { visit: visitDto(ctx, id), warnings };
}

export function updateVisit(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof VisitUpdateInput>): VisitResultDto {
  requirePerm(actor, 'dispatch.manage');
  checkWindow(i.startAt, i.endAt);
  let warnings: string[] = [];
  ctx.db.tx(() => {
    const v = loadVisit(ctx, id);
    if (v.status !== 'planned') throw conflict('VISIT_STARTED', 'Chỉ đổi được chuyến chưa bắt đầu');
    const job = load(ctx, v.job_id);
    assertNotFinal(job);
    const team = checkTeam(ctx, job, v.kind, i, i.startAt, i.endAt, id);
    warnings = team.warnings;
    const before = {
      startAt: v.start_at,
      endAt: v.end_at,
      vehicleId: v.vehicle_id,
      driverStaffId: v.driver_staff_id,
      staffIds: ctx.db.all<Row>('SELECT staff_id FROM visit_staff WHERE visit_id = ?', id).map((r) => r.staff_id),
    };
    ctx.db.run(
      'UPDATE visits SET start_at = ?, end_at = ?, vehicle_id = ?, driver_staff_id = ?, note = ?, updated_by = ?, updated_at = ? WHERE id = ?',
      i.startAt,
      i.endAt,
      i.vehicleId,
      i.driverStaffId,
      i.note,
      actor.userId,
      ctx.now(),
      id,
    );
    writeTeam(ctx, id, team.ids, team.lead);
    event(ctx, actor, v.job_id, 'visit', null, null, `Đổi chuyến sang ${shopDateTime(ctx, i.startAt)}: ${i.reason}`, { visitId: id, before });
    ctx.audit(actor, 'visit.update', 'visit', id, { reason: i.reason, before, after: { startAt: i.startAt, endAt: i.endAt, vehicleId: i.vehicleId, staffIds: team.ids } });
  });
  ctx.notify('jobs', 'schedule');
  return { visit: visitDto(ctx, id), warnings };
}

export function cancelVisit(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof VisitCancelInput>): VisitDto {
  requirePerm(actor, 'dispatch.manage');
  ctx.db.tx(() => {
    const v = loadVisit(ctx, id);
    if (v.status !== 'planned') throw conflict('VISIT_STARTED', 'Chỉ hủy được chuyến chưa bắt đầu');
    // Số đã bốc ghi trước giờ chạy (kiểm đếm sớm) bỏ theo chuyến
    ctx.db.run('DELETE FROM trip_items WHERE visit_id = ?', id);
    ctx.db.run("UPDATE visits SET status = 'cancelled', cancel_reason = ?, updated_by = ?, updated_at = ? WHERE id = ?", i.reason, actor.userId, ctx.now(), id);
    const job = load(ctx, v.job_id);
    const left = ctx.db.get(`SELECT 1 FROM visits WHERE job_id = ? AND status IN (${busy})`, v.job_id);
    const note = `Hủy chuyến ${shopDateTime(ctx, v.start_at as number)}: ${i.reason}`;
    // Không còn chuyến nào thì đơn đã hẹn khảo sát quay về Mới nhận để điều phối lại
    if (job.status === 'scheduled' && !left) setStatus(ctx, actor, job, 'new', 'visit', note, { visitId: id });
    else event(ctx, actor, v.job_id, 'visit', null, null, note, { visitId: id });
    ctx.audit(actor, 'visit.cancel', 'visit', id, { reason: i.reason });
  });
  ctx.notify('jobs', 'schedule');
  return visitDto(ctx, id);
}

// ---------- check-in / check-out, giờ công (BR-34)
/** Người đi chuyến chỉ thao tác chuyến mình có tên; quản lý, điều phối làm thay được. */
function assertOnTeam(ctx: AppContext, actor: Actor, visitId: string): void {
  if (roleCan(actor.role, 'dispatch.manage')) return;
  const me = ctx.db.get<Row>('SELECT id FROM staff WHERE user_id = ?', actor.userId);
  if (!me || !ctx.db.get('SELECT 1 FROM visit_staff WHERE visit_id = ? AND staff_id = ?', visitId, me.id)) throw forbidden('Bạn không có tên trong đội đi chuyến này');
}

export function checkIn(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof CheckInInput>): VisitDto {
  requirePerm(actor, 'visit.work');
  ctx.db.tx(() => {
    const v = loadVisit(ctx, id);
    if (v.status === 'in_progress') return;
    if (v.status !== 'planned') throw conflict('VISIT_CLOSED', 'Chuyến này đã xong hoặc đã hủy');
    assertOnTeam(ctx, actor, id);
    const job = load(ctx, v.job_id);
    assertNotFinal(job);
    const other = ctx.db.get<Row>(
      `SELECT j.code, s.name FROM visits o JOIN visit_staff a ON a.visit_id = o.id JOIN visit_staff b ON b.staff_id = a.staff_id AND b.visit_id = ?
       JOIN staff s ON s.id = a.staff_id JOIN jobs j ON j.id = o.job_id WHERE o.status = 'in_progress' AND o.id <> ? LIMIT 1`,
      id,
      id,
    );
    if (other) throw conflict('STILL_ON_SITE', `${other.name} chưa check-out chuyến đơn ${other.code}`);
    if (v.vehicle_id) {
      const busyCar = ctx.db.get<Row>("SELECT j.code FROM visits o JOIN jobs j ON j.id = o.job_id WHERE o.vehicle_id = ? AND o.status = 'in_progress' AND o.id <> ?", v.vehicle_id, id);
      if (busyCar) throw conflict('VEHICLE_BUSY', `Xe đang chạy chuyến đơn ${busyCar.code}, check-out chuyến đó trước`);
    }
    const now = ctx.now();
    ctx.db.run("UPDATE visits SET status = 'in_progress', checkin_at = ?, updated_by = ?, updated_at = ? WHERE id = ?", now, actor.userId, now, id);
    ctx.db.run('UPDATE jobs SET first_checkin_at = COALESCE(first_checkin_at, ?) WHERE id = ?', now, v.job_id);
    const note = i.note || `Bắt đầu ${VISIT_KIND_LABELS[v.kind as VisitKind].toLowerCase()}`;
    if (job.status === 'scheduled' && v.kind === 'survey') setStatus(ctx, actor, job, 'surveying', 'checkin', note, { visitId: id });
    else if (job.status === 'booked' && v.kind === 'move') setStatus(ctx, actor, job, 'moving', 'checkin', note, { visitId: id });
    else event(ctx, actor, v.job_id, 'checkin', null, null, note, { visitId: id });
  });
  ctx.notify('jobs', 'schedule');
  return visitDto(ctx, id);
}

export function checkOut(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof CheckOutInput>): VisitDto {
  requirePerm(actor, 'visit.work');
  ctx.db.tx(() => {
    const v = loadVisit(ctx, id);
    if (v.status === 'done') return;
    if (v.status !== 'in_progress') throw conflict('VISIT_NOT_STARTED', 'Chuyến này chưa check-in');
    assertOnTeam(ctx, actor, id);
    const now = ctx.now();
    const day = shopDay(ctx, now);
    assertOpen(ctx, day);
    if (v.kind === 'move') {
      const counted = ctx.db.all<Row>('SELECT t.*, i.name FROM trip_items t JOIN job_items i ON i.id = t.item_id WHERE t.visit_id = ?', id);
      if (counted.some((t) => t.loaded > 0) && !i.receiverName) throw badRequest('Nhập tên người nhận đồ ở nơi đến');
      // BR-39: giao thiếu so với số đã bốc phải có lý do, và mỗi món thiếu thành một yêu cầu bồi thường (mất) chờ xử lý
      const short = counted.filter((t) => t.delivered < t.loaded);
      if (short.length && !i.shortageReason)
        throw conflict('COUNT_MISMATCH', `Giao thiếu so với số đã bốc: ${short.map((t) => `${t.name} ${t.delivered}/${t.loaded}`).join(', ')}. Đếm lại hoặc nhập lý do`);
      for (const t of short)
        insertClaim(ctx, actor, v.job_id, {
          clientKey: `${id}:${t.item_id}:short`,
          itemId: t.item_id,
          visitId: id,
          kind: 'loss',
          qty: t.loaded - t.delivered,
          description: `Giao thiếu khi kết thúc chuyến: ${i.shortageReason}`,
          requested: 0,
        });
    }
    const minutes = laborMinutes(v.checkin_at as number, now);
    for (const t of ctx.db.all<Row>('SELECT vs.staff_id, s.hourly_rate FROM visit_staff vs JOIN staff s ON s.id = vs.staff_id WHERE vs.visit_id = ?', id))
      ctx.db.run('UPDATE visit_staff SET minutes = ?, rate = ?, pay = ?, day = ? WHERE visit_id = ? AND staff_id = ?', minutes, t.hourly_rate, laborPay(minutes, t.hourly_rate), day, id, t.staff_id);
    ctx.db.run(
      "UPDATE visits SET status = 'done', checkout_at = ?, result_note = ?, receiver_name = ?, km = ?, updated_by = ?, updated_at = ? WHERE id = ?",
      now,
      i.resultNote,
      i.receiverName,
      i.km,
      actor.userId,
      now,
      id,
    );
    event(ctx, actor, v.job_id, 'checkout', null, null, i.resultNote || `Xong ${VISIT_KIND_LABELS[v.kind as VisitKind].toLowerCase()}, ${minutes} phút${i.km ? `, ${i.km} km` : ''}`, {
      visitId: id,
      minutes,
      km: i.km,
    });
    // Giao đủ mọi món (hoặc đã ghi mất) và không còn chuyến chở nào chờ: đơn sang Chờ bàn giao
    const job = load(ctx, v.job_id);
    if (
      v.kind === 'move' &&
      job.status === 'moving' &&
      itemsOf(ctx, v.job_id).length > 0 &&
      !undelivered(ctx, v.job_id).length &&
      !ctx.db.get(`SELECT 1 FROM visits WHERE job_id = ? AND kind = 'move' AND status IN (${busy})`, v.job_id) &&
      !ctx.db.get("SELECT 1 FROM job_lines WHERE job_id = ? AND state = 'pending'", v.job_id)
    ) {
      ctx.db.run("UPDATE jobs SET result = 'moved' WHERE id = ?", v.job_id);
      setStatus(ctx, actor, job, 'ready', 'status', 'Đã giao đủ đồ, chờ bàn giao');
    }
  });
  ctx.notify('jobs', 'schedule');
  return visitDto(ctx, id);
}

/** BR-34: sửa giờ công một người trên chuyến đã xong, có lý do, không chạm kỳ lương đã chốt. */
export function editLabor(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof LaborEditInput>): VisitDto {
  requirePerm(actor, 'dispatch.manage');
  ctx.db.tx(() => {
    const v = loadVisit(ctx, id);
    if (v.status !== 'done') throw badRequest('Chỉ sửa giờ công của chuyến đã xong');
    const t = ctx.db.get<Row>('SELECT * FROM visit_staff WHERE visit_id = ? AND staff_id = ?', id, i.staffId);
    if (!t) throw notFound('Người trên chuyến này');
    assertOpen(ctx, t.day as string);
    ctx.db.run('UPDATE visit_staff SET minutes = ?, pay = ? WHERE visit_id = ? AND staff_id = ?', i.minutes, laborPay(i.minutes, t.rate as number), id, i.staffId);
    event(ctx, actor, v.job_id, 'checkout', null, null, `Sửa giờ công ${t.minutes} → ${i.minutes} phút: ${i.reason}`, { visitId: id, staffId: i.staffId, before: t.minutes, after: i.minutes });
    ctx.audit(actor, 'visit.labor', 'visit', id, { staffId: i.staffId, before: t.minutes, after: i.minutes, reason: i.reason });
  });
  ctx.notify('jobs', 'schedule');
  return visitDto(ctx, id);
}

// ---------- kiểm đếm theo chuyến (BR-39)
/**
 * load: số món bốc lên xe (chuyến chở chưa xong); tổng đã bốc qua mọi chuyến không vượt số khai, và không nhỏ hơn số đã giao của chuyến.
 * deliver: số món giao tới nơi (chuyến đang chạy), không vượt số đã bốc của chuyến.
 */
export function countItems(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof CountInput>): VisitResultDto {
  requirePerm(actor, 'visit.work');
  const warnings: string[] = [];
  ctx.db.tx(() => {
    const v = loadVisit(ctx, id);
    if (v.kind !== 'move') throw badRequest('Chỉ kiểm đếm trên chuyến chở');
    assertOnTeam(ctx, actor, id);
    if (i.stage === 'load' && !['planned', 'in_progress'].includes(v.status)) throw conflict('VISIT_CLOSED', 'Chuyến đã xong hoặc đã hủy');
    if (i.stage === 'deliver' && v.status !== 'in_progress') throw conflict('VISIT_NOT_STARTED', 'Chuyến chưa check-in hoặc đã xong');
    const items = new Map(itemsOf(ctx, v.job_id).map((x) => [x.id, x]));
    const notes: string[] = [];
    for (const c of i.items) {
      const it = items.get(c.itemId);
      if (!it) throw notFound('Món đồ của đơn');
      const cur = ctx.db.get<Row>('SELECT * FROM trip_items WHERE visit_id = ? AND item_id = ?', id, c.itemId);
      const loaded = (cur?.loaded as number) ?? 0;
      const delivered = (cur?.delivered as number) ?? 0;
      if (i.stage === 'load') {
        if (c.qty < delivered) throw badRequest(`${it.name}: đã giao ${delivered}, số bốc không nhỏ hơn`);
        if (it.loaded - loaded + c.qty > it.qty) throw badRequest(`${it.name}: chỉ có ${it.qty}, các chuyến khác đã bốc ${it.loaded - loaded}`);
        if (cur) ctx.db.run('UPDATE trip_items SET loaded = ? WHERE visit_id = ? AND item_id = ?', c.qty, id, c.itemId);
        else ctx.db.run('INSERT INTO trip_items(visit_id, item_id, loaded, delivered) VALUES (?,?,?,0)', id, c.itemId, c.qty);
        if (c.qty !== loaded) notes.push(`${it.name} ${c.qty}`);
      } else {
        if (c.qty > loaded) throw badRequest(`${it.name}: chuyến này mới bốc ${loaded}`);
        if (!cur) continue;
        ctx.db.run('UPDATE trip_items SET delivered = ? WHERE visit_id = ? AND item_id = ?', c.qty, id, c.itemId);
        if (c.qty !== delivered) notes.push(`${it.name} ${c.qty}/${loaded}`);
      }
    }
    ctx.db.run('DELETE FROM trip_items WHERE visit_id = ? AND loaded = 0', id);
    if (v.vehicle_id) {
      const cap = ctx.db.get<Row>('SELECT capacity_l, name FROM vehicles WHERE id = ?', v.vehicle_id)!;
      const vol = ctx.db.get<Row>('SELECT COALESCE(SUM(t.loaded * i.volume_l), 0) AS s FROM trip_items t JOIN job_items i ON i.id = t.item_id WHERE t.visit_id = ?', id)!.s as number;
      if (vol > cap.capacity_l) warnings.push(`Đồ đã bốc khoảng ${Math.round(vol / 100) / 10} m³, vượt thùng xe ${cap.name}`);
    }
    if (notes.length) event(ctx, actor, v.job_id, 'count', null, null, `${i.stage === 'load' ? 'Bốc lên xe' : 'Giao tới nơi'}: ${notes.join(', ')}`, { visitId: id, stage: i.stage });
  });
  ctx.notify('jobs', 'schedule');
  return { visit: visitDto(ctx, id), warnings };
}

// ---------- chi phí chuyến (BR-41)
/**
 * Tài xế ứng (paidBy driver): ghi tên tài xế của chuyến, hoàn khi đối soát. Cơ sở trả (company): ghi chi ngay vào sổ thu chi.
 * Chỉ ghi khi chuyến đang chạy hoặc đã xong; khoản đã đối soát không sửa.
 */
export function addTripCost(ctx: AppContext, actor: Actor, visitId: string, i: z.infer<typeof TripCostInput>): VisitDto {
  requirePerm(actor, 'visit.work');
  if (ctx.db.get('SELECT 1 FROM trip_costs WHERE client_key = ?', i.clientKey)) return visitDto(ctx, visitId);
  ctx.db.tx(() => {
    const v = loadVisit(ctx, visitId);
    assertOnTeam(ctx, actor, visitId);
    if (!['in_progress', 'done'].includes(v.status)) throw badRequest('Chỉ ghi chi phí cho chuyến đang chạy hoặc đã xong');
    if (i.kind !== 'fuel' && i.liters) throw badRequest('Chỉ nhiên liệu mới ghi số lít');
    const now = ctx.now();
    const day = shopDay(ctx, now);
    const job = load(ctx, v.job_id);
    let staffId: string | null = null;
    let cashId: string | null = null;
    if (i.paidBy === 'driver') {
      staffId = (v.driver_staff_id as string) ?? (ctx.db.get<Row>('SELECT staff_id FROM visit_staff WHERE visit_id = ? AND lead = 1', visitId)?.staff_id as string) ?? null;
      if (!staffId) throw badRequest('Chuyến chưa có tài xế để ghi khoản ứng');
    } else {
      requirePerm(actor, 'cash.manage');
      cashId = uuidv7();
      ctx.db.run(
        "INSERT INTO cash_entries(id, day, kind, category, amount, method, note, created_by, created_at) VALUES (?,?,'out',?,?,?,?,?,?)",
        cashId,
        day,
        TRIP_COST_LABELS[i.kind],
        i.amount,
        i.method,
        `${job.code}${i.note ? `: ${i.note}` : ''}`,
        actor.userId,
        now,
      );
    }
    ctx.db.run(
      'INSERT INTO trip_costs(id, visit_id, job_id, kind, amount, liters, paid_by, staff_id, day, note, cash_entry_id, client_key, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
      uuidv7(),
      visitId,
      v.job_id,
      i.kind,
      i.amount,
      i.liters,
      i.paidBy,
      staffId,
      day,
      i.note,
      cashId,
      i.clientKey,
      actor.userId,
      now,
    );
    event(ctx, actor, v.job_id, 'cost', null, null, `${TRIP_COST_LABELS[i.kind]} ${i.amount.toLocaleString('vi-VN')} đ${i.liters ? `, ${i.liters} lít` : ''} (${i.paidBy === 'driver' ? 'tài xế ứng' : 'cơ sở trả'})`, {
      visitId,
      kind: i.kind,
      amount: i.amount,
    });
  });
  ctx.notify('jobs', 'schedule');
  return visitDto(ctx, visitId);
}

// ---------- lịch điều phối, gợi ý người và xe (BR-30)
function staffIdOf(ctx: AppContext, actor: Actor): string | null {
  return (ctx.db.get<Row>('SELECT id FROM staff WHERE user_id = ?', actor.userId)?.id as string) ?? null;
}

/** Lịch theo ngày của cơ sở (không phụ thuộc múi giờ máy chủ). Người không có quyền điều phối chỉ thấy chuyến của mình. */
export function schedule(ctx: AppContext, actor: Actor, q: z.infer<typeof ScheduleQuery>): ScheduleDto {
  requirePerm(actor, 'job.view');
  const dispatcher = roleCan(actor.role, 'dispatch.manage');
  if (Date.parse(q.to) - Date.parse(q.from) > 62 * DAY_MS) throw badRequest('Xem lịch tối đa 62 ngày');
  const only = dispatcher ? (q.staff ?? null) : staffIdOf(ctx, actor);
  const lo = Date.parse(`${q.from}T00:00:00Z`) - DAY_MS;
  const hi = Date.parse(`${q.to}T00:00:00Z`) + 2 * DAY_MS;
  const rows = ctx.db
    .all<Row>(
      `${VISIT_SQL} WHERE v.start_at >= ? AND v.start_at < ? AND v.status <> 'cancelled'
       ${only ? 'AND EXISTS (SELECT 1 FROM visit_staff x WHERE x.visit_id = v.id AND x.staff_id = ?)' : ''} ORDER BY v.start_at`,
      lo,
      hi,
      ...(only ? [only] : []),
    )
    .filter((r) => {
      const d = shopDay(ctx, r.start_at as number);
      return d >= q.from && d <= q.to;
    });
  const staff = ctx.db
    .all<Row>(`SELECT id, name, is_driver FROM staff WHERE active = 1 AND is_tech = 1 ${only ? 'AND id = ?' : ''} ORDER BY sort, name COLLATE NOCASE`, ...(only ? [only] : []))
    .map((s) => ({
      id: s.id as string,
      name: s.name as string,
      isDriver: !!s.is_driver,
      skillIds: ctx.db.all<Row>('SELECT skill_id FROM staff_skills WHERE staff_id = ?', s.id).map((r) => r.skill_id as string),
      areaIds: ctx.db.all<Row>('SELECT area_id FROM staff_areas WHERE staff_id = ?', s.id).map((r) => r.area_id as string),
    }));
  const vehicles = ctx.db
    .all<Row>('SELECT id, name, plate, capacity_l FROM vehicles WHERE active = 1 ORDER BY sort, name COLLATE NOCASE')
    .map((v) => ({ id: v.id as string, name: v.name as string, plate: v.plate as string, capacityL: v.capacity_l as number }));
  return { from: q.from, to: q.to, staff, vehicles, visits: toDtos(ctx, rows), unscheduled: dispatcher ? unscheduledJobs(ctx) : [] };
}

export function suggest(ctx: AppContext, actor: Actor, q: z.infer<typeof SuggestQuery>): TechSuggestionDto[] {
  requirePerm(actor, 'dispatch.manage');
  checkWindow(q.startAt, q.endAt);
  const job = load(ctx, q.jobId);
  const day = shopDay(ctx, q.startAt);
  const out: TechSuggestionDto[] = [];
  for (const s of ctx.db.all<Row>('SELECT id, name, is_driver FROM staff WHERE active = 1 AND is_tech = 1')) {
    const c = conflictOf(ctx, s.id, q.startAt, q.endAt, q.excludeVisitId ?? null);
    const sameDay = ctx.db
      .all<Row>(
        `SELECT v.start_at, v.end_at FROM visits v JOIN visit_staff vs ON vs.visit_id = v.id WHERE vs.staff_id = ? AND v.status <> 'cancelled' AND v.start_at >= ? AND v.start_at < ?`,
        s.id,
        q.startAt - DAY_MS,
        q.startAt + DAY_MS,
      )
      .filter((v) => shopDay(ctx, v.start_at as number) === day);
    out.push({
      staffId: s.id,
      name: s.name,
      isDriver: !!s.is_driver,
      skillMatch: !job.skill_id || !!ctx.db.get('SELECT 1 FROM staff_skills WHERE staff_id = ? AND skill_id = ?', s.id, job.skill_id),
      areaMatch: !job.area_id || !!ctx.db.get('SELECT 1 FROM staff_areas WHERE staff_id = ? AND area_id = ?', s.id, job.area_id),
      free: !c,
      conflict: c ? { jobCode: c.code as string, startAt: c.start_at as number, endAt: c.end_at as number } : null,
      visitsThatDay: sameDay.length,
      minutesThatDay: sameDay.reduce((a, v) => a + Math.round(((v.end_at as number) - (v.start_at as number)) / 60_000), 0),
    });
  }
  return rankSuggestions(out);
}

/** Gợi ý xe cho một khung giờ: rảnh trước, chở hết đồ còn lại trong một chuyến, xe nhỏ nhất đủ chở (BR-30). */
export function suggestVehicles(ctx: AppContext, actor: Actor, q: z.infer<typeof SuggestQuery>): VehicleSuggestionDto[] {
  requirePerm(actor, 'dispatch.manage');
  checkWindow(q.startAt, q.endAt);
  load(ctx, q.jobId);
  const left = remainingL(ctx, q.jobId);
  return rankVehicles(
    ctx.db.all<Row>('SELECT * FROM vehicles WHERE active = 1').map((v) => {
      const c = vehicleConflictOf(ctx, v.id, q.startAt, q.endAt, q.excludeVisitId ?? null);
      return {
        vehicleId: v.id,
        name: v.name,
        plate: v.plate,
        capacityL: v.capacity_l,
        free: !c,
        conflict: c ? { jobCode: c.code as string, startAt: c.start_at as number, endAt: c.end_at as number } : null,
        fits: v.capacity_l >= left,
      };
    }),
  );
}

// ---------- đối soát tài xế (BR-33, BR-41)
export function codStatus(ctx: AppContext, actor: Actor): CodDto {
  requirePerm(actor, 'cod.remit');
  const payments = ctx.db
    .all<Row>(
      `SELECT p.id, p.job_id, j.code, p.collector_staff_id, p.method, p.amount, p.created_at FROM job_payments p JOIN jobs j ON j.id = p.job_id
       WHERE p.collector_staff_id IS NOT NULL AND p.remit_id IS NULL ORDER BY p.created_at`,
    )
    .map((p) => ({ id: p.id, jobId: p.job_id, jobCode: p.code, staffId: p.collector_staff_id, method: p.method, amount: p.amount, at: p.created_at }));
  const names = staffNames(ctx);
  const users = userNames(ctx);
  const costs = ctx.db
    .all<Row>("SELECT c.*, j.code AS job_code FROM trip_costs c JOIN jobs j ON j.id = c.job_id WHERE c.paid_by = 'driver' AND c.remit_id IS NULL ORDER BY c.created_at")
    .map((c) => costDto(c, names, users));
  const by = new Map<string, CodDto['staff'][number]>();
  const row = (staffId: string, at: number) => by.get(staffId) ?? { staffId, name: names.get(staffId) ?? '', amount: 0, count: 0, expense: 0, expenseCount: 0, net: 0, oldestAt: at };
  for (const p of payments) {
    const g = row(p.staffId, p.at);
    g.amount += p.amount;
    g.count += 1;
    g.oldestAt = Math.min(g.oldestAt, p.at);
    by.set(p.staffId, g);
  }
  for (const c of costs) {
    const g = row(c.staffId!, c.at);
    g.expense += c.amount;
    g.expenseCount += 1;
    g.oldestAt = Math.min(g.oldestAt, c.at);
    by.set(c.staffId!, g);
  }
  for (const g of by.values()) g.net = g.amount - g.expense;
  const remits = ctx.db
    .all<Row>('SELECT r.*, u.full_name AS by_name FROM cod_remits r LEFT JOIN users u ON u.id = r.created_by ORDER BY r.created_at DESC LIMIT 50')
    .map((r) => ({ id: r.id, staffId: r.staff_id, name: names.get(r.staff_id) ?? '', cod: r.cod, expense: r.expense, amount: r.amount, day: r.day, by: r.by_name ?? null, at: r.created_at, note: r.note }));
  return { staff: [...by.values()].sort((a, b) => b.net - a.net), payments, costs, remits };
}

/**
 * Đối soát một người: nộp toàn bộ tiền thu hộ đang giữ và được hoàn toàn bộ chi phí chuyến đã ứng.
 * Hai số phải khớp số đang thấy, lệch thì báo tải lại (máy khác vừa ghi thêm). Thực nộp = thu hộ − chi phí, có thể âm.
 */
export function remit(ctx: AppContext, actor: Actor, i: z.infer<typeof RemitInput>): CodDto {
  requirePerm(actor, 'cod.remit');
  if (ctx.db.get('SELECT 1 FROM cod_remits WHERE client_key = ?', i.clientKey)) return codStatus(ctx, actor);
  ctx.db.tx(() => {
    const held = ctx.db.get<Row>('SELECT COALESCE(SUM(amount), 0) AS s FROM job_payments WHERE collector_staff_id = ? AND remit_id IS NULL', i.staffId)!.s as number;
    const spent = ctx.db.get<Row>("SELECT COALESCE(SUM(amount), 0) AS s FROM trip_costs WHERE staff_id = ? AND paid_by = 'driver' AND remit_id IS NULL", i.staffId)!.s as number;
    if (!held && !spent) throw badRequest('Người này không có khoản nào cần đối soát');
    if (held !== i.cod || spent !== i.expense) throw conflict('STALE', `Đang giữ ${held.toLocaleString('vi-VN')} đ thu hộ, ứng ${spent.toLocaleString('vi-VN')} đ chi phí; tải lại để xem`);
    const day = shopDay(ctx);
    assertOpen(ctx, day);
    const id = uuidv7();
    ctx.db.run(
      'INSERT INTO cod_remits(id, staff_id, cod, expense, amount, day, note, client_key, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
      id,
      i.staffId,
      held,
      spent,
      held - spent,
      day,
      i.note,
      i.clientKey,
      actor.userId,
      ctx.now(),
    );
    ctx.db.run('UPDATE job_payments SET remit_id = ? WHERE collector_staff_id = ? AND remit_id IS NULL', id, i.staffId);
    ctx.db.run("UPDATE trip_costs SET remit_id = ? WHERE staff_id = ? AND paid_by = 'driver' AND remit_id IS NULL", id, i.staffId);
    ctx.audit(actor, 'cod.remit', 'staff', i.staffId, { cod: held, expense: spent, net: held - spent });
  });
  ctx.notify('jobs');
  return codStatus(ctx, actor);
}
