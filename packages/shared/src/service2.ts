// SPDX-License-Identifier: GPL-3.0-or-later
// Khách hàng, thu chi, tiền công, báo cáo (docs/02-dac-ta.md mục 2.8–2.9). Tiền là số nguyên đồng.
import { z } from 'zod';
import { COMMISSION_KINDS, type CommissionKind, type JobStatus, type PayMethod, type Priority, PAY_METHODS } from './service.ts';

const str = (max: number) => z.string().trim().max(max);
const money = z.number().int().min(0).max(1_000_000_000);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày không hợp lệ');

// ---------- khách hàng
export const CustomerInput = z.object({
  name: str(80).default(''),
  phone: str(20)
    .default('')
    .transform((v) => v.replace(/[^\d+]/g, '')),
  address: str(300).default(''),
  note: str(500).default(''),
});
export interface CustomerDto {
  id: string;
  name: string;
  phone: string;
  address: string;
  note: string;
  /** Số đơn (không tính đơn hủy) và tổng tiền các đơn đã bàn giao. */
  visits: number;
  spent: number;
  lastVisitAt: number | null;
  createdAt: number;
}

// ---------- hoa hồng riêng theo thợ (TC-01)
export const StaffRatesInput = z.object({
  rates: z.array(z.object({ serviceId: z.string().min(1).max(64), kind: z.enum(COMMISSION_KINDS), value: money })).max(500),
});
export interface StaffRateDto {
  serviceId: string;
  kind: CommissionKind;
  value: number;
}

// ---------- thu chi
export const CASH_KINDS = ['in', 'out'] as const;
export type CashKind = (typeof CASH_KINDS)[number];
/** Nhóm gợi ý; người dùng gõ nhóm khác được. */
export const CASH_CATEGORIES: Record<CashKind, string[]> = {
  in: ['Bán vật tư lẻ', 'Thu khác'],
  out: ['Nhiên liệu', 'Phí đường, cầu', 'Gửi xe, bến bãi', 'Sửa chữa xe', 'Mặt bằng', 'Dụng cụ', 'Lương', 'Tạm ứng', 'Nộp ngân hàng', 'Chi khác'],
};
export const CashEntryInput = z.object({
  kind: z.enum(CASH_KINDS),
  category: str(60).min(1, 'Chọn nhóm thu chi'),
  amount: money.min(1, 'Nhập số tiền'),
  method: z.enum(PAY_METHODS).default('cash'),
  note: str(300).default(''),
  day: day.optional(),
});
export interface CashEntryDto {
  id: string;
  day: string;
  kind: CashKind;
  category: string;
  amount: number;
  method: PayMethod;
  note: string;
  createdBy: string | null;
  createdAt: number;
}
export const CashCountInput = z.object({ day, counted: money, note: str(300).default('') });
export interface CashBookDto {
  day: string;
  /** Tồn đầu ngày = số kiểm két gần nhất trước ngày này (0 nếu chưa kiểm lần nào). */
  opening: number;
  openingFrom: string | null;
  /** Tiền mặt của đơn vào quỹ trong ngày: thu tại văn phòng, cộng thực nộp đối soát tài xế, trừ tiền mặt hoàn lại. */
  ticketCash: number;
  /** Trong đó: thực nộp đối soát tài xế trong ngày = tiền thu hộ − chi phí chuyến tài xế đã ứng (có thể âm) (BR-33, BR-41). */
  codRemitted: number;
  cashIn: number;
  cashOut: number;
  expected: number;
  count: { counted: number; expected: number; diff: number; note: string; by: string | null; at: number } | null;
  entries: CashEntryDto[];
  /** Ngoài tiền mặt: chuyển khoản, thẻ của đơn trong ngày (để đối chiếu sao kê). */
  ticketTransfer: number;
  ticketCard: number;
}

// ---------- tiền công
export const PAYROLL_KINDS = ['bonus', 'penalty', 'advance', 'salary'] as const;
export type PayrollKind = (typeof PAYROLL_KINDS)[number];
export const PAYROLL_KIND_LABELS: Record<PayrollKind, string> = { bonus: 'Thưởng', penalty: 'Phạt', advance: 'Tạm ứng', salary: 'Lương cứng' };
/** Lương cứng mỗi tháng của nhân viên, áp dụng từ ngày `from`. Bảng tiền công chia theo số ngày của kỳ trong tháng. */
export const StaffSalaryInput = z.object({ amount: money, from: day });
export interface StaffSalaryDto {
  /** Mức đang áp dụng hôm nay (0 = không có lương cứng). */
  amount: number;
  history: { from: string; amount: number; by: string | null }[];
}

