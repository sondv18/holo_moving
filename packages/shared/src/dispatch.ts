// SPDX-License-Identifier: GPL-3.0-or-later
// ĐIỀU PHỐI CHUYẾN: chuyến (khảo sát, đóng gói, chở, lắp đặt) có XE, TÀI XẾ và ĐỘI; chống trùng lịch người và xe
// (tính cả thời gian quay xe); check-in/out, giờ công; kiểm đếm đồ lên xe / giao tới nơi; chi phí chuyến
// (nhiên liệu, phí đường); đối soát tài xế (tiền thu hộ − chi phí đã ứng). docs/02-dac-ta.md mục 2.3.
// Phần này cố ý tách riêng, gọn, để HOLO Delivery dùng lại làm khuôn điều phối chuyến.
// Thời gian là mili-giây UTC; hiển thị theo giờ máy. Thể tích là lít.
import { z } from 'zod';
import type { JobListItemDto, JobStatus, PayMethod, Priority } from './service.ts';

const str = (max: number) => z.string().trim().max(max);
const id = z.string().min(1).max(64);
const clientKey = z.string().min(8).max(64);
const time = z.number().int().min(0);
const money = z.number().int().min(0).max(1_000_000_000);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày không hợp lệ');
const optId = z
  .string()
  .max(64)
  .nullish()
  .transform((v) => v || null);

export const MINUTE_MS = 60_000;
/** Một chuyến dài tối đa 12 giờ (BR-31). */
export const MAX_VISIT_MS = 12 * 3_600_000;

// ---------- chuyến (lịch)
export const VISIT_KINDS = ['survey', 'packing', 'move', 'unpack'] as const;
export type VisitKind = (typeof VISIT_KINDS)[number];
export const VISIT_KIND_LABELS: Record<VisitKind, string> = {
  survey: 'Khảo sát',
  packing: 'Đóng gói',
  move: 'Chuyến chở',
  unpack: 'Lắp đặt, sắp xếp',
};
/** Loại chuyến bắt buộc có xe và tài xế (BR-30). */
export const needsVehicle = (k: VisitKind) => k === 'move';
export const VISIT_STATUSES = ['planned', 'in_progress', 'done', 'cancelled'] as const;
export type VisitStatus = (typeof VISIT_STATUSES)[number];
export const VISIT_STATUS_LABELS: Record<VisitStatus, string> = { planned: 'Đã xếp', in_progress: 'Đang chạy', done: 'Xong', cancelled: 'Đã hủy' };
/** Chuyến còn chiếm lịch của người và xe (dùng để chống trùng). */
export const BUSY_VISIT: VisitStatus[] = ['planned', 'in_progress'];

const team = {
  /** Đội đi (tối đa 10 người); tài xế tự vào đội. Người đầu tiên là trưởng đội nếu không chỉ định. */
  staffIds: z.array(id).max(10).default([]),
  leadStaffId: optId,
  /** Xe và tài xế: bắt buộc với chuyến chở (BR-30). Tài xế phải nằm trong đội. */
  vehicleId: optId,
  driverStaffId: optId,
};
export const VisitInput = z.object({
  clientKey,
  kind: z.enum(VISIT_KINDS).default('survey'),
  startAt: time,
  endAt: time,
  ...team,
  note: str(500).default(''),
}).refine((v) => v.staffIds.length > 0 || !!v.driverStaffId, { message: 'Chọn người đi chuyến', path: ['staffIds'] });
/** Đổi giờ / đổi đội / đổi xe của chuyến chưa bắt đầu: bắt buộc lý do (BR-32). */
export const VisitUpdateInput = z.object({
  startAt: time,
  endAt: time,
  ...team,
  note: str(500).default(''),
  reason: str(300).min(1, 'Nhập lý do đổi lịch'),
}).refine((v) => v.staffIds.length > 0 || !!v.driverStaffId, { message: 'Chọn người đi chuyến', path: ['staffIds'] });
export const VisitCancelInput = z.object({ reason: str(300).min(1, 'Nhập lý do hủy chuyến') });
export const CheckInInput = z.object({ note: str(300).default('') });
export const CheckOutInput = z.object({
  resultNote: str(1000).default(''),
  /** Chuyến chở: người nhận đồ ở nơi đến (bắt buộc) và số km xe chạy (BR-39, BR-41). */
  receiverName: str(80).default(''),
  km: z.number().int().min(0).max(5000).default(0),
  /** Giao thiếu so với số đã bốc: bắt buộc lý do, tạo yêu cầu bồi thường (mất) chờ xử lý (BR-39). */
  shortageReason: str(300).default(''),
});
/** Sửa giờ công của một người trên chuyến đã xong: cần quyền điều phối và lý do (BR-34). */
export const LaborEditInput = z.object({ staffId: id, minutes: z.number().int().min(0).max(24 * 60), reason: str(300).min(1, 'Nhập lý do sửa giờ công') });

