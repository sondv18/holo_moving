// SPDX-License-Identifier: GPL-3.0-or-later
// Nghiệp vụ riêng của chuyển nhà trên một đơn (docs/02-dac-ta.md mục 2.4–2.6):
// danh sách đồ (BR-38), phát sinh chờ / đường xa / tầng (BR-37), hỏng / mất và bồi thường (BR-40).
// Kiểm đếm theo chuyến và chi phí chuyến ở dispatch.ts.
import type { z } from 'zod';
import {
  APPROVAL_CHANNEL_LABELS,
  CLAIM_KIND_LABELS,
  JOB_STATUS_LABELS,
  SURCHARGEABLE,
  SURCHARGE_KIND_LABELS,
  SURCHARGE_UNIT,
  roleCan,
  type ClaimDecideInput,
  type ClaimInput,
  type ItemsSaveInput,
  type JobDto,
  type JobStatus,
  type SurchargeInput,
} from '@moving/shared';
import type { Actor, AppContext } from '../core/context.ts';
import type { Row } from '../db/database.ts';
import { badRequest, conflict, forbidden, notFound } from '../core/errors.ts';
import { uuidv7 } from '../core/ids.ts';
import { requirePerm } from './perm.ts';
import { shopDay } from './shop.ts';
import { assertOpen } from './payroll.ts';
import { assertNotFinal, event, insertItem, insertRefund, itemsOf, jobDto, load, money, techStaff } from './jobs.ts';

/** Trước khi khách duyệt báo giá, sửa danh sách đồ không cần lý do. */
const EARLY: JobStatus[] = ['new', 'scheduled', 'surveying', 'quoted'];

// ---------- danh sách đồ (BR-38)
/**
 * Thay danh sách đồ của đơn: dòng có id được sửa, dòng không id được thêm, dòng không còn trong danh sách bị xóa.
 * Món đã bốc lên xe không xóa được và không giảm số lượng dưới số đã bốc. Đơn đã chốt thì bắt buộc lý do.
 */
export function saveItems(ctx: AppContext, actor: Actor, jobId: string, i: z.infer<typeof ItemsSaveInput>): JobDto {
  requirePerm(actor, 'job.create');
  ctx.db.tx(() => {
    const job = load(ctx, jobId);
    assertNotFinal(job);
    if (!EARLY.includes(job.status) && !i.reason) throw badRequest('Đơn đã chốt, nhập lý do sửa danh sách đồ');
    const cur = new Map(itemsOf(ctx, jobId).map((x) => [x.id, x]));
    const keep = new Set(i.items.filter((x) => x.id).map((x) => x.id!));
    for (const x of keep) if (!cur.has(x)) throw notFound('Món đồ');
    for (const [id, x] of cur) {
      if (keep.has(id)) continue;
      if (x.loaded > 0 || ctx.db.get("SELECT 1 FROM claims WHERE item_id = ? AND state <> 'rejected'", id)) throw badRequest(`${x.name} đã bốc lên xe hoặc có yêu cầu bồi thường, không xóa được`);
      ctx.db.run('DELETE FROM trip_items WHERE item_id = ?', id);
      ctx.db.run('DELETE FROM job_items WHERE id = ?', id);
    }
    i.items.forEach((it, k) => {
      if (!it.id) return void insertItem(ctx, jobId, it, k);
      const old = cur.get(it.id)!;
      if (it.qty < old.loaded) throw badRequest(`${old.name} đã bốc ${old.loaded}, không giảm số lượng dưới số này`);
      ctx.db.run(
        'UPDATE job_items SET name=?, room=?, qty=?, volume_l=?, fragile=?, disassembly=?, declared_value=?, note=?, sort=? WHERE id=?',
        it.name,
        it.room,
        it.qty,
        it.volumeL,
        it.fragile ? 1 : 0,
        it.disassembly ? 1 : 0,
        it.declaredValue,
        it.note,
        k,
        it.id,
      );
    });
    const volume = i.items.reduce((a, x) => a + x.qty * x.volumeL, 0);
    event(ctx, actor, jobId, 'items', null, null, i.reason || `Danh sách đồ: ${i.items.length} dòng`, { before: [...cur.values()].map((x) => ({ name: x.name, qty: x.qty })), volume });
    if (i.reason) ctx.audit(actor, 'job.items', 'job', jobId, { reason: i.reason, count: i.items.length });
  });
  ctx.notify('jobs');
  return jobDto(ctx, jobId);
}

