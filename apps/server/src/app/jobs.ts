// SPDX-License-Identifier: GPL-3.0-or-later
// ĐƠN CHUYỂN NHÀ nhiều trạng thái (docs/02-dac-ta.md mục 1–2): nhận yêu cầu → hẹn khảo sát → khảo sát → báo giá →
// khách duyệt (đã chốt, cọc) → đang chuyển (nhiều chuyến) → chờ bàn giao → bàn giao. Mọi thay đổi ghi job_events (BR-07).
// Chuyến, xe, đội, kiểm đếm, chi phí chuyến ở dispatch.ts; danh sách đồ, phát sinh, bồi thường ở moving.ts.
import type { z } from 'zod';
import {
  JOB_FLOW,
  JOB_STATUSES,
  JOB_STATUS_LABELS,
  OPEN_STATUSES,
  QUOTABLE,
  depositRequired,
  isFinal,
  jobDue,
  lineCommission,
  movingAverageCost,
  roleCan,
  splitDiscount,
  type AcceptInput,
  type ApproveInput,
  type AssignInput,
  type ClaimDto,
  type IssuePartInput,
  type JobCancelInput,
  type JobCreateInput,
  type JobCreateResultDto,
  type JobDto,
  type JobEditInput,
  type JobEventKind,
  type JobItemDto,
  type JobListItemDto,
  type JobListQuery,
  type JobStatus,
  type JobStatusInput,
  type NoteInput,
  type PaymentInput,
  type PhotoInput,
  type QuoteInput,
  type RefundInput,
  type ReturnPartInput,
  type StatusCounts,
} from '@moving/shared';
import type { Actor, AppContext } from '../core/context.ts';
import type { Row } from '../db/database.ts';
import { badRequest, conflict, forbidden, notFound } from '../core/errors.ts';
import { uuidv7 } from '../core/ids.ts';
import { requirePerm } from './perm.ts';
import { getShop, shopDay } from './shop.ts';
import { assertOpen } from './payroll.ts';

const MAX_PHOTOS = 20;
const MAX_PHOTO_BYTES = 1_500_000;

// ---------- tiện ích (dùng chung với dispatch.ts, moving.ts)
export function load(ctx: AppContext, id: string): Row {
  const r = ctx.db.get<Row>('SELECT * FROM jobs WHERE id = ?', id);
  if (!r) throw notFound('Đơn');
  return r;
}

/** BR-06: người dùng thao tác trên trạng thái cũ (máy khác vừa đổi) thì báo xung đột, không ghi đè. */
export function expectStatus(job: Row, from: JobStatus): void {
  if (job.status !== from) throw conflict('STALE', `Đơn đang ở trạng thái ${JOB_STATUS_LABELS[job.status as JobStatus]}, tải lại để xem`);
}
export function assertNotFinal(job: Row): void {
  if (job.status === 'done') throw conflict('DONE', 'Đơn đã bàn giao, điều chỉnh bằng chứng từ hoàn tiền hoặc bồi thường');
  if (job.status === 'cancelled') throw conflict('CANCELLED', 'Đơn đã hủy');
}

export function event(ctx: AppContext, actor: Actor, jobId: string, kind: JobEventKind, from: string | null, to: string | null, note = '', meta?: unknown): void {
  ctx.db.run(
    'INSERT INTO job_events(id, job_id, kind, from_status, to_status, note, meta_json, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?)',
    uuidv7(),
    jobId,
    kind,
    from,
    to,
    note,
    meta === undefined ? null : JSON.stringify(meta),
    actor.userId,
    ctx.now(),
  );
}

export function setStatus(ctx: AppContext, actor: Actor, job: Row, to: JobStatus, kind: JobEventKind, note = '', meta?: unknown): void {
  const now = ctx.now();
  ctx.db.run(
    'UPDATE jobs SET status = ?, status_at = ?, ready_at = CASE WHEN ? = \'ready\' THEN ? ELSE ready_at END, updated_by = ?, updated_at = ? WHERE id = ?',
    to,
    now,
    to,
    now,
    actor.userId,
    now,
    job.id,
  );
  event(ctx, actor, job.id, kind, job.status, to, note, meta);
  job.status = to;
}

export function money(ctx: AppContext, jobId: string) {
  const s = ctx.db.get<Row>(
    `SELECT
      COALESCE((SELECT SUM(amount) FROM job_lines WHERE job_id = ? AND state = 'approved'), 0) AS approved,
      COALESCE((SELECT SUM(amount) FROM job_lines WHERE job_id = ? AND state = 'pending'), 0) AS pending,
      COALESCE((SELECT SUM(CASE WHEN kind = 'refund' THEN -amount ELSE amount END) FROM job_payments WHERE job_id = ?), 0) AS paid,
      COALESCE((SELECT SUM(cost) FROM job_lines WHERE job_id = ?), 0) AS cost,
      COALESCE((SELECT SUM(amount) FROM claims WHERE job_id = ? AND state = 'accepted'), 0) AS compensation`,
    jobId,
    jobId,
    jobId,
    jobId,
    jobId,
  )!;
  return { approved: s.approved as number, pending: s.pending as number, paid: s.paid as number, cost: s.cost as number, compensation: s.compensation as number };
}

function lateRefunds(ctx: AppContext, job: Row): number {
  return ctx.db.get<Row>("SELECT COALESCE(SUM(amount), 0) AS s FROM job_payments WHERE job_id = ? AND kind = 'refund' AND client_key IS NOT NULL AND created_at >= ?", job.id, job.done_at)!.s as number;
}

export function dueOf(ctx: AppContext, job: Row): number {
  if (job.status === 'done') return job.due as number;
  if (job.status === 'cancelled') return 0;
  const m = money(ctx, job.id);
  return jobDue(m.approved, job.discount, job.inspection_fee, m.compensation);
}

/** Nhân viên đi chuyến đang làm (tài xế, thợ bốc xếp). */
export function techStaff(ctx: AppContext, id: string): Row {
  const s = ctx.db.get<Row>('SELECT * FROM staff WHERE id = ?', id);
  if (!s) throw notFound('Nhân viên');
  if (!s.is_tech || !s.active) throw badRequest(`${s.name} không phải người đi chuyến đang làm`);
  return s;
}

function nextCode(ctx: AppContext, day: string): string {
  const prefix = `CN-${day.slice(2, 4)}${day.slice(5, 7)}${day.slice(8, 10)}-`;
  const last = ctx.db.get<Row>('SELECT code FROM jobs WHERE code LIKE ? ORDER BY code DESC LIMIT 1', prefix + '%');
  const n = last ? Number(String(last.code).slice(prefix.length)) + 1 : 1;
  return prefix + String(n).padStart(3, '0');
}

/** Đơn ở các trạng thái này mà không có chuyến nào đang chờ thì cần điều phối (BR-30). */
export const NEEDS_VISIT: JobStatus[] = ['new', 'booked', 'moving'];
const inList = (xs: readonly string[]) => xs.map((x) => `'${x}'`).join(',');
const BUSY = "v.status IN ('planned','in_progress')";
/** BR-15: còn chuyến đã xếp mà quá giờ hẹn chưa check-in. */
const LATE_SQL = `EXISTS (SELECT 1 FROM visits v WHERE v.job_id = j.id AND v.status = 'planned' AND v.start_at < ?)`;
const UNSCHEDULED_SQL = `j.status IN (${inList(NEEDS_VISIT)}) AND NOT EXISTS (SELECT 1 FROM visits v WHERE v.job_id = j.id AND ${BUSY})`;

