// SPDX-License-Identifier: GPL-3.0-or-later
// Xuất Excel danh sách đơn chuyển hằng ngày, cất cạnh bản sao lưu (tùy chọn trong Cài đặt, mặc định bật).
// File Excel đọc được bằng Excel/Google Sheets mà không cần phần mềm: phòng khi máy hỏng hoặc cần đối chiếu nhanh.
//
// KHUÔN CHUNG cho các app HOLO: phần riêng của từng ngành chỉ là hàm dailyOrderSheets() bên dưới
// (đơn là gì, cột nào). Phần còn lại (lịch xuất, tên file, giữ 5 bản, tải về) giữ nguyên.
// Họ app này không có thư mục sao lưu ngoài riêng: muốn cất ra USB/ổ khác thì đặt MV_BACKUP_DIR, file Excel nằm trong <thư mục đó>/excel.
import fs from 'node:fs';
import path from 'node:path';
import ExcelJS from 'exceljs';
import { JOB_STATUS_LABELS, PAY_METHOD_LABELS, PRIORITY_LABELS, jobDue, type JobStatus, type PayMethod, type Priority } from '@moving/shared';
import type { Actor, AppContext } from '../core/context.ts';
import { backupOptions } from '../core/backup.ts';
import { badRequest, notFound } from '../core/errors.ts';
import type { Row } from '../db/database.ts';
import { requirePerm } from './perm.ts';
import { shopDateTime, shopDay } from './shop.ts';

/** Số file Excel giữ lại. */
export const ORDERS_EXCEL_KEEP = 5;
/** Khi máy tắt nhiều ngày, lúc bật lại xuất bù tối đa từng này ngày gần nhất. */
const CATCH_UP_DAYS = ORDERS_EXCEL_KEEP;
const SETTING = 'backupOrdersExcel';
const NAME_RE = /^DonHang_\d{4}-\d{2}-\d{2}\.xlsx$/;

type ColType = 'text' | 'money' | 'number' | 'datetime';
export interface Sheet {
  title: string;
  columns: { key: string; header: string; type?: ColType }[];
  rows: Record<string, string | number | null>[];
}

export function ordersExcelEnabled(ctx: AppContext): boolean {
  return ctx.getSetting<boolean>(SETTING, true);
}

export function setOrdersExcelEnabled(ctx: AppContext, actor: Actor, enabled: boolean): void {
  requirePerm(actor, 'settings.manage');
  ctx.db.tx(() => {
    ctx.setSetting(SETTING, enabled);
    ctx.audit(actor, 'settings.orders_excel', 'settings', SETTING, { enabled });
  });
}

export function ordersExcelDir(ctx: AppContext): string {
  const d = path.join(backupOptions(ctx.opts.dataDir).dir, 'excel');
  fs.mkdirSync(d, { recursive: true });
  return d;
}

const fileName = (day: string) => `DonHang_${day}.xlsx`;