// ---------- kiểm đếm theo chuyến (BR-39)
export const COUNT_STAGES = ['load', 'deliver'] as const;
export type CountStage = (typeof COUNT_STAGES)[number];
export const CountInput = z.object({
  /** load: số món bốc lên xe (khi chuyến chưa xong); deliver: số món giao tới nơi (khi chuyến đang chạy). */
  stage: z.enum(COUNT_STAGES),
  items: z.array(z.object({ itemId: id, qty: z.number().int().min(0).max(999) })).min(1).max(300),
});
export interface TripItemDto {
  itemId: string;
  name: string;
  room: string;
  fragile: boolean;
  volumeL: number;
  loaded: number;
  delivered: number;
}

// ---------- chi phí chuyến (BR-41)
export const TRIP_COST_KINDS = ['fuel', 'toll', 'parking', 'other'] as const;
export type TripCostKind = (typeof TRIP_COST_KINDS)[number];
export const TRIP_COST_LABELS: Record<TripCostKind, string> = { fuel: 'Nhiên liệu', toll: 'Phí đường, cầu', parking: 'Gửi xe, bến bãi', other: 'Chi phí khác' };
export const TripCostInput = z.object({
  clientKey,
  kind: z.enum(TRIP_COST_KINDS),
  amount: money.min(1, 'Nhập số tiền'),
  /** Số lít đổ (chỉ nhiên liệu). */
  liters: z.number().int().min(0).max(2000).default(0),
  /** driver: tài xế ứng tiền mặt, hoàn khi đối soát; company: cơ sở trả thẳng (ghi chi ngay). */
  paidBy: z.enum(['driver', 'company']).default('driver'),
  method: z.enum(['cash', 'transfer', 'card']).default('cash'),
  note: str(300).default(''),
});
export interface TripCostDto {
  id: string;
  visitId: string;
  jobId: string;
  jobCode: string;
  kind: TripCostKind;
  amount: number;
  liters: number;
  paidBy: 'driver' | 'company';
  staffId: string | null;
  staffName: string;
  note: string;
  settled: boolean;
  by: string | null;
  at: number;
}

export interface VisitStaffDto {
  staffId: string;
  name: string;
  lead: boolean;
  driver: boolean;
  /** Phút công đã ghi (khi check-out), đơn giá giờ và tiền giờ công đã chốt. */
  minutes: number;
  rate: number;
  pay: number;
}
export interface VisitDto {
  id: string;
  jobId: string;
  jobCode: string;
  jobStatus: JobStatus;
  kind: VisitKind;
  status: VisitStatus;
  startAt: number;
  endAt: number;
  checkinAt: number | null;
  checkoutAt: number | null;
  note: string;
  resultNote: string;
  cancelReason: string | null;
  customerName: string;
  customerPhone: string;
  address: string;
  toAddress: string;
  areaName: string;
  skillName: string;
  priority: Priority;
  /** Đã qua giờ hẹn mà chưa check-in. */
  late: boolean;
  vehicleId: string | null;
  vehicleName: string;
  vehiclePlate: string;
  capacityL: number;
  driverStaffId: string | null;
  receiverName: string;
  km: number;
  /** Thể tích đã bốc lên xe của chuyến, lít (cảnh báo khi vượt thùng xe). */
  loadedL: number;
  items: TripItemDto[];
  costs: TripCostDto[];
  staff: VisitStaffDto[];
}
export interface VisitResultDto {
  visit: VisitDto;
  /** Cảnh báo không chặn: thiếu kỹ năng, khác khu vực, chưa đủ cọc, chở vượt thùng xe… */
  warnings: string[];
}