const LIST_SQL = `SELECT j.*, c.name AS c_name, c.phone AS c_phone, s.name AS tech_name, a.name AS area_name, k.name AS skill_name,
  COALESCE((SELECT SUM(amount) FROM job_lines l WHERE l.job_id = j.id AND l.state = 'approved'), 0) AS approved_sum,
  COALESCE((SELECT SUM(CASE WHEN p.kind = 'refund' THEN -p.amount ELSE p.amount END) FROM job_payments p WHERE p.job_id = j.id), 0) AS paid_sum,
  COALESCE((SELECT SUM(amount) FROM claims x WHERE x.job_id = j.id AND x.state = 'accepted'), 0) AS comp_sum,
  COALESCE((SELECT SUM(i.qty * i.volume_l) FROM job_items i WHERE i.job_id = j.id), 0) AS volume_sum,
  (SELECT MIN(v.start_at) FROM visits v WHERE v.job_id = j.id AND ${BUSY}) AS next_visit_at,
  (SELECT MIN(v.start_at) FROM visits v WHERE v.job_id = j.id AND v.status = 'planned') AS next_planned_at
  FROM jobs j JOIN customers c ON c.id = j.customer_id LEFT JOIN staff s ON s.id = j.tech_staff_id
  LEFT JOIN areas a ON a.id = j.area_id LEFT JOIN skills k ON k.id = j.skill_id`;

export function listItem(ctx: AppContext, r: Row): JobListItemDto {
  const due = r.status === 'done' ? r.due : r.status === 'cancelled' ? 0 : jobDue(r.approved_sum, r.discount, r.inspection_fee, r.comp_sum);
  const now = ctx.now();
  return {
    id: r.id,
    code: r.code,
    status: r.status,
    result: r.result ?? null,
    customerName: r.c_name,
    customerPhone: r.c_phone,
    address: r.address,
    fromFloor: r.from_floor,
    fromElevator: !!r.from_elevator,
    toAddress: r.to_address,
    toFloor: r.to_floor,
    toElevator: !!r.to_elevator,
    distanceKm: r.distance_km,
    areaId: r.area_id ?? null,
    areaName: r.area_name ?? '',
    skillId: r.skill_id ?? null,
    skillName: r.skill_name ?? '',
    issue: r.issue,
    priority: r.priority,
    techStaffId: r.tech_staff_id ?? null,
    techName: r.tech_name ?? '',
    requestedAt: r.requested_at ?? null,
    nextVisitAt: r.next_visit_at ?? null,
    // BR-15: đã qua giờ hẹn mà đội chưa check-in
    late: !!r.next_planned_at && r.next_planned_at < now,
    volumeL: r.volume_sum,
    due,
    paid: r.paid_sum,
    createdAt: r.created_at,
    statusAt: r.status_at,
    doneAt: r.done_at ?? null,
  };
}

/** Danh sách đơn mở chưa có chuyến nào (màn điều phối). */
export function unscheduledJobs(ctx: AppContext): JobListItemDto[] {
  return ctx.db
    .all<Row>(`${LIST_SQL} WHERE ${UNSCHEDULED_SQL} ORDER BY CASE j.priority WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 WHEN 'normal' THEN 2 ELSE 3 END, COALESCE(j.requested_at, j.created_at) LIMIT 200`)
    .map((r) => listItem(ctx, r));
}

function userNames(ctx: AppContext): Map<string, string> {
  return new Map(ctx.db.all<Row>('SELECT id, full_name FROM users').map((u) => [u.id as string, u.full_name as string]));
}

/** Danh sách đồ kèm số đã bốc, đã giao (cộng mọi chuyến chưa hủy) và số hỏng / mất đã ghi (BR-38 đến BR-40). */
export function itemsOf(ctx: AppContext, jobId: string): JobItemDto[] {
  return ctx.db
    .all<Row>(
      `SELECT i.*,
        COALESCE((SELECT SUM(t.loaded) FROM trip_items t JOIN visits v ON v.id = t.visit_id WHERE t.item_id = i.id AND v.status <> 'cancelled'), 0) AS loaded,
        COALESCE((SELECT SUM(t.delivered) FROM trip_items t JOIN visits v ON v.id = t.visit_id WHERE t.item_id = i.id AND v.status <> 'cancelled'), 0) AS delivered,
        COALESCE((SELECT SUM(qty) FROM claims c WHERE c.item_id = i.id AND c.kind = 'damage' AND c.state <> 'rejected'), 0) AS damaged,
        COALESCE((SELECT SUM(qty) FROM claims c WHERE c.item_id = i.id AND c.kind = 'loss' AND c.state <> 'rejected'), 0) AS lost
       FROM job_items i WHERE i.job_id = ? ORDER BY i.sort, i.created_at`,
      jobId,
    )
    .map((i) => ({
      id: i.id,
      name: i.name,
      room: i.room,
      qty: i.qty,
      volumeL: i.volume_l,
      fragile: !!i.fragile,
      disassembly: !!i.disassembly,
      declaredValue: i.declared_value,
      note: i.note,
      loaded: i.loaded,
      delivered: i.delivered,
      damaged: i.damaged,
      lost: i.lost,
    }));
}

/** Món chưa giao đủ: số giao + số mất đã ghi (chưa bị từ chối) còn nhỏ hơn số khai (BR-39). */
export function undelivered(ctx: AppContext, jobId: string): JobItemDto[] {
  return itemsOf(ctx, jobId).filter((i) => i.delivered + i.lost < i.qty);
}

function claimsOf(ctx: AppContext, jobId: string, users: Map<string, string>, staffNames: Map<string, string>): ClaimDto[] {
  return ctx.db
    .all<Row>('SELECT c.*, i.name AS item_name FROM claims c LEFT JOIN job_items i ON i.id = c.item_id WHERE c.job_id = ? ORDER BY c.created_at', jobId)
    .map((c) => ({
      id: c.id,
      itemId: c.item_id ?? null,
      itemName: c.item_name ?? '',
      visitId: c.visit_id ?? null,
      kind: c.kind,
      qty: c.qty,
      description: c.description,
      requested: c.requested,
      state: c.state,
      amount: c.amount,
      responsibleStaffId: c.responsible_staff_id ?? null,
      responsibleName: c.responsible_staff_id ? (staffNames.get(c.responsible_staff_id) ?? '') : '',
      deductAmount: c.deduct_amount,
      reason: c.reason,
      by: c.created_by ? (users.get(c.created_by) ?? null) : null,
      at: c.created_at,
      decidedBy: c.decided_by ? (users.get(c.decided_by) ?? null) : null,
      decidedAt: c.decided_at ?? null,
    }));
}