export const PayrollItemInput = z.object({
  staffId: z.string().min(1).max(64),
  day,
  kind: z.enum(PAYROLL_KINDS),
  amount: money.min(1, 'Nhập số tiền'),
  note: str(300).default(''),
});
export interface PayrollItemDto {
  id: string;
  staffId: string;
  staffName: string;
  day: string;
  kind: PayrollKind;
  amount: number;
  note: string;
  createdBy: string | null;
  createdAt: number;
}
export interface PayrollRowDto {
  staffId: string;
  name: string;
  /** Số đơn đã bàn giao mà nhân viên là trưởng đội. */
  jobs: number;
  /** Tiền dịch vụ người này phụ trách (dòng dịch vụ), sau giảm giá. */
  revenue: number;
  commission: number;
  /** Phút công trên các chuyến đã check-out trong kỳ và tiền giờ công (TC-07). */
  laborMinutes: number;
  hourlyPay: number;
  bonus: number;
  penalty: number;
  advance: number;
  salary: number;
  /** Còn nhận = hoa hồng + tiền giờ công + thưởng + lương cứng − phạt − tạm ứng. */
  net: number;
}
export interface PayrollDto {
  from: string;
  to: string;
  rows: PayrollRowDto[];
  total: Omit<PayrollRowDto, 'staffId' | 'name'>;
  items: PayrollItemDto[];
  /** Kỳ đã chốt giao với khoảng đang xem. */
  closed: PayrollPeriodDto[];
}
export const PeriodInput = z.object({ from: day, to: day }).refine((p) => p.from <= p.to, { message: 'Ngày bắt đầu phải trước ngày kết thúc' });
export const ReopenInput = z.object({ reason: str(300).min(1, 'Nhập lý do mở chốt') });
export interface PayrollPeriodDto {
  id: string;
  from: string;
  to: string;
  status: 'closed' | 'reopened';
  closedBy: string | null;
  closedAt: number;
  reopenedBy: string | null;
  reopenedAt: number | null;
  reopenReason: string | null;
}

export function payrollNet(r: Pick<PayrollRowDto, 'commission' | 'hourlyPay' | 'bonus' | 'salary' | 'penalty' | 'advance'>): number {
  return r.commission + r.hourlyPay + r.bonus + r.salary - r.penalty - r.advance;
}

// ---------- báo cáo (BR-25, BR-36)
export interface ReportDto {
  from: string;
  to: string;
  /** Đơn nhận trong kỳ, đơn bàn giao trong kỳ, đơn hủy trong kỳ, đơn khách thôi chuyển sau khảo sát. */
  received: number;
  done: number;
  cancelled: number;
  notMoved: number;
  /** Doanh thu = tiền phải trả của đơn bàn giao trong kỳ (sau giảm giá, sau bồi thường). */
  revenue: number;
  laborRevenue: number;
  partsRevenue: number;
  surchargeRevenue: number;
  inspectionFees: number;
  discount: number;
  /** Bồi thường đã chấp nhận của đơn bàn giao trong kỳ và phần đã trừ vào tiền công người chịu trách nhiệm (BR-40). */
  compensation: number;
  deducted: number;
  /** Giá vốn vật tư đóng gói đã dùng cho đơn bàn giao trong kỳ. */
  partsCost: number;
  /** Tiền giờ công các chuyến check-out trong kỳ (TC-07). */
  laborCost: number;
  /** Chi phí chuyến (nhiên liệu, phí đường, gửi xe…) ghi trong kỳ (BR-41). */
  tripCosts: number;
  grossProfit: number;
  refunds: number;
  byMethod: Record<PayMethod, number>;
  byDay: { day: string; received: number; done: number; revenue: number }[];
  byTech: { staffId: string; name: string; jobs: number; laborRevenue: number; commission: number; laborMinutes: number; visits: number }[];
  /** Công suất xe: số chuyến, giờ chạy, % công suất, km, nhiên liệu (thực tế và định mức), phí đường (BR-36, BR-41). */
  byVehicle: {
    vehicleId: string;
    name: string;
    plate: string;
    trips: number;
    minutes: number;
    utilization: number;
    km: number;
    fuelCost: number;
    fuelLiters: number;
    fuelNormLiters: number;
    otherCosts: number;
  }[];
  /** Thời gian phản hồi trung bình (phút): từ nhận yêu cầu tới lần check-in đầu tiên, theo mức ưu tiên (BR-36). */
  avgResponseMin: number | null;
  responseByPriority: { priority: Priority; jobs: number; avgMin: number }[];
  /** Tỷ lệ đúng hẹn: chuyến check-in không trễ quá 15 phút so với giờ hẹn. */
  onTimeRate: number | null;
  /** Hỏng, mất: số yêu cầu trong kỳ theo trạng thái. */
  claims: { open: number; accepted: number; rejected: number };
  byArea: { name: string; jobs: number; revenue: number }[];
  topParts: { name: string; qty: number; amount: number; cost: number }[];
  topLabor: { name: string; qty: number; amount: number }[];
  lowStock: { id: string; name: string; stock: number; minStock: number }[];
  wip: Record<JobStatus, number>;
  /** Tiền tài xế đang giữ chưa đối soát và chi phí tài xế đã ứng chưa hoàn (BR-33). */
  codHeld: number;
  expenseHeld: number;
  cash: { kind: CashKind; category: string; amount: number }[];
  cashIn: number;
  cashOut: number;
  commission: number;
  /** Lãi lỗ đơn giản = lãi gộp + thu khác − chi khác (chi phí chuyến đã nằm trong lãi gộp). */
  profit: number;
  newCustomers: number;
  /** Lãi từng đơn bàn giao trong kỳ: doanh thu − vật tư − hoa hồng − giờ công − chi phí chuyến. */
  jobProfit: { id: string; code: string; customerName: string; route: string; revenue: number; partsCost: number; labor: number; tripCosts: number; profit: number }[];
}