// ---------- lịch điều phối
export const ScheduleQuery = z.object({ from: day, to: day, staff: z.string().max(64).optional() }).refine((q) => q.from <= q.to, { message: 'Ngày bắt đầu phải trước ngày kết thúc' });
export interface ScheduleDto {
  from: string;
  to: string;
  staff: { id: string; name: string; isDriver: boolean; skillIds: string[]; areaIds: string[] }[];
  vehicles: { id: string; name: string; plate: string; capacityL: number }[];
  visits: VisitDto[];
  /** Đơn mở chưa có chuyến nào đang chờ (cần điều phối). */
  unscheduled: JobListItemDto[];
}
export const SuggestQuery = z.object({
  jobId: id,
  startAt: z.coerce.number().int().min(0),
  endAt: z.coerce.number().int().min(0),
  /** Bỏ qua chính chuyến đang đổi giờ khi xét trùng. */
  excludeVisitId: z.string().max(64).optional(),
});
export interface TechSuggestionDto {
  staffId: string;
  name: string;
  isDriver: boolean;
  skillMatch: boolean;
  areaMatch: boolean;
  free: boolean;
  /** Chuyến đang chiếm lịch gây trùng (nếu có). */
  conflict: { jobCode: string; startAt: number; endAt: number } | null;
  visitsThatDay: number;
  minutesThatDay: number;
}
export interface VehicleSuggestionDto {
  vehicleId: string;
  name: string;
  plate: string;
  capacityL: number;
  free: boolean;
  conflict: { jobCode: string; startAt: number; endAt: number } | null;
  /** Đủ chở hết khối lượng còn lại của đơn trong một chuyến. */
  fits: boolean;
}

/** Hai khoảng giờ chạm nhau khi tính cả thời gian di chuyển / quay xe (BR-31). */
export function overlaps(aStart: number, aEnd: number, bStart: number, bEnd: number, bufferMs = 0): boolean {
  return aStart < bEnd + bufferMs && bStart < aEnd + bufferMs;
}
/** Phút công của một chuyến: từ check-in tới check-out, làm tròn phút (BR-34). */
export function laborMinutes(checkinAt: number, checkoutAt: number): number {
  return Math.max(0, Math.round((checkoutAt - checkinAt) / MINUTE_MS));
}
/** Tiền giờ công = phút × đơn giá giờ / 60, làm tròn đồng (TC-07). */
export function laborPay(minutes: number, hourlyRate: number): number {
  return Math.round((minutes * hourlyRate) / 60);
}
/** Thứ tự gợi ý người: rảnh trước, đúng kỹ năng, đúng khu vực, ít việc trong ngày (BR-30). */
export function rankSuggestions(list: TechSuggestionDto[]): TechSuggestionDto[] {
  const score = (s: TechSuggestionDto) => (s.free ? 1000 : 0) + (s.skillMatch ? 100 : 0) + (s.areaMatch ? 10 : 0);
  return [...list].sort((a, b) => score(b) - score(a) || a.minutesThatDay - b.minutesThatDay || a.visitsThatDay - b.visitsThatDay || a.name.localeCompare(b.name));
}
/** Thứ tự gợi ý xe: rảnh trước, chở hết trong một chuyến, rồi xe nhỏ nhất đủ chở (đỡ tốn nhiên liệu) (BR-30). */
export function rankVehicles(list: VehicleSuggestionDto[]): VehicleSuggestionDto[] {
  return [...list].sort((a, b) => Number(b.free) - Number(a.free) || Number(b.fits) - Number(a.fits) || (a.fits ? a.capacityL - b.capacityL : b.capacityL - a.capacityL) || a.name.localeCompare(b.name));
}
/** Nhiên liệu định mức của một chuyến, lít (làm tròn một chữ số), để đối chiếu với số đổ thực tế (BR-41). */
export function fuelNorm(km: number, per100km: number): number {
  return Math.round((km * per100km) / 10) / 10;
}
/** Công suất xe trong kỳ: giờ chạy / (số ngày × giờ mỗi ngày), phần nghìn → phần trăm một chữ số (BR-36). */
export function utilization(usedMinutes: number, days: number, hoursPerDay: number): number {
  const cap = days * hoursPerDay * 60;
  return cap > 0 ? Math.round((usedMinutes * 1000) / cap) / 10 : 0;
}

// ---------- đối soát tài xế (BR-33, BR-41)
/**
 * Đối soát một người: nộp tiền mặt thu hộ (cod) và được hoàn chi phí chuyến đã ứng (expense).
 * Số người dùng đang thấy gửi kèm: lệch thì báo tải lại. Thực nộp = cod − expense (âm: cơ sở trả lại cho tài xế).
 */
export const RemitInput = z.object({ clientKey, staffId: id, cod: money, expense: money, note: str(300).default('') }).refine((r) => r.cod > 0 || r.expense > 0, { message: 'Không có khoản nào cần đối soát' });
export interface CodDto {
  staff: { staffId: string; name: string; amount: number; count: number; expense: number; expenseCount: number; net: number; oldestAt: number }[];
  payments: { id: string; jobId: string; jobCode: string; staffId: string; method: PayMethod; amount: number; at: number }[];
  costs: TripCostDto[];
  remits: { id: string; staffId: string; name: string; cod: number; expense: number; amount: number; day: string; by: string | null; at: number; note: string }[];
}