export function jobDto(ctx: AppContext, id: string): JobDto {
  const r = ctx.db.get<Row>(`${LIST_SQL} WHERE j.id = ?`, id);
  if (!r) throw notFound('Đơn');
  const base = listItem(ctx, r);
  const users = userNames(ctx);
  const staffNames = new Map(ctx.db.all<Row>('SELECT id, name FROM staff').map((s) => [s.id as string, s.name as string]));
  const labor = ctx.db.get<Row>('SELECT COALESCE(SUM(vs.minutes), 0) AS m FROM visit_staff vs JOIN visits v ON v.id = vs.visit_id WHERE v.job_id = ?', id)!.m as number;
  const tripCosts = ctx.db.get<Row>('SELECT COALESCE(SUM(amount), 0) AS s FROM trip_costs WHERE job_id = ?', id)!.s as number;
  const m = money(ctx, id);
  const lines = ctx.db.all<Row>('SELECT * FROM job_lines WHERE job_id = ? ORDER BY round, sort, created_at', id);
  return {
    ...base,
    day: r.day,
    customerId: r.customer_id,
    accessNote: r.access_note,
    intakeNote: r.intake_note,
    estimate: r.estimate,
    diagnosis: r.diagnosis,
    inspectionFee: r.inspection_fee,
    discount: r.discount,
    discountReason: r.discount_reason,
    quoteRound: r.quote_round,
    approvedAmount: m.approved,
    pendingAmount: m.pending,
    compensation: m.compensation,
    // Đơn đã bàn giao: khoản hoàn sau bàn giao (bồi thường muộn, BR-18) là chứng từ điều chỉnh, không thành nợ của khách
    balance: r.status === 'done' ? Math.max(0, base.due - m.paid - lateRefunds(ctx, r)) : base.due - m.paid,
    depositRequired: isFinal(r.status) ? 0 : depositRequired(m.approved, r.discount, getShop(ctx).depositPercent),
    partsCost: m.cost,
    signerName: r.signer_name,
    signerPhone: r.signer_phone,
    cancelReason: r.cancel_reason ?? null,
    createdBy: r.created_by ? (users.get(r.created_by) ?? null) : null,
    responseMinutes: r.first_checkin_at ? Math.max(0, Math.round((r.first_checkin_at - r.created_at) / 60_000)) : null,
    laborMinutes: labor,
    tripCosts,
    lines: lines.map((l) => ({
      id: l.id,
      kind: l.kind,
      partId: l.part_id ?? null,
      serviceId: l.service_id ?? null,
      name: l.name,
      qty: l.qty,
      price: l.price,
      amount: l.amount,
      state: l.state,
      round: l.round,
      staffId: l.staff_id ?? null,
      staffName: l.staff_id ? (staffNames.get(l.staff_id) ?? '') : '',
      issuedQty: l.issued_qty,
      cost: l.cost,
      surcharge: !!l.surcharge,
      commission: l.commission,
      decidedAt: l.decided_at ?? null,
    })),
    items: itemsOf(ctx, id),
    claims: claimsOf(ctx, id, users, staffNames),
    payments: ctx.db.all<Row>('SELECT * FROM job_payments WHERE job_id = ? ORDER BY created_at', id).map((p) => ({
      id: p.id,
      kind: p.kind,
      method: p.method,
      amount: p.amount,
      note: p.note,
      day: p.day,
      by: p.created_by ? (users.get(p.created_by) ?? null) : null,
      at: p.created_at,
      collectorStaffId: p.collector_staff_id ?? null,
      collectorName: p.collector_staff_id ? (staffNames.get(p.collector_staff_id) ?? '') : '',
      remittedAt: p.remit_id ? ((ctx.db.get<Row>('SELECT created_at FROM cod_remits WHERE id = ?', p.remit_id)?.created_at as number) ?? null) : null,
    })),
    events: ctx.db.all<Row>('SELECT * FROM job_events WHERE job_id = ? ORDER BY created_at, id', id).map((e) => ({
      id: e.id,
      kind: e.kind,
      fromStatus: e.from_status ?? null,
      toStatus: e.to_status ?? null,
      note: e.note,
      by: e.created_by ? (users.get(e.created_by) ?? null) : null,
      at: e.created_at,
    })),
    photos: ctx.db
      .all<Row>('SELECT id, kind, caption, visit_id, created_at FROM job_photos WHERE job_id = ? ORDER BY created_at', id)
      .map((p) => ({ id: p.id, kind: p.kind, caption: p.caption, visitId: p.visit_id ?? null, at: p.created_at })),
  };
}

export function getJob(ctx: AppContext, actor: Actor, id: string): JobDto {
  requirePerm(actor, 'job.view');
  return jobDto(ctx, id);
}

// ---------- danh sách, tìm kiếm, lọc
export function listJobs(ctx: AppContext, actor: Actor, q: z.infer<typeof JobListQuery>): JobListItemDto[] {
  requirePerm(actor, 'job.view');
  const where: string[] = [];
  const params: (string | number)[] = [];
  const open = inList(OPEN_STATUSES);
  switch (q.filter) {
    case 'open':
      where.push(`j.status IN (${open})`);
      break;
    case 'mine': {
      const me = ctx.db.get<Row>('SELECT id FROM staff WHERE user_id = ?', actor.userId);
      where.push(`j.status IN (${open})`, '(j.tech_staff_id = ? OR EXISTS (SELECT 1 FROM visits v JOIN visit_staff vs ON vs.visit_id = v.id WHERE v.job_id = j.id AND vs.staff_id = ?))');
      params.push((me?.id as string) ?? '-', (me?.id as string) ?? '-');
      break;
    }
    case 'unscheduled':
      where.push(UNSCHEDULED_SQL);
      break;
    case 'late':
      where.push(`j.status IN (${open})`, LATE_SQL);
      params.push(ctx.now());
      break;
    case 'ready':
      where.push("j.status = 'ready'");
      break;
    case 'quoted':
      where.push("j.status = 'quoted'");
      break;
    case 'done':
      where.push("j.status = 'done'");
      break;
    case 'cancelled':
      where.push("j.status = 'cancelled'");
      break;
    default:
      break;
  }
  if (q.status) {
    where.push('j.status = ?');
    params.push(q.status);
  }
  if (q.tech) {
    where.push('(j.tech_staff_id = ? OR EXISTS (SELECT 1 FROM visits v JOIN visit_staff vs ON vs.visit_id = v.id WHERE v.job_id = j.id AND vs.staff_id = ?))');
    params.push(q.tech, q.tech);
  }
  if (q.area) {
    where.push('j.area_id = ?');
    params.push(q.area);
  }
  if (q.priority) {
    where.push('j.priority = ?');
    params.push(q.priority);
  }
  if (q.from) {
    where.push('j.day >= ?');
    params.push(q.from);
  }
  if (q.to) {
    where.push('j.day <= ?');
    params.push(q.to);
  }
  const s = q.q.trim();
  if (s) {
    const digits = s.replace(/\D/g, '');
    const like = `%${s}%`;
    const parts = ['j.code LIKE ? COLLATE NOCASE', 'c.name LIKE ? COLLATE NOCASE', 'j.address LIKE ? COLLATE NOCASE', 'j.to_address LIKE ? COLLATE NOCASE', 'j.issue LIKE ? COLLATE NOCASE'];
    params.push(like, like, like, like, like);
    if (digits.length >= 3) {
      parts.push('c.phone LIKE ?');
      params.push(`%${digits}%`);
    }
    where.push(`(${parts.join(' OR ')})`);
  }
  const sql = `${LIST_SQL} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY j.created_at DESC LIMIT ?`;
  return ctx.db.all<Row>(sql, ...params, q.limit).map((r) => listItem(ctx, r));
}

/** Số đơn theo trạng thái (bảng việc, tổng quan), số đơn trễ hẹn và chưa xếp chuyến. */
export function statusCounts(ctx: AppContext): StatusCounts {
  const out: Record<string, number> = {};
  for (const r of ctx.db.all<Row>('SELECT status, COUNT(*) AS n FROM jobs GROUP BY status')) out[r.status] = r.n;
  const late = ctx.db.get<Row>(`SELECT COUNT(*) AS n FROM jobs j WHERE j.status IN (${inList(OPEN_STATUSES)}) AND ${LATE_SQL}`, ctx.now())!.n as number;
  const unscheduled = ctx.db.get<Row>(`SELECT COUNT(*) AS n FROM jobs j WHERE ${UNSCHEDULED_SQL}`)!.n as number;
  const zero = Object.fromEntries(JOB_STATUSES.map((x) => [x, 0]));
  return { ...zero, ...out, late, unscheduled } as StatusCounts;
}