// ---------- phát sinh (BR-37)
/**
 * Ghi phát sinh khi đang chuyển (chờ lâu, đường xa hơn dự kiến, phải khiêng bộ thêm tầng…): khách đồng ý ngay tại chỗ
 * nên dòng được DUYỆT luôn (ghi kênh xác nhận và lý do), không đưa đơn về Chờ khách duyệt.
 */
export function addSurcharge(ctx: AppContext, actor: Actor, jobId: string, i: z.infer<typeof SurchargeInput>): JobDto {
  requirePerm(actor, 'job.approve');
  if (ctx.db.get("SELECT 1 FROM job_events WHERE job_id = ? AND kind = 'surcharge' AND json_extract(meta_json, '$.clientKey') = ?", jobId, i.clientKey)) return jobDto(ctx, jobId);
  ctx.db.tx(() => {
    const job = load(ctx, jobId);
    if (!SURCHARGEABLE.includes(job.status)) throw badRequest(`Không ghi phát sinh ở trạng thái ${JOB_STATUS_LABELS[job.status as JobStatus]}`);
    if (i.visitId && !ctx.db.get('SELECT 1 FROM visits WHERE id = ? AND job_id = ?', i.visitId, jobId)) throw notFound('Chuyến');
    const unit = SURCHARGE_UNIT[i.kind];
    const sv = i.serviceId
      ? ctx.db.get<Row>('SELECT * FROM services WHERE id = ? AND active = 1', i.serviceId)
      : unit
        ? ctx.db.get<Row>('SELECT * FROM services WHERE unit = ? AND active = 1 ORDER BY sort, name LIMIT 1', unit)
        : undefined;
    if (i.serviceId && !sv) throw notFound('Dịch vụ');
    if (!sv && i.price === undefined) throw badRequest('Nhập đơn giá phát sinh (chưa có dịch vụ đúng loại trong bảng giá)');
    const price = i.price ?? (sv!.price as number);
    if (sv && price !== sv.price && !roleCan(actor.role, 'job.price')) throw forbidden('Bạn không có quyền sửa giá phát sinh');
    const name = i.name || (sv?.name as string) || SURCHARGE_KIND_LABELS[i.kind];
    const now = ctx.now();
    ctx.db.run(
      `INSERT INTO job_lines(id, job_id, kind, service_id, name, qty, price, amount, state, round, staff_id, surcharge, decided_by, decided_at, sort, created_at)
       VALUES (?,?,'labor',?,?,?,?,?,'approved',?,?,1,?,?,?,?)`,
      uuidv7(),
      jobId,
      (sv?.id as string) ?? null,
      name,
      i.qty,
      price,
      price * i.qty,
      Math.max(1, job.quote_round as number),
      job.tech_staff_id ?? null,
      actor.userId,
      now,
      1000,
      now,
    );
    event(ctx, actor, jobId, 'surcharge', null, null, `${SURCHARGE_KIND_LABELS[i.kind]}: ${name} × ${i.qty} = ${(price * i.qty).toLocaleString('vi-VN')} đ (${APPROVAL_CHANNEL_LABELS[i.channel]}). ${i.reason}`, {
      clientKey: i.clientKey,
      kind: i.kind,
      amount: price * i.qty,
      visitId: i.visitId,
      channel: i.channel,
    });
    ctx.audit(actor, 'job.surcharge', 'job', jobId, { kind: i.kind, qty: i.qty, price, reason: i.reason });
  });
  ctx.notify('jobs');
  return jobDto(ctx, jobId);
}

// ---------- hỏng, mất, bồi thường (BR-40)
export function addClaim(ctx: AppContext, actor: Actor, jobId: string, i: z.infer<typeof ClaimInput>): JobDto {
  requirePerm(actor, 'job.work');
  if (ctx.db.get('SELECT 1 FROM claims WHERE client_key = ?', i.clientKey)) return jobDto(ctx, jobId);
  ctx.db.tx(() => {
    const job = load(ctx, jobId);
    if (job.status === 'cancelled') throw conflict('CANCELLED', 'Đơn đã hủy');
    if (i.visitId && !ctx.db.get('SELECT 1 FROM visits WHERE id = ? AND job_id = ?', i.visitId, jobId)) throw notFound('Chuyến');
    insertClaim(ctx, actor, jobId, i);
  });
  ctx.notify('jobs');
  return jobDto(ctx, jobId);
}