/** Cộng/trừ ngày trên lịch (yyyy-mm-dd), không phụ thuộc múi giờ. */
function addDays(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/** Giờ theo múi giờ của cơ sở, dạng hh:mm dd/mm/yyyy. */
function hm(ctx: AppContext, ms: number | null | undefined): string {
  if (!ms) return '';
  const s = shopDateTime(ctx, ms); // yyyy-mm-dd hh:mm
  return `${s.slice(11, 16)} ${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}`;
}

/** Mốc thời gian (ms) có rơi vào ngày `day` của cơ sở không. Lọc trước bằng khoảng rộng ±1 ngày cho nhanh. */
const roughRange = (day: string): [number, number] => {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  return [Date.UTC(y, m - 1, d - 1), Date.UTC(y, m - 1, d + 2)];
};

const floorNote = (floor: number, elevator: number) => (floor > 1 ? ` (tầng ${floor}${elevator ? ', có thang máy' : ''})` : '');
const PAY_KIND: Record<string, string> = { deposit: 'Đặt cọc', payment: 'Thanh toán', refund: 'Hoàn tiền' };
const LINE_STATE: Record<string, string> = { pending: 'Chờ khách duyệt', approved: 'Đã duyệt', declined: 'Khách không làm' };

/**
 * PHẦN RIÊNG TỪNG APP: các trang tính cho đơn của một ngày.
 * HOLO Moving: đơn = đơn chuyển nhà, văn phòng có phát sinh trong ngày (tạo đơn, bàn giao, hủy hoặc thu tiền).
 * Trang Đơn chuyển (mỗi đơn một dòng, cả đơn đã hủy kèm lý do) + Dịch vụ & vật tư + Thu tiền trong ngày.
 */
export function dailyOrderSheets(ctx: AppContext, day: string): Sheet[] {
  const [lo, hi] = roughRange(day);
  const cand = ctx.db.all<Row>(
    `SELECT j.*, c.name AS customer_name, c.phone AS customer_phone, s.name AS tech_name,
       (SELECT COALESCE(SUM(l.amount),0) FROM job_lines l WHERE l.job_id = j.id AND l.state = 'approved') AS approved_amount,
       (SELECT COALESCE(SUM(k.amount),0) FROM claims k WHERE k.job_id = j.id AND k.state = 'accepted') AS compensation,
       (SELECT COALESCE(SUM(CASE WHEN p.kind = 'refund' THEN -p.amount ELSE p.amount END),0) FROM job_payments p WHERE p.job_id = j.id) AS paid_total,
       (SELECT COALESCE(SUM(CASE WHEN p.kind = 'refund' THEN -p.amount ELSE p.amount END),0) FROM job_payments p WHERE p.job_id = j.id AND p.day = ?) AS paid_day,
       EXISTS (SELECT 1 FROM job_payments p WHERE p.job_id = j.id AND p.day = ?) AS has_pay
     FROM jobs j JOIN customers c ON c.id = j.customer_id LEFT JOIN staff s ON s.id = j.tech_staff_id
     WHERE j.day = ? OR j.done_day = ? OR (j.cancelled_at >= ? AND j.cancelled_at < ?)
        OR EXISTS (SELECT 1 FROM job_payments p WHERE p.job_id = j.id AND p.day = ?)
     ORDER BY j.created_at`,
    day,
    day,
    day,
    day,
    lo,
    hi,
    day,
  );
  const jobs = cand
    .map((j) => {
      const what: string[] = [];
      if (j.day === day) what.push('Tạo đơn');
      if (j.done_day === day) what.push('Bàn giao');
      const cancelledToday = j.status === 'cancelled' && j.cancelled_at && shopDay(ctx, j.cancelled_at) === day;
      if (cancelledToday) what.push('Hủy');
      if (j.has_pay) what.push('Thu/hoàn tiền');
      return { j, what };
    })
    .filter((x) => x.what.length > 0);
  const ids = jobs.map((x) => x.j.id as string);
  const mark = ids.map(() => '?').join(',');
  const lines = ids.length
    ? ctx.db.all<Row>(
        `SELECT l.*, j.code, s.name AS staff_name FROM job_lines l JOIN jobs j ON j.id = l.job_id LEFT JOIN staff s ON s.id = l.staff_id
         WHERE l.job_id IN (${mark}) ORDER BY j.created_at, l.round, l.sort, l.created_at`,
        ...ids,
      )
    : [];
  const pays = ctx.db.all<Row>(
    `SELECT p.*, j.code, COALESCE(cs.name, u.full_name) AS by_name FROM job_payments p JOIN jobs j ON j.id = p.job_id
       LEFT JOIN users u ON u.id = p.created_by LEFT JOIN staff cs ON cs.id = p.collector_staff_id
     WHERE p.day = ? ORDER BY p.created_at`,
    day,
  );
  return [
    {
      title: 'Đơn chuyển',
      columns: [
        { key: 'code', header: 'Mã đơn' },
        { key: 'receivedAt', header: 'Giờ tạo đơn', type: 'datetime' },
        { key: 'what', header: 'Phát sinh trong ngày' },
        { key: 'status', header: 'Trạng thái' },
        { key: 'priority', header: 'Mức ưu tiên' },
        { key: 'customer', header: 'Khách hàng' },
        { key: 'phone', header: 'Số điện thoại' },
        { key: 'from', header: 'Nơi đi' },
        { key: 'to', header: 'Nơi đến' },
        { key: 'km', header: 'Quãng đường (km)', type: 'number' },
        { key: 'requestedAt', header: 'Hẹn chuyển', type: 'datetime' },
        { key: 'issue', header: 'Yêu cầu của khách' },
        { key: 'tech', header: 'Trưởng đội' },
        { key: 'amount', header: 'Tiền dịch vụ & vật tư', type: 'money' },
        { key: 'discount', header: 'Giảm giá', type: 'money' },
        { key: 'compensation', header: 'Bồi thường', type: 'money' },
        { key: 'due', header: 'Phải trả', type: 'money' },
        { key: 'paidDay', header: 'Thu trong ngày', type: 'money' },
        { key: 'paid', header: 'Đã thu', type: 'money' },
        { key: 'doneAt', header: 'Giờ bàn giao', type: 'datetime' },
        { key: 'note', header: 'Ghi chú' },
      ],
      rows: jobs.map(({ j, what }) => ({
        code: j.code,
        receivedAt: hm(ctx, j.created_at),
        what: what.join(', '),
        status: JOB_STATUS_LABELS[j.status as JobStatus] ?? j.status,
        priority: PRIORITY_LABELS[j.priority as Priority] ?? j.priority,
        customer: j.customer_name,
        phone: j.customer_phone,
        from: `${j.address}${floorNote(j.from_floor, j.from_elevator)}`,
        to: `${j.to_address}${floorNote(j.to_floor, j.to_elevator)}`,
        km: j.distance_km || null,
        requestedAt: hm(ctx, j.requested_at),
        issue: j.issue,
        tech: j.tech_name ?? '',
        amount: j.approved_amount,
        discount: j.discount,
        compensation: j.compensation,
        due: j.status === 'done' ? j.due : j.status === 'cancelled' ? 0 : jobDue(j.approved_amount, j.discount, j.inspection_fee, j.compensation),
        paidDay: j.paid_day,
        paid: j.paid_total,
        doneAt: hm(ctx, j.done_at),
        note: j.status === 'cancelled' ? `Lý do hủy: ${j.cancel_reason ?? ''}` : j.discount_reason ? `Giảm giá: ${j.discount_reason}` : '',
      })),
    },
    {
      title: 'Dịch vụ & vật tư',
      columns: [
        { key: 'code', header: 'Mã đơn' },
        { key: 'kind', header: 'Loại' },
        { key: 'name', header: 'Tên' },
        { key: 'qty', header: 'Số lượng', type: 'number' },
        { key: 'price', header: 'Đơn giá', type: 'money' },
        { key: 'amount', header: 'Thành tiền', type: 'money' },
        { key: 'discount', header: 'Giảm giá phân bổ', type: 'money' },
        { key: 'state', header: 'Trạng thái' },
        { key: 'staff', header: 'Nhân viên' },
      ],
      rows: lines.map((l) => ({
        code: l.code,
        kind: l.kind === 'part' ? 'Vật tư' : l.surcharge ? 'Phụ thu' : 'Dịch vụ',
        name: l.name,
        qty: l.qty,
        price: l.price,
        amount: l.amount,
        discount: l.discount_share,
        state: LINE_STATE[l.state] ?? l.state,
        staff: l.staff_name ?? '',
      })),
    },
    {
      title: 'Thu tiền',
      columns: [
        { key: 'code', header: 'Mã đơn' },
        { key: 'at', header: 'Giờ', type: 'datetime' },
        { key: 'kind', header: 'Loại' },
        { key: 'method', header: 'Hình thức' },
        { key: 'amount', header: 'Số tiền', type: 'money' },
        { key: 'by', header: 'Người thu' },
        { key: 'note', header: 'Ghi chú' },
      ],
      rows: pays.map((p) => ({
        code: p.code,
        at: hm(ctx, p.created_at),
        kind: PAY_KIND[p.kind] ?? p.kind,
        method: PAY_METHOD_LABELS[p.method as PayMethod] ?? p.method,
        amount: p.kind === 'refund' ? -p.amount : p.amount,
        by: p.by_name ?? '',
        note: p.note,
      })),
    },
  ];
}

async function toXlsx(sheets: Sheet[]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  for (const s of sheets) {
    const ws = wb.addWorksheet(s.title.slice(0, 31), { views: [{ state: 'frozen', ySplit: 1 }] });
    ws.columns = s.columns.map((c) => ({
      key: c.key,
      header: c.header,
      width: c.type === 'datetime' ? 18 : c.type === 'money' ? 16 : c.type === 'number' ? 10 : Math.max(14, c.header.length + 2),
      style: c.type === 'money' ? { numFmt: '#,##0' } : {},
    }));
    const h = ws.getRow(1);
    h.font = { bold: true };
    h.eachCell((c) => {
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
    });
    for (const r of s.rows) ws.addRow(r);
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}

function prune(dir: string): void {
  const files = fs
    .readdirSync(dir)
    .filter((f) => NAME_RE.test(f))
    .sort()
    .reverse();
  for (const f of files.slice(ORDERS_EXCEL_KEEP)) fs.rmSync(path.join(dir, f), { force: true });
}

/** Ghi file Excel của một ngày (yyyy-mm-dd, ghi đè nếu đã có). Ngày không có đơn thì không tạo file. Trả tên file hoặc null. */
export async function exportOrdersExcel(ctx: AppContext, day: string): Promise<string | null> {
  const sheets = dailyOrderSheets(ctx, day);
  if (sheets.every((s) => s.rows.length === 0)) return null;
  const name = fileName(day);
  const dir = ordersExcelDir(ctx);
  const tmp = path.join(dir, `${name}.tmp`);
  fs.writeFileSync(tmp, await toXlsx(sheets));
  fs.renameSync(tmp, path.join(dir, name));
  prune(dir);
  return name;
}

/**
 * Gọi định kỳ. Xuất các ngày đã kết thúc chưa xuất, tối đa CATCH_UP_DAYS ngày gần nhất.
 * Ngày hôm nay chưa xuất vì cơ sở còn đang làm.
 */
export async function runDailyOrdersExcel(ctx: AppContext): Promise<string[]> {
  if (!ordersExcelEnabled(ctx)) return [];
  const today = shopDay(ctx);
  const yesterday = addDays(today, -1);
  const last = ctx.getMeta('orders_excel_last_day') ?? '';
  if (last >= yesterday) return [];
  const done: string[] = [];
  for (let back = CATCH_UP_DAYS; back >= 1; back--) {
    const day = addDays(today, -back);
    if (day <= last) continue;
    const name = await exportOrdersExcel(ctx, day);
    if (name) done.push(name);
  }
  ctx.setMeta('orders_excel_last_day', yesterday);
  return done;
}

/** Kiểm tra mỗi giờ (lần đầu sau 1 phút). */
export function scheduleDailyOrdersExcel(ctx: AppContext, log: (msg: string, err?: unknown) => void): NodeJS.Timeout {
  const tick = () => {
    runDailyOrdersExcel(ctx).then(
      (done) => done.length && log(`orders excel ok: ${done.join(', ')}`),
      (e) => log('orders excel failed', e),
    );
  };
  setTimeout(tick, 60_000).unref();
  const t = setInterval(tick, 3600_000);
  t.unref();
  return t;
}

export function listOrdersExcel(ctx: AppContext, actor: Actor) {
  requirePerm(actor, 'settings.manage');
  const dir = ordersExcelDir(ctx);
  const items = fs
    .readdirSync(dir)
    .filter((f) => NAME_RE.test(f))
    .sort()
    .reverse()
    .map((f) => {
      const st = fs.statSync(path.join(dir, f));
      return { name: f, size: st.size, createdAt: st.mtimeMs };
    });
  return { enabled: ordersExcelEnabled(ctx), keep: ORDERS_EXCEL_KEEP, items };
}

export function readOrdersExcel(ctx: AppContext, actor: Actor, name: string): Buffer {
  requirePerm(actor, 'settings.manage');
  if (!NAME_RE.test(name)) throw badRequest('Tên file không hợp lệ');
  const f = path.join(ordersExcelDir(ctx), name);
  if (!fs.existsSync(f)) throw notFound('File');
  return fs.readFileSync(f);
}