// ---------- nhận yêu cầu (BR-01 đến BR-05)
export function resolveCustomer(ctx: AppContext, i: { customerId: string | null; customerName: string; customerPhone: string }): string {
  if (i.customerId) {
    if (!ctx.db.get('SELECT 1 FROM customers WHERE id = ?', i.customerId)) throw notFound('Khách hàng');
    return i.customerId;
  }
  if (!i.customerName && !i.customerPhone) throw badRequest('Nhập tên hoặc số điện thoại khách');
  if (i.customerPhone) {
    const ex = ctx.db.get<Row>('SELECT id, name FROM customers WHERE phone = ?', i.customerPhone);
    if (ex) {
      if (!ex.name && i.customerName) ctx.db.run('UPDATE customers SET name = ?, updated_at = ? WHERE id = ?', i.customerName, ctx.now(), ex.id);
      return ex.id as string;
    }
  }
  const id = uuidv7();
  ctx.db.run('INSERT INTO customers(id, name, phone, note, created_at, updated_at) VALUES (?,?,?,?,?,?)', id, i.customerName, i.customerPhone, '', ctx.now(), ctx.now());
  return id;
}

function checkRefs(ctx: AppContext, i: { areaId: string | null; skillId: string | null }): void {
  if (i.areaId && !ctx.db.get('SELECT 1 FROM areas WHERE id = ?', i.areaId)) throw notFound('Khu vực');
  if (i.skillId && !ctx.db.get('SELECT 1 FROM skills WHERE id = ?', i.skillId)) throw notFound('Kỹ năng');
}

type ItemIn = z.infer<typeof JobCreateInput>['items'][number];
export function insertItem(ctx: AppContext, jobId: string, it: ItemIn, sort: number): string {
  const id = uuidv7();
  ctx.db.run(
    'INSERT INTO job_items(id, job_id, name, room, qty, volume_l, fragile, disassembly, declared_value, note, sort, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
    id,
    jobId,
    it.name,
    it.room,
    it.qty,
    it.volumeL,
    it.fragile ? 1 : 0,
    it.disassembly ? 1 : 0,
    it.declaredValue,
    it.note,
    sort,
    ctx.now(),
  );
  return id;
}

