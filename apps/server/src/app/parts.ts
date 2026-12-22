// SPDX-License-Identifier: GPL-3.0-or-later
// Vật tư và kho (docs/02-dac-ta.md mục 4): nhập kho có giá vốn bình quân (BR-13), kiểm kê điều chỉnh có lý do,
// xuất / hoàn theo đơn nằm ở jobs.ts (BR-11, BR-12). Tồn kho không bao giờ âm.
import type { z } from 'zod';
import { movingAverageCost, type PartDto, type PartInput, type StockAdjustInput, type StockInInput, type StockMoveDto } from '@moving/shared';
import type { Actor, AppContext } from '../core/context.ts';
import type { Row } from '../db/database.ts';
import { badRequest, notFound } from '../core/errors.ts';
import { uuidv7 } from '../core/ids.ts';
import { requirePerm } from './perm.ts';

const SELECT = `SELECT p.*, COALESCE((SELECT SUM(l.qty - l.issued_qty) FROM job_lines l JOIN jobs j ON j.id = l.job_id
  WHERE l.part_id = p.id AND l.state = 'approved' AND j.status NOT IN ('delivered','cancelled')), 0) AS reserved FROM parts p`;

function dto(r: Row): PartDto {
  return {
    id: r.id,
    sku: r.sku,
    name: r.name,
    unit: r.unit,
    price: r.price,
    minStock: r.min_stock,
    active: !!r.active,
    stock: r.stock,
    cost: r.cost,
    reserved: r.reserved ?? 0,
  };
}

/** Ai đăng nhập cũng xem được (để báo giá); giá vốn chỉ trả cho người quản kho. */
export function listParts(ctx: AppContext, actor: Actor): PartDto[] {
  const showCost = actor.role === 'owner' || actor.role === 'manager' || actor.role === 'storekeeper';
  return ctx.db.all<Row>(`${SELECT} ORDER BY p.active DESC, p.name COLLATE NOCASE`).map((r) => ({ ...dto(r), cost: showCost ? r.cost : 0 }));
}

export function savePart(ctx: AppContext, actor: Actor, id: string | null, i: z.infer<typeof PartInput>): PartDto {
  requirePerm(actor, 'stock.manage');
  if (i.sku && ctx.db.get('SELECT 1 FROM parts WHERE sku = ? AND id <> ?', i.sku, id ?? '')) throw badRequest('Mã vật tư đã có');
  const now = ctx.now();
  const pid = id ?? uuidv7();
  ctx.db.tx(() => {
    if (id) {
      const r = ctx.db.run(
        'UPDATE parts SET sku=?, name=?, unit=?, price=?, min_stock=?, active=?, updated_at=? WHERE id=?',
        i.sku,
        i.name,
        i.unit,
        i.price,
        i.minStock,
        i.active ? 1 : 0,
        now,
        id,
      );
      if (!r.changes) throw notFound('Vật tư');
    } else {
      ctx.db.run(
        'INSERT INTO parts(id, sku, name, unit, price, min_stock, active, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?)',
        pid,
        i.sku,
        i.name,
        i.unit,
        i.price,
        i.minStock,
        i.active ? 1 : 0,
        now,
        now,
      );
    }
    ctx.audit(actor, id ? 'part.update' : 'part.create', 'part', pid, i);
  });
  ctx.notify('stock');
  return dto(ctx.db.get<Row>(`${SELECT} WHERE p.id = ?`, pid)!);
}

/** BR-13: nhập kho, giá vốn bình quân gia quyền. Gửi lại cùng clientKey không nhập hai lần (BR-03). */
export function stockIn(ctx: AppContext, actor: Actor, i: z.infer<typeof StockInInput>): PartDto {
  requirePerm(actor, 'stock.manage');
  if (!ctx.db.get('SELECT 1 FROM stock_moves WHERE client_key = ?', i.clientKey)) {
    ctx.db.tx(() => {
      const p = ctx.db.get<Row>('SELECT * FROM parts WHERE id = ?', i.partId);
      if (!p) throw notFound('Vật tư');
      const now = ctx.now();
      ctx.db.run('UPDATE parts SET stock = stock + ?, cost = ?, updated_at = ? WHERE id = ?', i.qty, movingAverageCost(p.stock, p.cost, i.qty, i.unitCost), now, p.id);
      ctx.db.run(
        "INSERT INTO stock_moves(id, part_id, kind, qty, unit_cost, supplier, note, client_key, created_by, created_at) VALUES (?,?,'in',?,?,?,?,?,?,?)",
        uuidv7(),
        p.id,
        i.qty,
        i.unitCost,
        i.supplier,
        i.note,
        i.clientKey,
        actor.userId,
        now,
      );
      ctx.audit(actor, 'stock.in', 'part', p.id, i);
    });
    ctx.notify('stock', 'jobs');
  }
  return dto(ctx.db.get<Row>(`${SELECT} WHERE p.id = ?`, i.partId)!);
}

/** Kiểm kê: đặt tồn thực tế, ghi phiếu điều chỉnh chênh lệch kèm lý do. */
export function adjustStock(ctx: AppContext, actor: Actor, i: z.infer<typeof StockAdjustInput>): PartDto {
  requirePerm(actor, 'stock.manage');
  ctx.db.tx(() => {
    const p = ctx.db.get<Row>('SELECT * FROM parts WHERE id = ?', i.partId);
    if (!p) throw notFound('Vật tư');
    const diff = i.counted - (p.stock as number);
    if (!diff) return;
    const now = ctx.now();
    ctx.db.run('UPDATE parts SET stock = ?, updated_at = ? WHERE id = ?', i.counted, now, p.id);
    ctx.db.run(
      "INSERT INTO stock_moves(id, part_id, kind, qty, unit_cost, note, created_by, created_at) VALUES (?,?,'adjust',?,?,?,?,?)",
      uuidv7(),
      p.id,
      diff,
      p.cost,
      i.reason,
      actor.userId,
      now,
    );
    ctx.audit(actor, 'stock.adjust', 'part', p.id, { before: p.stock, after: i.counted, reason: i.reason });
  });
  ctx.notify('stock');
  return dto(ctx.db.get<Row>(`${SELECT} WHERE p.id = ?`, i.partId)!);
}

export function listMoves(ctx: AppContext, actor: Actor, partId: string | null, limit = 200): StockMoveDto[] {
  requirePerm(actor, 'stock.manage');
  return ctx.db
    .all<Row>(
      `SELECT m.*, p.name AS part_name, j.code AS job_code, u.full_name AS user_name FROM stock_moves m JOIN parts p ON p.id = m.part_id
       LEFT JOIN jobs j ON j.id = m.job_id LEFT JOIN users u ON u.id = m.created_by ${partId ? 'WHERE m.part_id = ?' : ''} ORDER BY m.created_at DESC LIMIT ?`,
      ...(partId ? [partId] : []),
      limit,
    )
    .map((r) => ({
      id: r.id,
      partId: r.part_id,
      partName: r.part_name,
      kind: r.kind,
      qty: r.qty,
      unitCost: r.unit_cost,
      jobId: r.job_id ?? null,
      jobCode: r.job_code ?? null,
      note: r.supplier ? `${r.supplier}${r.note ? ' · ' + r.note : ''}` : r.note,
      by: r.user_name ?? null,
      at: r.created_at,
    }));
}