/** Ghi một yêu cầu bồi thường chờ xử lý (dùng cả khi check-out giao thiếu, BR-39). */
export function insertClaim(ctx: AppContext, actor: Actor, jobId: string, i: z.infer<typeof ClaimInput>): void {
  let itemName = '';
  if (i.itemId) {
    const it = itemsOf(ctx, jobId).find((x) => x.id === i.itemId);
    if (!it) throw notFound('Món đồ');
    // Không ghi hỏng / mất nhiều hơn số món của dòng đồ
    if (it.damaged + it.lost + i.qty > it.qty) throw badRequest(`${it.name} chỉ có ${it.qty} món, đã ghi hỏng / mất ${it.damaged + it.lost}`);
    itemName = it.name;
  }
  ctx.db.run(
    'INSERT INTO claims(id, job_id, item_id, visit_id, kind, qty, description, requested, client_key, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
    uuidv7(),
    jobId,
    i.itemId,
    i.visitId,
    i.kind,
    i.qty,
    i.description,
    i.requested,
    i.clientKey,
    actor.userId,
    ctx.now(),
  );
  event(ctx, actor, jobId, 'claim', null, null, `${CLAIM_KIND_LABELS[i.kind]}${itemName ? ` ${itemName} × ${i.qty}` : ''}: ${i.description}`, { kind: i.kind, requested: i.requested });
}

/**
 * Quyết định bồi thường (quyền sửa giá, lý do bắt buộc). Chấp nhận: tiền bồi thường trừ vào tiền phải trả của đơn chưa bàn giao;
 * đơn đã bàn giao thì lập chứng từ hoàn tiền liên kết (BR-18). Có thể trừ vào tiền công người chịu trách nhiệm (khoản phạt).
 */
export function decideClaim(ctx: AppContext, actor: Actor, claimId: string, i: z.infer<typeof ClaimDecideInput>): JobDto {
  requirePerm(actor, 'job.price');
  const c = ctx.db.get<Row>('SELECT * FROM claims WHERE id = ?', claimId);
  if (!c) throw notFound('Yêu cầu bồi thường');
  ctx.db.tx(() => {
    const cur = ctx.db.get<Row>('SELECT state FROM claims WHERE id = ?', claimId)!;
    if (cur.state !== i.from) throw conflict('STALE', 'Yêu cầu này đã được xử lý, tải lại để xem');
    const job = load(ctx, c.job_id);
    if (job.status === 'cancelled') throw conflict('CANCELLED', 'Đơn đã hủy');
    const accepted = i.decision === 'accepted';
    const amount = accepted ? i.amount : 0;
    const deduct = accepted ? i.deductAmount : 0;
    if (deduct > 0 && !i.responsibleStaffId) throw badRequest('Chọn người chịu trách nhiệm để trừ tiền công');
    if (i.responsibleStaffId) techStaff(ctx, i.responsibleStaffId);
    const now = ctx.now();
    const day = shopDay(ctx, now);
    let payrollItemId: string | null = null;
    if (deduct > 0) {
      assertOpen(ctx, day);
      payrollItemId = uuidv7();
      ctx.db.run(
        "INSERT INTO payroll_items(id, staff_id, day, kind, amount, note, created_by, created_at) VALUES (?,?,?,'penalty',?,?,?,?)",
        payrollItemId,
        i.responsibleStaffId,
        day,
        deduct,
        `Bồi thường ${job.code}: ${i.reason}`,
        actor.userId,
        now,
      );
    }
    if (accepted && amount > 0 && job.status === 'done') {
      // Đơn đã chốt tiền: không sửa tiền của đơn, bồi thường bằng chứng từ hoàn tiền liên kết
      assertOpen(ctx, day);
      if (amount > money(ctx, job.id).paid) throw badRequest('Đơn đã bàn giao: tiền bồi thường không lớn hơn số khách đã trả, phần còn lại chi bằng phiếu chi');
      insertRefund(ctx, actor, job.id, i.refundMethod, amount, `Bồi thường: ${i.reason}`, day, `${claimId}:refund`);
    }
    ctx.db.run(
      'UPDATE claims SET state = ?, amount = ?, responsible_staff_id = ?, deduct_amount = ?, payroll_item_id = ?, reason = ?, decided_by = ?, decided_at = ? WHERE id = ?',
      i.decision,
      amount,
      i.responsibleStaffId,
      deduct,
      payrollItemId,
      i.reason,
      actor.userId,
      now,
      claimId,
    );
    event(ctx, actor, job.id, 'claim', null, null, `${accepted ? `Chấp nhận bồi thường ${amount.toLocaleString('vi-VN')} đ` : 'Từ chối bồi thường'}: ${i.reason}`, { claimId, amount, deduct });
    ctx.audit(actor, 'claim.decide', 'claim', claimId, { decision: i.decision, amount, deduct, staffId: i.responsibleStaffId, reason: i.reason });
  });
  ctx.notify('jobs');
  return jobDto(ctx, c.job_id);
}