export function createJob(ctx: AppContext, actor: Actor, i: z.infer<typeof JobCreateInput>): JobCreateResultDto {
  requirePerm(actor, 'job.create');
  // BR-03: bấm Lưu hai lần hoặc mạng gửi lại không tạo đơn thứ hai
  const dup = ctx.db.get<Row>('SELECT id FROM jobs WHERE client_key = ?', i.clientKey);
  if (dup) return { job: jobDto(ctx, dup.id), warnings: ['Đơn này đã được lưu trước đó'] };
  checkRefs(ctx, i);
  if (i.deposit && i.deposit.amount > 0) requirePerm(actor, 'job.accept');
  if (i.techStaffId) {
    requirePerm(actor, 'job.assign');
    techStaff(ctx, i.techStaffId);
  }
  const warnings: string[] = [];
  const id = uuidv7();
  const now = ctx.now();
  const shop = getShop(ctx);
  ctx.db.tx(() => {
    const customerId = resolveCustomer(ctx, i);
    // Khách đang có đơn chưa xong: cảnh báo, không chặn (khách chuyển hai nơi một lúc vẫn được)
    const open = ctx.db.get<Row>(`SELECT code FROM jobs WHERE customer_id = ? AND status IN (${inList(OPEN_STATUSES)})`, customerId);
    if (open) warnings.push(`Khách này đang có đơn ${open.code} chưa xong`);
    const day = shopDay(ctx, now);
    ctx.db.run(
      `INSERT INTO jobs(id, code, day, status, status_at, customer_id, address, from_floor, from_elevator, to_address, to_floor, to_elevator, distance_km,
        area_id, skill_id, issue, priority, requested_at, access_note, intake_note, estimate, tech_staff_id, inspection_fee, client_key, created_by, created_at, updated_by, updated_at)
       VALUES (?,?,?,'new',?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      id,
      nextCode(ctx, day),
      day,
      now,
      customerId,
      i.address,
      i.fromFloor,
      i.fromElevator ? 1 : 0,
      i.toAddress,
      i.toFloor,
      i.toElevator ? 1 : 0,
      i.distanceKm,
      i.areaId,
      i.skillId,
      i.issue,
      i.priority,
      i.requestedAt,
      i.accessNote,
      i.intakeNote,
      i.estimate,
      i.techStaffId,
      shop.inspectionFee,
      i.clientKey,
      actor.userId,
      now,
      actor.userId,
      now,
    );
    i.items.forEach((it, k) => insertItem(ctx, id, it, k));
    // Khách chưa có địa chỉ: lưu địa chỉ đi đầu tiên vào hồ sơ khách
    ctx.db.run("UPDATE customers SET address = ? WHERE id = ? AND address = ''", i.address, customerId);
    event(ctx, actor, id, 'create', null, 'new', i.issue || `${i.address} → ${i.toAddress}`);
    if (i.deposit && i.deposit.amount > 0) {
      ctx.db.run(
        "INSERT INTO job_payments(id, job_id, kind, method, amount, note, day, client_key, created_by, created_at) VALUES (?,?,'deposit',?,?,?,?,?,?,?)",
        uuidv7(),
        id,
        i.deposit.method,
        i.deposit.amount,
        'Cọc khi nhận yêu cầu',
        day,
        `${i.clientKey}:dep`,
        actor.userId,
        now,
      );
      event(ctx, actor, id, 'payment', null, null, 'Cọc khi nhận yêu cầu', { amount: i.deposit.amount, method: i.deposit.method });
    }
    if (i.techStaffId) event(ctx, actor, id, 'assign', null, null, '', { techStaffId: i.techStaffId });
    ctx.audit(actor, 'job.create', 'job', id, { from: i.address, to: i.toAddress, items: i.items.length });
  });
  ctx.notify('jobs');
  return { job: jobDto(ctx, id), warnings };
}

/** Sửa thông tin đơn (chưa bàn giao), bắt buộc lý do, lưu bản trước khi sửa (kiểm soát chung). */
export function updateJob(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof JobEditInput>): JobDto {
  requirePerm(actor, 'job.create');
  const job = load(ctx, id);
  assertNotFinal(job);
  checkRefs(ctx, i);
  ctx.db.tx(() => {
    const customerId = resolveCustomer(ctx, i);
    const before = {
      customer_id: job.customer_id,
      address: job.address,
      from_floor: job.from_floor,
      from_elevator: job.from_elevator,
      to_address: job.to_address,
      to_floor: job.to_floor,
      to_elevator: job.to_elevator,
      distance_km: job.distance_km,
      area_id: job.area_id,
      skill_id: job.skill_id,
      issue: job.issue,
      priority: job.priority,
      requested_at: job.requested_at,
    };
    ctx.db.run(
      `UPDATE jobs SET customer_id=?, address=?, from_floor=?, from_elevator=?, to_address=?, to_floor=?, to_elevator=?, distance_km=?, area_id=?, skill_id=?,
       issue=?, priority=?, requested_at=?, access_note=?, intake_note=?, estimate=?, updated_by=?, updated_at=? WHERE id=?`,
      customerId,
      i.address,
      i.fromFloor,
      i.fromElevator ? 1 : 0,
      i.toAddress,
      i.toFloor,
      i.toElevator ? 1 : 0,
      i.distanceKm,
      i.areaId,
      i.skillId,
      i.issue,
      i.priority,
      i.requestedAt,
      i.accessNote,
      i.intakeNote,
      i.estimate,
      actor.userId,
      ctx.now(),
      id,
    );
    event(ctx, actor, id, 'edit', null, null, i.reason, { before });
    ctx.audit(actor, 'job.update', 'job', id, { reason: i.reason, before });
  });
  ctx.notify('jobs');
  return jobDto(ctx, id);
}

// ---------- tiến độ (BR-06, BR-10, BR-39)
export function changeStatus(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof JobStatusInput>): JobDto {
  requirePerm(actor, 'job.work');
  ctx.db.tx(() => {
    const job = load(ctx, id);
    expectStatus(job, i.from);
    if (!JOB_FLOW[i.from].includes(i.to)) throw badRequest(`Không chuyển được từ ${JOB_STATUS_LABELS[i.from]} sang ${JOB_STATUS_LABELS[i.to]}`);
    if (i.to === 'ready') {
      if (ctx.db.get("SELECT 1 FROM visits WHERE job_id = ? AND status = 'in_progress'", id)) throw conflict('VISIT_OPEN', 'Còn chuyến đang chạy, check-out trước');
      if (i.notRepaired) {
        // BR-10: khách thôi chuyển sau khảo sát: vật tư đã xuất phải hoàn kho, không còn đồ trên xe
        if (i.from === 'moving') throw badRequest('Đơn đang chuyển, không báo khách thôi chuyển được');
        const issued = ctx.db.get<Row>('SELECT COUNT(*) AS n FROM job_lines WHERE job_id = ? AND issued_qty > 0', id)!.n as number;
        if (issued) throw badRequest('Hoàn vật tư đã xuất về kho trước khi báo khách thôi chuyển');
        ctx.db.run("UPDATE job_lines SET state = 'declined', decided_by = ?, decided_at = ? WHERE job_id = ? AND state <> 'declined'", actor.userId, ctx.now(), id);
        ctx.db.run("UPDATE visits SET status = 'cancelled', cancel_reason = 'Khách thôi chuyển', updated_by = ?, updated_at = ? WHERE job_id = ? AND status = 'planned'", actor.userId, ctx.now(), id);
        ctx.db.run("UPDATE jobs SET result = 'not_moved' WHERE id = ?", id);
      } else {
        if (i.from !== 'moving') throw badRequest('Phải chở xong mới chờ bàn giao; báo khách thôi chuyển nếu khách không chuyển');
        const pending = ctx.db.get<Row>("SELECT COUNT(*) AS n FROM job_lines WHERE job_id = ? AND state = 'pending'", id)!.n as number;
        if (pending) throw badRequest('Còn hạng mục chờ khách duyệt');
        // BR-39: mọi món phải giao đủ, hoặc đã ghi mất
        const left = undelivered(ctx, id);
        if (left.length) throw conflict('ITEMS_NOT_DELIVERED', `Chưa giao đủ: ${left.map((x) => `${x.name} (${x.delivered + x.lost}/${x.qty})`).join(', ')}`);
        ctx.db.run("UPDATE jobs SET result = 'moved' WHERE id = ?", id);
      }
    }
    if (i.from === 'ready') ctx.db.run('UPDATE jobs SET result = NULL WHERE id = ?', id);
    setStatus(ctx, actor, job, i.to, 'status', i.note, i.notRepaired ? { notMoved: true } : undefined);
  });
  ctx.notify('jobs', 'schedule');
  return jobDto(ctx, id);
}

// ---------- báo giá (BR-08)
export function quote(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof QuoteInput>): JobDto {
  requirePerm(actor, 'job.work');
  const canPrice = roleCan(actor.role, 'job.price');
  ctx.db.tx(() => {
    const job = load(ctx, id);
    expectStatus(job, i.from);
    if (!QUOTABLE.includes(job.status)) throw badRequest(`Không lập báo giá ở trạng thái ${JOB_STATUS_LABELS[job.status as JobStatus]}`);
    const now = ctx.now();
    const round = (job.quote_round as number) + (i.lines.length ? 1 : 0);
    const priced = i.lines.map((l, k) => {
      let name = l.name;
      let catalogPrice: number | null = null;
      if (l.kind === 'part') {
        if (!l.partId) throw badRequest('Chọn vật tư từ kho');
        const p = ctx.db.get<Row>('SELECT * FROM parts WHERE id = ?', l.partId);
        if (!p) throw notFound('Vật tư');
        if (!p.active) throw badRequest(`Vật tư ${p.name} đã ngừng dùng`);
        name = p.name;
        catalogPrice = p.price;
      } else if (l.serviceId) {
        const sv = ctx.db.get<Row>('SELECT * FROM services WHERE id = ?', l.serviceId);
        if (!sv) throw notFound('Dịch vụ');
        if (!sv.active) throw badRequest(`Dịch vụ ${sv.name} đã ngừng`);
        name = l.name || sv.name;
        catalogPrice = sv.price;
      } else {
        if (!name) throw badRequest('Nhập tên dịch vụ');
        if (l.price === undefined) throw badRequest(`Nhập giá cho ${name}`);
      }
      const price = l.price ?? catalogPrice ?? 0;
      if (catalogPrice !== null && price !== catalogPrice && !canPrice) throw forbidden('Bạn không có quyền sửa giá trên báo giá');
      let staffId: string | null = null;
      if (l.kind === 'labor') {
        staffId = l.staffId ?? job.tech_staff_id ?? null;
        if (staffId) techStaff(ctx, staffId);
      }
      return { ...l, name, price, amount: price * l.qty, staffId, sort: k };
    });
    const fee = i.inspectionFee ?? (job.inspection_fee as number);
    const discount = i.discount ?? (job.discount as number);
    const discountReason = i.discountReason ?? (job.discount_reason as string);
    const approved = money(ctx, id).approved;
    const newTotal = approved + priced.reduce((a, x) => a + x.amount, 0);
    if ((discount !== job.discount || fee !== job.inspection_fee) && !canPrice) throw forbidden('Bạn không có quyền giảm giá hoặc đổi phí khảo sát');
    if (discount > 0 && !discountReason) throw badRequest('Nhập lý do giảm giá');
    if (discount > newTotal) throw badRequest('Giảm giá lớn hơn tiền báo giá');
    // Dòng chờ duyệt cũ được thay bằng báo giá mới; dòng đã duyệt / từ chối giữ nguyên
    ctx.db.run("DELETE FROM job_lines WHERE job_id = ? AND state = 'pending'", id);
    for (const l of priced) {
      ctx.db.run(
        `INSERT INTO job_lines(id, job_id, kind, part_id, service_id, name, qty, price, amount, state, round, staff_id, sort, created_at)
         VALUES (?,?,?,?,?,?,?,?,?,'pending',?,?,?,?)`,
        uuidv7(),
        id,
        l.kind,
        l.kind === 'part' ? l.partId : null,
        l.kind === 'labor' ? l.serviceId : null,
        l.name,
        l.qty,
        l.price,
        l.amount,
        round,
        l.staffId,
        l.sort,
        now,
      );
    }
    ctx.db.run(
      'UPDATE jobs SET diagnosis = ?, quote_round = ?, inspection_fee = ?, discount = ?, discount_reason = ?, updated_by = ?, updated_at = ? WHERE id = ?',
      i.diagnosis,
      round,
      fee,
      discount,
      discountReason,
      actor.userId,
      now,
      id,
    );
    const note = priced.length ? `Báo giá lần ${round}: ${priced.reduce((a, x) => a + x.amount, 0).toLocaleString('vi-VN')} đ` : 'Cập nhật kết quả khảo sát';
    if (priced.length && job.status !== 'quoted') setStatus(ctx, actor, job, 'quoted', 'quote', note, { lines: priced.length });
    else event(ctx, actor, id, 'quote', job.status, job.status, note);
    if (discount !== job.discount) ctx.audit(actor, 'job.discount', 'job', id, { before: job.discount, after: discount, reason: discountReason });
  });
  ctx.notify('jobs');
  return jobDto(ctx, id);
}

/** Đơn đã có chuyến chở bắt đầu thì đang chuyển, chưa thì đã chốt chờ chuyển. */
function afterApproval(ctx: AppContext, jobId: string): JobStatus {
  return ctx.db.get("SELECT 1 FROM visits WHERE job_id = ? AND kind = 'move' AND status IN ('in_progress','done')", jobId) ? 'moving' : 'booked';
}

/** BR-09, BR-10: khách duyệt từng hạng mục. Duyệt xong là đơn đã chốt, được xếp chuyến chở. */
export function approve(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof ApproveInput>): JobDto {
  requirePerm(actor, 'job.approve');
  ctx.db.tx(() => {
    const job = load(ctx, id);
    expectStatus(job, 'quoted');
    const pending = ctx.db.all<Row>("SELECT id FROM job_lines WHERE job_id = ? AND state = 'pending'", id).map((r) => r.id as string);
    const decided = new Set([...i.approve, ...i.decline]);
    if (i.approve.some((x) => i.decline.includes(x))) throw badRequest('Một hạng mục không thể vừa duyệt vừa từ chối');
    for (const x of decided) if (!pending.includes(x)) throw notFound('Hạng mục chờ duyệt');
    if (pending.some((x) => !decided.has(x))) throw badRequest('Ghi nhận duyệt hoặc từ chối cho mọi hạng mục');
    const now = ctx.now();
    for (const x of i.approve) ctx.db.run("UPDATE job_lines SET state = 'approved', decided_by = ?, decided_at = ? WHERE id = ?", actor.userId, now, x);
    for (const x of i.decline) ctx.db.run("UPDATE job_lines SET state = 'declined', decided_by = ?, decided_at = ? WHERE id = ?", actor.userId, now, x);
    const m = money(ctx, id);
    if (job.discount > m.approved) ctx.db.run('UPDATE jobs SET discount = ? WHERE id = ?', m.approved, id);
    const meta = { channel: i.channel, approved: i.approve.length, declined: i.decline.length };
    const note = i.note || `Duyệt ${i.approve.length}, từ chối ${i.decline.length}`;
    if (!i.approve.length && !ctx.db.get("SELECT 1 FROM job_lines WHERE job_id = ? AND state = 'approved' LIMIT 1", id)) {
      // Khách từ chối toàn bộ: không chuyển, chờ bàn giao, thu phí khảo sát
      ctx.db.run("UPDATE jobs SET result = 'not_moved' WHERE id = ?", id);
      ctx.db.run("UPDATE visits SET status = 'cancelled', cancel_reason = 'Khách thôi chuyển', updated_by = ?, updated_at = ? WHERE job_id = ? AND status = 'planned'", actor.userId, now, id);
      setStatus(ctx, actor, job, 'ready', 'approve', note, meta);
    } else setStatus(ctx, actor, job, afterApproval(ctx, id), 'approve', note, meta);
  });
  ctx.notify('jobs', 'schedule');
  return jobDto(ctx, id);
}

// ---------- trưởng đội (BR-14)
export function assign(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof AssignInput>): JobDto {
  requirePerm(actor, 'job.assign');
  const s = techStaff(ctx, i.techStaffId);
  ctx.db.tx(() => {
    const job = load(ctx, id);
    assertNotFinal(job);
    if (job.tech_staff_id === i.techStaffId) return;
    ctx.db.run('UPDATE jobs SET tech_staff_id = ?, updated_by = ?, updated_at = ? WHERE id = ?', i.techStaffId, actor.userId, ctx.now(), id);
    // Dòng dịch vụ của trưởng đội cũ (chưa bàn giao) chuyển sang trưởng đội mới
    if (job.tech_staff_id)
      ctx.db.run("UPDATE job_lines SET staff_id = ? WHERE job_id = ? AND kind = 'labor' AND staff_id = ? AND state <> 'declined'", i.techStaffId, id, job.tech_staff_id);
    else ctx.db.run("UPDATE job_lines SET staff_id = ? WHERE job_id = ? AND kind = 'labor' AND staff_id IS NULL", i.techStaffId, id);
    event(ctx, actor, id, 'assign', null, null, i.note || s.name, { from: job.tech_staff_id, to: i.techStaffId });
  });
  ctx.notify('jobs');
  return jobDto(ctx, id);
}

// ---------- vật tư đóng gói theo đơn (BR-11, BR-12)
export function issuePart(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof IssuePartInput>): JobDto {
  requirePerm(actor, 'part.issue');
  if (ctx.db.get('SELECT 1 FROM stock_moves WHERE client_key = ?', i.clientKey)) return jobDto(ctx, id);
  ctx.db.tx(() => {
    const job = load(ctx, id);
    assertNotFinal(job);
    if (!['booked', 'moving', 'ready'].includes(job.status)) throw badRequest('Chỉ xuất vật tư khi khách đã duyệt báo giá');
    const line = ctx.db.get<Row>('SELECT * FROM job_lines WHERE id = ? AND job_id = ?', i.lineId, id);
    if (!line || line.kind !== 'part') throw notFound('Dòng vật tư');
    if (line.state !== 'approved') throw badRequest('Hạng mục chưa được khách duyệt');
    if (line.issued_qty + i.qty > line.qty) throw badRequest(`Chỉ còn ${line.qty - line.issued_qty} cần xuất cho ${line.name}`);
    const p = ctx.db.get<Row>('SELECT * FROM parts WHERE id = ?', line.part_id)!;
    if (p.stock < i.qty) throw conflict('OUT_OF_STOCK', `Không đủ tồn kho ${p.name}: còn ${p.stock}`);
    const now = ctx.now();
    ctx.db.run('UPDATE parts SET stock = stock - ?, updated_at = ? WHERE id = ?', i.qty, now, p.id);
    ctx.db.run('UPDATE job_lines SET issued_qty = issued_qty + ?, cost = cost + ? WHERE id = ?', i.qty, i.qty * p.cost, line.id);
    ctx.db.run(
      "INSERT INTO stock_moves(id, part_id, kind, qty, unit_cost, job_id, line_id, note, client_key, created_by, created_at) VALUES (?,?,'issue',?,?,?,?,?,?,?,?)",
      uuidv7(),
      p.id,
      -i.qty,
      p.cost,
      id,
      line.id,
      job.code,
      i.clientKey,
      actor.userId,
      now,
    );
    event(ctx, actor, id, 'issue', null, null, `${p.name} × ${i.qty}`, { partId: p.id, qty: i.qty, cost: p.cost });
  });
  ctx.notify('jobs', 'stock');
  return jobDto(ctx, id);
}

/** Hoàn kho phần vật tư đã xuất của một dòng (thùng carton dùng không hết, khách thôi chuyển) (BR-12). */
function returnLine(ctx: AppContext, actor: Actor, job: Row, line: Row, qty: number, reason: string): void {
  const p = ctx.db.get<Row>('SELECT * FROM parts WHERE id = ?', line.part_id)!;
  const back = Math.round((line.cost * qty) / line.issued_qty);
  const unit = Math.round(back / qty);
  const now = ctx.now();
  ctx.db.run('UPDATE parts SET stock = stock + ?, cost = ?, updated_at = ? WHERE id = ?', qty, movingAverageCost(p.stock, p.cost, qty, unit), now, p.id);
  ctx.db.run('UPDATE job_lines SET issued_qty = issued_qty - ?, cost = cost - ? WHERE id = ?', qty, back, line.id);
  ctx.db.run(
    "INSERT INTO stock_moves(id, part_id, kind, qty, unit_cost, job_id, line_id, note, created_by, created_at) VALUES (?,?,'return',?,?,?,?,?,?,?)",
    uuidv7(),
    p.id,
    qty,
    unit,
    job.id,
    line.id,
    `${job.code}: ${reason}`,
    actor.userId,
    now,
  );
  event(ctx, actor, job.id, 'return', null, null, `${p.name} × ${qty}: ${reason}`, { partId: p.id, qty });
}

export function returnPart(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof ReturnPartInput>): JobDto {
  requirePerm(actor, 'part.issue');
  ctx.db.tx(() => {
    const job = load(ctx, id);
    assertNotFinal(job);
    const line = ctx.db.get<Row>('SELECT * FROM job_lines WHERE id = ? AND job_id = ?', i.lineId, id);
    if (!line || line.kind !== 'part') throw notFound('Dòng vật tư');
    if (i.qty > line.issued_qty) throw badRequest(`Dòng này mới xuất ${line.issued_qty}`);
    returnLine(ctx, actor, job, line, i.qty, i.reason);
  });
  ctx.notify('jobs', 'stock');
  return jobDto(ctx, id);
}

// ---------- tiền (BR-16, BR-17, BR-18)
/** BR-33: tiền mặt tài xế / trưởng đội thu tại nơi giao ghi tên người thu; chỉ vào quỹ khi đối soát. */
function collector(ctx: AppContext, method: string, staffId: string | null): string | null {
  if (!staffId) return null;
  if (method !== 'cash') throw badRequest('Chỉ tiền mặt mới ghi người thu hộ');
  techStaff(ctx, staffId);
  return staffId;
}

export function addPayment(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof PaymentInput>): JobDto {
  requirePerm(actor, 'job.accept');
  if (ctx.db.get('SELECT 1 FROM job_payments WHERE client_key = ?', i.clientKey)) return jobDto(ctx, id);
  ctx.db.tx(() => {
    const job = load(ctx, id);
    assertNotFinal(job);
    const m = money(ctx, id);
    if (m.approved > 0 && m.paid + i.amount > dueOf(ctx, job)) throw badRequest('Tiền thu vượt số phải trả');
    const day = shopDay(ctx);
    ctx.db.run(
      "INSERT INTO job_payments(id, job_id, kind, method, amount, note, day, collector_staff_id, client_key, created_by, created_at) VALUES (?,?,'deposit',?,?,?,?,?,?,?,?)",
      uuidv7(),
      id,
      i.method,
      i.amount,
      i.note,
      day,
      collector(ctx, i.method, i.collectorStaffId),
      i.clientKey,
      actor.userId,
      ctx.now(),
    );
    event(ctx, actor, id, 'payment', null, null, i.note || 'Thu cọc, thu trước', { amount: i.amount, method: i.method, collector: i.collectorStaffId });
  });
  ctx.notify('jobs');
  return jobDto(ctx, id);
}

/** Hoàn tiền: chứng từ điều chỉnh liên kết đơn, cả với đơn đã bàn giao (BR-18). */
export function refund(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof RefundInput>): JobDto {
  requirePerm(actor, 'job.cancel');
  if (ctx.db.get('SELECT 1 FROM job_payments WHERE client_key = ?', i.clientKey)) return jobDto(ctx, id);
  ctx.db.tx(() => {
    const job = load(ctx, id);
    if (job.status === 'cancelled') throw conflict('CANCELLED', 'Đơn đã hủy');
    const day = shopDay(ctx);
    assertOpen(ctx, day);
    if (i.amount > money(ctx, id).paid) throw badRequest('Số tiền hoàn lớn hơn số khách đã trả');
    insertRefund(ctx, actor, id, i.method, i.amount, i.reason, day, i.clientKey);
    ctx.audit(actor, 'job.refund', 'job', id, { amount: i.amount, reason: i.reason });
  });
  ctx.notify('jobs');
  return jobDto(ctx, id);
}

export function insertRefund(ctx: AppContext, actor: Actor, jobId: string, method: string, amount: number, reason: string, day: string, key: string | null): void {
  ctx.db.run(
    "INSERT INTO job_payments(id, job_id, kind, method, amount, note, day, client_key, created_by, created_at) VALUES (?,?,'refund',?,?,?,?,?,?,?)",
    uuidv7(),
    jobId,
    method,
    amount,
    reason,
    day,
    key,
    actor.userId,
    ctx.now(),
  );
  event(ctx, actor, jobId, 'refund', null, null, reason, { amount, method });
}

/** BR-16: bàn giao có tên người nhận phía khách, thu đủ (hoặc hoàn phần bồi thường / trả thừa), chốt hoa hồng. */
export function accept(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof AcceptInput>): JobDto {
  requirePerm(actor, 'job.accept');
  if (ctx.db.get("SELECT 1 FROM job_events WHERE job_id = ? AND kind = 'accept' AND json_extract(meta_json, '$.clientKey') = ?", id, i.clientKey)) return jobDto(ctx, id);
  ctx.db.tx(() => {
    const job = load(ctx, id);
    expectStatus(job, 'ready');
    // BR-34: giờ công chốt khi check-out, nên chuyến đang chạy phải check-out trước
    if (ctx.db.get("SELECT 1 FROM visits WHERE job_id = ? AND status = 'in_progress'", id)) throw conflict('VISIT_OPEN', 'Còn chuyến đang chạy, check-out trước');
    // BR-40: yêu cầu bồi thường phải được quyết định trước khi chốt tiền
    if (ctx.db.get("SELECT 1 FROM claims WHERE job_id = ? AND state = 'open'", id)) throw conflict('CLAIM_OPEN', 'Còn yêu cầu bồi thường chưa xử lý');
    const now = ctx.now();
    const day = shopDay(ctx, now);
    assertOpen(ctx, day);
    const m = money(ctx, id);
    const due = jobDue(m.approved, job.discount, job.inspection_fee, m.compensation);
    const balance = due - m.paid;
    const paying = i.payments.reduce((a, p) => a + p.amount, 0);
    if (paying !== Math.max(balance, 0)) throw badRequest(`Tiền thu phải bằng số còn phải trả: ${Math.max(balance, 0).toLocaleString('vi-VN')} đ`);
    for (const p of i.payments.filter((x) => x.amount > 0))
      ctx.db.run(
        "INSERT INTO job_payments(id, job_id, kind, method, amount, note, day, collector_staff_id, created_by, created_at) VALUES (?,?,'payment',?,?,'Thu khi bàn giao',?,?,?,?)",
        uuidv7(),
        id,
        p.method,
        p.amount,
        day,
        collector(ctx, p.method, p.collectorStaffId),
        actor.userId,
        now,
      );
    if (balance < 0) insertRefund(ctx, actor, id, i.refundMethod, -balance, m.compensation > 0 ? 'Hoàn tiền bồi thường, trả thừa khi bàn giao' : 'Trả lại tiền thừa khi bàn giao', day, null);
    // Chốt giảm giá, hoa hồng từng dòng đã duyệt
    const lines = ctx.db.all<Row>("SELECT * FROM job_lines WHERE job_id = ? AND state = 'approved' ORDER BY round, sort", id);
    const shares = splitDiscount(
      lines.map((l) => l.amount as number),
      job.discount,
    );
    lines.forEach((l, k) => {
      let commission = 0;
      if (l.kind === 'labor' && l.staff_id) {
        const rate = l.service_id
          ? (ctx.db.get<Row>('SELECT kind, value FROM staff_service_rates WHERE staff_id = ? AND service_id = ?', l.staff_id, l.service_id) ??
            ctx.db.get<Row>('SELECT commission_kind AS kind, commission_value AS value FROM services WHERE id = ?', l.service_id))
          : null;
        if (rate) commission = lineCommission(rate.kind, rate.value, l.amount - shares[k]!, l.qty);
      }
      ctx.db.run('UPDATE job_lines SET discount_share = ?, commission = ? WHERE id = ?', shares[k]!, commission, l.id);
    });
    // Chuyến đã xếp mà không cần nữa thì hủy theo đơn
    ctx.db.run("UPDATE visits SET status = 'cancelled', cancel_reason = 'Đơn đã bàn giao', updated_by = ?, updated_at = ? WHERE job_id = ? AND status = 'planned'", actor.userId, now, id);
    ctx.db.run(
      `UPDATE jobs SET status = 'done', status_at = ?, due = ?, done_at = ?, done_day = ?, done_by = ?, signer_name = ?, signer_phone = ?, updated_by = ?, updated_at = ? WHERE id = ?`,
      now,
      due,
      now,
      day,
      actor.userId,
      i.signerName,
      i.signerPhone,
      actor.userId,
      now,
      id,
    );
    event(ctx, actor, id, 'accept', 'ready', 'done', i.note || `Người nhận bàn giao: ${i.signerName}`, { clientKey: i.clientKey, due, paid: m.paid + paying });
    ctx.audit(actor, 'job.accept', 'job', id, { due });
  });
  ctx.notify('jobs', 'schedule');
  return jobDto(ctx, id);
}

/** BR-20, BR-12, BR-17: hủy đơn trước khi bàn giao, hủy chuyến, tự hoàn vật tư, hoàn tiền đã thu. */
export function cancelJob(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof JobCancelInput>): JobDto {
  requirePerm(actor, 'job.cancel');
  ctx.db.tx(() => {
    const job = load(ctx, id);
    assertNotFinal(job);
    if (ctx.db.get("SELECT 1 FROM visits WHERE job_id = ? AND status = 'in_progress'", id)) throw conflict('VISIT_OPEN', 'Còn chuyến đang chạy, check-out trước khi hủy đơn');
    if (ctx.db.get('SELECT 1 FROM job_payments WHERE job_id = ? AND collector_staff_id IS NOT NULL AND remit_id IS NULL LIMIT 1', id))
      throw conflict('COD_HELD', 'Tài xế chưa nộp tiền thu hộ của đơn này, đối soát trước khi hủy');
    // Đồ đã bốc lên xe mà chưa giao thì không hủy được (phải giao hoặc trả lại khách trước)
    if (itemsOf(ctx, id).some((x) => x.loaded > x.delivered + x.lost)) throw conflict('ITEMS_ON_TRUCK', 'Còn đồ trên xe chưa giao, giao xong hoặc trả lại khách trước khi hủy');
    ctx.db.run("UPDATE visits SET status = 'cancelled', cancel_reason = ?, updated_by = ?, updated_at = ? WHERE job_id = ? AND status = 'planned'", `Hủy đơn: ${i.reason}`, actor.userId, ctx.now(), id);
    for (const l of ctx.db.all<Row>('SELECT * FROM job_lines WHERE job_id = ? AND issued_qty > 0', id)) returnLine(ctx, actor, job, l, l.issued_qty, 'Hủy đơn');
    const paid = money(ctx, id).paid;
    if (paid > 0) {
      const day = shopDay(ctx);
      assertOpen(ctx, day);
      insertRefund(ctx, actor, id, i.refundMethod, paid, `Hủy đơn: ${i.reason}`, day, null);
    }
    const now = ctx.now();
    ctx.db.run(
      "UPDATE jobs SET status = 'cancelled', status_at = ?, cancelled_by = ?, cancelled_at = ?, cancel_reason = ?, updated_by = ?, updated_at = ? WHERE id = ?",
      now,
      actor.userId,
      now,
      i.reason,
      actor.userId,
      now,
      id,
    );
    event(ctx, actor, id, 'cancel', job.status, 'cancelled', i.reason, { refunded: paid });
    ctx.audit(actor, 'job.cancel', 'job', id, { reason: i.reason, refunded: paid });
  });
  ctx.notify('jobs', 'stock', 'schedule');
  return jobDto(ctx, id);
}

export function addNote(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof NoteInput>): JobDto {
  requirePerm(actor, 'job.view');
  load(ctx, id);
  ctx.db.tx(() => event(ctx, actor, id, 'note', null, null, i.note));
  ctx.notify('jobs');
  return jobDto(ctx, id);
}

// ---------- ảnh khảo sát, bốc xếp, giao, hỏng (BR-05)
export function addPhoto(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof PhotoInput>): JobDto {
  requirePerm(actor, 'job.view');
  const job = load(ctx, id);
  if (job.status === 'cancelled') throw conflict('CANCELLED', 'Đơn đã hủy');
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(i.dataUrl);
  if (!m) throw badRequest('Ảnh phải là JPEG, PNG hoặc WebP');
  const buf = Buffer.from(m[2]!, 'base64');
  if (buf.length > MAX_PHOTO_BYTES) throw badRequest('Ảnh quá lớn');
  if (i.visitId && !ctx.db.get('SELECT 1 FROM visits WHERE id = ? AND job_id = ?', i.visitId, id)) throw notFound('Chuyến');
  const n = ctx.db.get<Row>('SELECT COUNT(*) AS n FROM job_photos WHERE job_id = ?', id)!.n as number;
  if (n >= MAX_PHOTOS) throw badRequest(`Mỗi đơn tối đa ${MAX_PHOTOS} ảnh`);
  ctx.db.tx(() => {
    ctx.db.run(
      'INSERT INTO job_photos(id, job_id, visit_id, kind, mime, data, caption, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?)',
      uuidv7(),
      id,
      i.visitId,
      i.kind,
      m[1]!,
      buf,
      i.caption,
      actor.userId,
      ctx.now(),
    );
    event(ctx, actor, id, 'photo', null, null, i.caption);
  });
  ctx.notify('jobs');
  return jobDto(ctx, id);
}

export function getPhoto(ctx: AppContext, actor: Actor, jobId: string, photoId: string): { mime: string; data: Buffer } {
  requirePerm(actor, 'job.view');
  const r = ctx.db.get<Row>('SELECT mime, data FROM job_photos WHERE id = ? AND job_id = ?', photoId, jobId);
  if (!r) throw notFound('Ảnh');
  return { mime: r.mime, data: Buffer.from(r.data as Uint8Array) };
}

/** Đơn của một khách (lịch sử chuyển nhà). */
export function jobsOfCustomer(ctx: AppContext, customerId: string): JobListItemDto[] {
  return ctx.db.all<Row>(`${LIST_SQL} WHERE j.customer_id = ? ORDER BY j.created_at DESC LIMIT 100`, customerId).map((r) => listItem(ctx, r));
}

export { isFinal };
