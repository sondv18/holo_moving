// SPDX-License-Identifier: GPL-3.0-or-later
// Nghiệp vụ dịch vụ CHUYỂN NHÀ: bảng giá dịch vụ (theo xe, khối lượng, nhân công, tầng, km), nhân viên, vật tư đóng gói,
// ĐƠN CHUYỂN nhiều trạng thái, danh sách đồ, phát sinh, hỏng/mất và bồi thường (docs/02-dac-ta.md).
// Chuyến xe, đội, kiểm đếm, đối soát tài xế ở dispatch.ts.
// Tiền là số nguyên đồng, thời gian là mili-giây UTC, thể tích là số nguyên LÍT (1 m³ = 1000 lít).
import { z } from 'zod';

const str = (max: number) => z.string().trim().max(max);
const money = z.number().int().min(0).max(1_000_000_000);
const id = z.string().min(1).max(64);
const optId = z
  .string()
  .max(64)
  .nullish()
  .transform((v) => v || null);
const clientKey = z.string().min(8).max(64);
const optTime = z
  .number()
  .int()
  .min(0)
  .nullish()
  .transform((v) => v || null);
const floor = z.number().int().min(-5).max(100).default(1);

// ---------- bảng giá dịch vụ và hoa hồng
export const COMMISSION_KINDS = ['percent', 'fixed'] as const;
export type CommissionKind = (typeof COMMISSION_KINDS)[number];

/** Đơn vị tính của dịch vụ: quyết định số lượng khi gợi ý báo giá (BR-08) và phát sinh (BR-37). */
export const SERVICE_UNITS = ['trip', 'm3', 'worker', 'floor', 'km', 'hour', 'item', 'other'] as const;
export type ServiceUnit = (typeof SERVICE_UNITS)[number];
export const SERVICE_UNIT_LABELS: Record<ServiceUnit, string> = {
  trip: 'Chuyến xe',
  m3: 'Mét khối',
  worker: 'Nhân công',
  floor: 'Tầng đi bộ',
  km: 'Km vượt',
  hour: 'Giờ chờ',
  item: 'Món đồ',
  other: 'Khác',
};

export const ServiceInput = z.object({
  name: str(120).min(1, 'Nhập tên dịch vụ'),
  groupName: str(60).default(''),
  unit: z.enum(SERVICE_UNITS).default('other'),
  price: money,
  /** Hoa hồng cho người làm: phần trăm (0–100) trên tiền sau giảm giá, hoặc số tiền cố định mỗi đơn vị (BR-22). */
  commissionKind: z.enum(COMMISSION_KINDS).default('percent'),
  commissionValue: money.default(0),
  sort: z.number().int().min(0).max(100000).default(0),
  active: z.boolean().default(true),
});
export interface ServiceDto extends z.infer<typeof ServiceInput> {
  id: string;
}

// ---------- kỹ năng, khu vực (dùng để điều phối đội, BR-30)
export const NamedInput = z.object({
  name: str(80).min(1, 'Nhập tên'),
  sort: z.number().int().min(0).max(100000).default(0),
  active: z.boolean().default(true),
});
export interface NamedDto extends z.infer<typeof NamedInput> {
  id: string;
}

// ---------- nhân viên
export const StaffInput = z.object({
  name: str(80).min(1, 'Nhập tên nhân viên'),
  phone: str(30).default(''),
  /** Tài khoản đăng nhập của chính nhân viên (không bắt buộc): để thấy chuyến, tiền công của mình. */
  userId: optId,
  sort: z.number().int().min(0).max(100000).default(0),
  active: z.boolean().default(true),
  /** Người đi chuyến (tài xế, thợ bốc xếp): được xếp chuyến. Không đi chuyến: chỉ tính lương cứng. */
  isTech: z.boolean().default(true),
  /** Lái được xe tải: mới được làm tài xế của chuyến chở (BR-30). */
  isDriver: z.boolean().default(false),
  /** Kỹ năng (id) và khu vực phụ trách (id) để gợi ý điều phối. */
  skillIds: z.array(id).max(50).default([]),
  areaIds: z.array(id).max(100).default([]),
  /** Đơn giá giờ công, đồng/giờ (0 = không tính tiền theo giờ) (TC-07). */
  hourlyRate: money.default(0),
});
export interface StaffDto extends z.infer<typeof StaffInput> {
  id: string;
}

// ---------- xe
export const VehicleInput = z.object({
  name: str(80).min(1, 'Nhập tên xe'),
  plate: str(20).default(''),
  /** Thể tích thùng, lít (1 m³ = 1000 lít). */
  capacityL: z.number().int().min(100).max(200_000),
  /** Tải trọng, kg. */
  payloadKg: z.number().int().min(0).max(100_000).default(0),
  /** Định mức nhiên liệu, lít / 100 km. */
  fuelPer100km: z.number().int().min(0).max(100).default(0),
  note: str(300).default(''),
  sort: z.number().int().min(0).max(100000).default(0),
  active: z.boolean().default(true),
});
export interface VehicleDto extends z.infer<typeof VehicleInput> {
  id: string;
}

// ---------- vật tư đóng gói, kho
export const PartInput = z.object({
  sku: str(40).default(''),
  name: str(160).min(1, 'Nhập tên vật tư'),
  unit: str(20).default('cái'),
  /** Giá bán cho khách (trên báo giá). */
  price: money,
  minStock: z.number().int().min(0).max(1_000_000).default(0),
  active: z.boolean().default(true),
});
export interface PartDto extends z.infer<typeof PartInput> {
  id: string;
  stock: number;
  /** Giá vốn bình quân hiện tại (BR-13). */
  cost: number;
  /** Đã duyệt trên đơn đang mở mà chưa xuất. */
  reserved: number;
}
export const StockInInput = z.object({
  clientKey,
  partId: id,
  qty: z.number().int().min(1).max(100000),
  unitCost: money,
  supplier: str(120).default(''),
  note: str(300).default(''),
});
export const StockAdjustInput = z.object({
  partId: id,
  /** Số lượng thực tế sau kiểm kê. */
  counted: z.number().int().min(0).max(1_000_000),
  reason: str(300).min(1, 'Nhập lý do điều chỉnh'),
});
export type StockMoveKind = 'in' | 'issue' | 'return' | 'adjust';
export interface StockMoveDto {
  id: string;
  partId: string;
  partName: string;
  kind: StockMoveKind;
  qty: number;
  unitCost: number;
  jobId: string | null;
  jobCode: string | null;
  note: string;
  by: string | null;
  at: number;
}

// ---------- đơn chuyển nhà
export const PRIORITIES = ['low', 'normal', 'high', 'urgent'] as const;
export type Priority = (typeof PRIORITIES)[number];
export const PRIORITY_LABELS: Record<Priority, string> = { low: 'Không gấp', normal: 'Bình thường', high: 'Gấp', urgent: 'Khẩn cấp' };
export const PRIORITY_COLORS: Record<Priority, string> = { low: 'slate', normal: 'blue', high: 'amber', urgent: 'red' };

export const JOB_STATUSES = ['new', 'scheduled', 'surveying', 'quoted', 'booked', 'moving', 'ready', 'done', 'cancelled'] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];
export const JOB_STATUS_LABELS: Record<JobStatus, string> = {
  new: 'Mới nhận',
  scheduled: 'Đã hẹn khảo sát',
  surveying: 'Đang khảo sát',
  quoted: 'Chờ khách duyệt',
  booked: 'Đã chốt, chờ chuyển',
  moving: 'Đang chuyển',
  ready: 'Chờ bàn giao',
  done: 'Đã bàn giao',
  cancelled: 'Đã hủy',
};
export const JOB_STATUS_COLORS: Record<JobStatus, string> = {
  new: 'slate',
  scheduled: 'sky',
  surveying: 'blue',
  quoted: 'amber',
  booked: 'violet',
  moving: 'blue',
  ready: 'emerald',
  done: 'slate',
  cancelled: 'red',
};
/** Đơn chưa xong (chưa bàn giao, chưa hủy). */
export const OPEN_STATUSES: JobStatus[] = ['new', 'scheduled', 'surveying', 'quoted', 'booked', 'moving', 'ready'];
export const isFinal = (s: JobStatus) => s === 'done' || s === 'cancelled';

/**
 * Chuyển trạng thái bằng tay (BR-06). Các bước khác đi qua thao tác riêng:
 * hẹn khảo sát → scheduled; người khảo sát đến nơi (check-in) → surveying; báo giá → quoted; khách duyệt → booked,
 * từ chối hết → ready (không chuyển, thu phí khảo sát); chuyến chở đầu tiên check-in → moving; bàn giao → done; hủy → cancelled.
 */
export const JOB_FLOW: Record<JobStatus, JobStatus[]> = {
  new: [],
  scheduled: ['surveying'],
  surveying: ['ready'],
  quoted: [],
  booked: ['moving', 'ready'],
  moving: ['ready'],
  ready: ['moving'],
  done: [],
  cancelled: [],
};
/** Báo giá (lần đầu hoặc bổ sung) được lập ở các trạng thái này (báo giá qua điện thoại khi chưa khảo sát cũng được). */
export const QUOTABLE: JobStatus[] = ['new', 'scheduled', 'surveying', 'quoted', 'booked', 'moving'];
/** Phát sinh (chờ, đường xa, tầng) ghi được khi đơn đã chốt (BR-37). */
export const SURCHARGEABLE: JobStatus[] = ['booked', 'moving', 'ready'];

export const PAY_METHODS = ['cash', 'transfer', 'card'] as const;
export type PayMethod = (typeof PAY_METHODS)[number];
export const PAY_METHOD_LABELS: Record<PayMethod, string> = { cash: 'Tiền mặt', transfer: 'Chuyển khoản', card: 'Thẻ' };

export const APPROVAL_CHANNELS = ['on_site', 'phone', 'message'] as const;
export type ApprovalChannel = (typeof APPROVAL_CHANNELS)[number];
export const APPROVAL_CHANNEL_LABELS: Record<ApprovalChannel, string> = { on_site: 'Tại nơi chuyển', phone: 'Gọi điện', message: 'Tin nhắn' };

const phone = str(20)
  .default('')
  .transform((v) => v.replace(/[^\d+]/g, ''));

// ---------- danh sách đồ (BR-38)
export const JobItemInput = z.object({
  /** Có id = dòng đã có (giữ số đã kiểm đếm); không có = dòng mới. */
  id: optId,
  name: str(120).min(1, 'Nhập tên món đồ'),
  /** Phòng, khu vực trong nhà: phòng khách, bếp, phòng ngủ 1… */
  room: str(60).default(''),
  qty: z.number().int().min(1).max(999).default(1),
  /** Thể tích MỖI món, lít (tủ lạnh 2 cánh ≈ 800 lít). */
  volumeL: z.number().int().min(0).max(50_000).default(0),
  fragile: z.boolean().default(false),
  /** Cần tháo lắp (giường, tủ, điều hòa…). */
  disassembly: z.boolean().default(false),
  /** Giá trị khách khai (để đối chiếu bồi thường), đồng. */
  declaredValue: money.default(0),
  note: str(300).default(''),
});
export const ItemsSaveInput = z.object({
  items: z.array(JobItemInput).max(300),
  reason: str(300).default(''),
});
export interface JobItemDto {
  id: string;
  name: string;
  room: string;
  qty: number;
  volumeL: number;
  fragile: boolean;
  disassembly: boolean;
  declaredValue: number;
  note: string;
  /** Tổng đã bốc lên xe, đã giao tới nơi qua mọi chuyến (BR-39). */
  loaded: number;
  delivered: number;
  /** Số món đã ghi hỏng / mất trong yêu cầu bồi thường chưa bị từ chối (BR-40). */
  damaged: number;
  lost: number;
}

/** Địa chỉ đi, địa chỉ đến, tầng, thang máy, quãng đường (BR-01). */
const route = {
  /** Địa chỉ đi (nơi lấy đồ). */
  address: str(300).min(1, 'Nhập địa chỉ đi'),
  fromFloor: floor,
  fromElevator: z.boolean().default(false),
  /** Địa chỉ đến (nơi giao đồ). */
  toAddress: str(300).min(1, 'Nhập địa chỉ đến'),
  toFloor: floor,
  toElevator: z.boolean().default(false),
  /** Quãng đường ước tính giữa hai địa chỉ, km. */
  distanceKm: z.number().int().min(0).max(5000).default(0),
};

export const JobCreateInput = z.object({
  /** Chống tạo trùng khi bấm hai lần hoặc mạng gửi lại (BR-03). */
  clientKey,
  /** Khách cũ (id) hoặc khách mới (tên, số điện thoại) (BR-01). */
  customerId: optId,
  customerName: str(80).default(''),
  customerPhone: phone,
  ...route,
  /** Khu vực của địa chỉ đi, để điều phối (BR-30). */
  areaId: optId,
  /** Kỹ năng cần (tháo lắp điều hòa, đóng gói đồ dễ vỡ…), không bắt buộc. */
  skillId: optId,
  /** Yêu cầu của khách: chuyển nhà trọn gói, chuyển văn phòng, chỉ thuê xe… */
  issue: str(1000).default(''),
  priority: z.enum(PRIORITIES).default('normal'),
  /** Ngày giờ khách muốn chuyển (gợi ý cho chuyến đầu tiên). */
  requestedAt: optTime,
  /** Lối vào, đỗ xe tải, giờ cấm tải, bảo vệ tòa nhà… */
  accessNote: str(500).default(''),
  intakeNote: str(500).default(''),
  /** Chi phí dự kiến báo miệng lúc nhận (chưa phải báo giá). */
  estimate: money.default(0),
  techStaffId: optId,
  /** Danh sách đồ khai lúc nhận (sửa được tới khi bắt đầu chở) (BR-38). */
  items: z.array(JobItemInput).max(300).default([]),
  /** Cọc lúc nhận yêu cầu (không bắt buộc). */
  deposit: z.object({ method: z.enum(PAY_METHODS), amount: money }).nullish(),
});
export const JobEditInput = JobCreateInput.omit({ clientKey: true, deposit: true, techStaffId: true, items: true }).extend({
  reason: str(300).min(1, 'Nhập lý do sửa đơn'),
});
export const JobStatusInput = z.object({
  /** Trạng thái người dùng đang thấy: khác trạng thái thật thì báo xung đột (BR-06). */
  from: z.enum(JOB_STATUSES),
  to: z.enum(JOB_STATUSES),
  /** Sang Chờ bàn giao vì khách thôi chuyển sau khảo sát (BR-10). */
  notRepaired: z.boolean().default(false),
  note: str(500).default(''),
});

export const LINE_KINDS = ['part', 'labor'] as const;
export type LineKind = (typeof LINE_KINDS)[number];
export type LineState = 'pending' | 'approved' | 'declined';

export const QuoteLineInput = z.object({
  kind: z.enum(LINE_KINDS),
  partId: optId,
  serviceId: optId,
  /** Tên tự nhập (khi không chọn từ danh mục, chỉ dòng dịch vụ). */
  name: str(160).default(''),
  qty: z.number().int().min(1).max(9999).default(1),
  /** Giá bán; bỏ trống = giá danh mục. Khác danh mục cần quyền sửa giá (BR-08). */
  price: money.optional(),
  /** Người làm dòng dịch vụ (hưởng hoa hồng); bỏ trống = trưởng đội của đơn. */
  staffId: optId,
});
export const QuoteInput = z.object({
  from: z.enum(JOB_STATUSES),
  /** Kết quả khảo sát: khối lượng, lối đi, đồ cần chú ý. */
  diagnosis: str(1000).default(''),
  /** Các dòng CHỜ DUYỆT mới (thay toàn bộ dòng chờ duyệt cũ). Dòng đã duyệt giữ nguyên (BR-08). */
  lines: z.array(QuoteLineInput).max(40),
  /** Bỏ trống = giữ nguyên giá trị đang có trên đơn. */
  inspectionFee: money.optional(),
  discount: money.optional(),
  discountReason: str(300).optional(),
});
export const ApproveInput = z.object({
  from: z.literal('quoted'),
  approve: z.array(id).max(60).default([]),
  decline: z.array(id).max(60).default([]),
  channel: z.enum(APPROVAL_CHANNELS).default('on_site'),
  note: str(300).default(''),
});
export const AssignInput = z.object({ techStaffId: id, note: str(300).default('') });
export const IssuePartInput = z.object({ clientKey, lineId: id, qty: z.number().int().min(1).max(9999) });
export const ReturnPartInput = z.object({ lineId: id, qty: z.number().int().min(1).max(9999), reason: str(300).min(1, 'Nhập lý do hoàn kho') });

// ---------- phát sinh (BR-37)
export const SURCHARGE_KINDS = ['wait', 'distance', 'floor', 'other'] as const;
export type SurchargeKind = (typeof SURCHARGE_KINDS)[number];
export const SURCHARGE_KIND_LABELS: Record<SurchargeKind, string> = { wait: 'Chờ đợi', distance: 'Đường xa', floor: 'Tầng đi bộ', other: 'Phát sinh khác' };
/** Đơn vị dịch vụ mặc định cho từng loại phát sinh. */
export const SURCHARGE_UNIT: Record<SurchargeKind, ServiceUnit | null> = { wait: 'hour', distance: 'km', floor: 'floor', other: null };
export const SurchargeInput = z.object({
  clientKey,
  kind: z.enum(SURCHARGE_KINDS),
  /** Dịch vụ tính giá; bỏ trống = dịch vụ đầu tiên đúng đơn vị của loại phát sinh. */
  serviceId: optId,
  name: str(160).default(''),
  qty: z.number().int().min(1).max(9999),
  price: money.optional(),
  /** Chuyến gây phát sinh (không bắt buộc). */
  visitId: optId,
  /** Khách đồng ý qua kênh nào (bắt buộc ghi nhận, BR-37). */
  channel: z.enum(APPROVAL_CHANNELS),
  reason: str(300).min(1, 'Nhập lý do phát sinh'),
});

// ---------- hỏng, mất, bồi thường (BR-40)
export const CLAIM_KINDS = ['damage', 'loss'] as const;
export type ClaimKind = (typeof CLAIM_KINDS)[number];
export const CLAIM_KIND_LABELS: Record<ClaimKind, string> = { damage: 'Hỏng', loss: 'Mất' };
export const CLAIM_STATES = ['open', 'accepted', 'rejected'] as const;
export type ClaimState = (typeof CLAIM_STATES)[number];
export const CLAIM_STATE_LABELS: Record<ClaimState, string> = { open: 'Chờ xử lý', accepted: 'Chấp nhận bồi thường', rejected: 'Từ chối' };
export const ClaimInput = z.object({
  clientKey,
  itemId: optId,
  visitId: optId,
  kind: z.enum(CLAIM_KINDS),
  qty: z.number().int().min(1).max(999).default(1),
  description: str(500).min(1, 'Mô tả hỏng, mất'),
  /** Khách đề nghị bồi thường, đồng. */
  requested: money.default(0),
});
export const ClaimDecideInput = z.object({
  from: z.literal('open'),
  decision: z.enum(['accepted', 'rejected']),
  /** Tiền bồi thường cho khách (trừ vào tiền phải trả, thừa thì hoàn). */
  amount: money.default(0),
  /** Người chịu trách nhiệm (không bắt buộc) và số tiền trừ vào tiền công của họ. */
  responsibleStaffId: optId,
  deductAmount: money.default(0),
  /** Đơn đã bàn giao: bồi thường bằng chứng từ hoàn tiền theo hình thức này (BR-18). */
  refundMethod: z.enum(['cash', 'transfer', 'card']).default('cash'),
  reason: str(300).min(1, 'Nhập lý do quyết định'),
});
export interface ClaimDto {
  id: string;
  itemId: string | null;
  itemName: string;
  visitId: string | null;
  kind: ClaimKind;
  qty: number;
  description: string;
  requested: number;
  state: ClaimState;
  amount: number;
  responsibleStaffId: string | null;
  responsibleName: string;
  deductAmount: number;
  reason: string;
  by: string | null;
  at: number;
  decidedBy: string | null;
  decidedAt: number | null;
}

const pay = z.object({
  method: z.enum(PAY_METHODS),
  amount: money,
  /** Tài xế / trưởng đội thu tiền mặt tại nơi giao (thu hộ): tiền vào quỹ khi đối soát (BR-33). */
  collectorStaffId: optId,
});
export const PaymentInput = pay.extend({ clientKey, amount: money.min(1, 'Nhập số tiền'), note: str(300).default('') });
export const RefundInput = z.object({ clientKey, method: z.enum(PAY_METHODS), amount: money.min(1, 'Nhập số tiền'), reason: str(300).min(1, 'Nhập lý do hoàn tiền') });
export const AcceptInput = z.object({
  clientKey,
  from: z.literal('ready'),
  /** Thu nốt khi bàn giao; tổng phải bằng số còn phải trả (BR-16). */
  payments: z.array(pay).max(3).default([]),
  /** Khách trả trước nhiều hơn số phải trả (hoặc được bồi thường): hoàn lại bằng hình thức này. */
  refundMethod: z.enum(PAY_METHODS).default('cash'),
  /** Người nhận bàn giao, ký biên bản phía khách. */
  signerName: str(80).min(1, 'Nhập tên người nhận bàn giao'),
  signerPhone: str(20).default(''),
  note: str(300).default(''),
});
export const JobCancelInput = z.object({
  reason: str(300).min(1, 'Nhập lý do hủy đơn'),
  /** Đơn đã thu tiền: hoàn lại bằng hình thức này (BR-17). */
  refundMethod: z.enum(PAY_METHODS).default('cash'),
});
export const NoteInput = z.object({ note: str(1000).min(1, 'Nhập ghi chú') });
export const PHOTO_KINDS = ['survey', 'loading', 'delivered', 'damage'] as const;
export type PhotoKind = (typeof PHOTO_KINDS)[number];
export const PHOTO_KIND_LABELS: Record<PhotoKind, string> = { survey: 'Khảo sát', loading: 'Lúc bốc xếp', delivered: 'Lúc giao', damage: 'Hỏng, mất' };
export const PhotoInput = z.object({
  kind: z.enum(PHOTO_KINDS).default('survey'),
  /** data:image/jpeg;base64,… đã thu nhỏ ở trình duyệt (BR-05). */
  dataUrl: z.string().max(2_200_000),
  caption: str(120).default(''),
  /** Ảnh của chuyến nào (kiểm đếm, giao) (không bắt buộc). */
  visitId: optId,
});

export const JOB_FILTERS = ['open', 'mine', 'unscheduled', 'late', 'ready', 'quoted', 'done', 'cancelled', 'all'] as const;
export type JobFilter = (typeof JOB_FILTERS)[number];
export const JobListQuery = z.object({
  q: str(80).default(''),
  filter: z.enum(JOB_FILTERS).default('open'),
  status: z.enum(JOB_STATUSES).optional(),
  tech: z.string().max(64).optional(),
  area: z.string().max(64).optional(),
  priority: z.enum(PRIORITIES).optional(),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  limit: z.coerce.number().int().min(1).max(500).default(200),
});

export interface JobLineDto {
  id: string;
  kind: LineKind;
  partId: string | null;
  serviceId: string | null;
  name: string;
  qty: number;
  price: number;
  amount: number;
  state: LineState;
  round: number;
  staffId: string | null;
  staffName: string;
  issuedQty: number;
  /** Giá vốn vật tư đã xuất (tổng). */
  cost: number;
  /** Dòng phát sinh (chờ, đường xa…) ghi khi đang chuyển (BR-37). */
  surcharge: boolean;
  commission: number;
  decidedAt: number | null;
}
export interface JobPaymentDto {
  id: string;
  kind: 'deposit' | 'payment' | 'refund';
  method: PayMethod;
  amount: number;
  note: string;
  day: string;
  by: string | null;
  at: number;
  /** Người thu tại nơi giao (nếu có) và lúc đã đối soát vào quỹ. */
  collectorStaffId: string | null;
  collectorName: string;
  remittedAt: number | null;
}
export type JobEventKind =
  | 'create'
  | 'status'
  | 'quote'
  | 'approve'
  | 'assign'
  | 'visit'
  | 'checkin'
  | 'checkout'
  | 'count'
  | 'issue'
  | 'return'
  | 'payment'
  | 'refund'
  | 'surcharge'
  | 'claim'
  | 'items'
  | 'cost'
  | 'accept'
  | 'cancel'
  | 'edit'
  | 'note'
  | 'photo';
export interface JobEventDto {
  id: string;
  kind: JobEventKind;
  fromStatus: JobStatus | null;
  toStatus: JobStatus | null;
  note: string;
  by: string | null;
  at: number;
}
/** Số đơn theo trạng thái, cộng số đơn trễ hẹn và chưa xếp lịch. */
export type StatusCounts = Record<JobStatus, number> & { late: number; unscheduled: number };

export interface JobListItemDto {
  id: string;
  code: string;
  status: JobStatus;
  result: 'moved' | 'not_moved' | null;
  customerName: string;
  customerPhone: string;
  address: string;
  fromFloor: number;
  fromElevator: boolean;
  toAddress: string;
  toFloor: number;
  toElevator: boolean;
  distanceKm: number;
  areaId: string | null;
  areaName: string;
  skillId: string | null;
  skillName: string;
  issue: string;
  priority: Priority;
  /** Trưởng đội phụ trách đơn. */
  techStaffId: string | null;
  techName: string;
  requestedAt: number | null;
  /** Chuyến sắp tới (hoặc đang chạy) của đơn. */
  nextVisitAt: number | null;
  /** Trễ hẹn: đã qua giờ hẹn mà đội chưa check-in (BR-15). */
  late: boolean;
  /** Tổng thể tích danh sách đồ, lít. */
  volumeL: number;
  due: number;
  paid: number;
  createdAt: number;
  statusAt: number;
  doneAt: number | null;
}
export interface JobDto extends JobListItemDto {
  day: string;
  customerId: string;
  accessNote: string;
  intakeNote: string;
  estimate: number;
  diagnosis: string;
  inspectionFee: number;
  discount: number;
  discountReason: string;
  quoteRound: number;
  approvedAmount: number;
  pendingAmount: number;
  /** Bồi thường đã chấp nhận, trừ vào tiền phải trả (BR-40). */
  compensation: number;
  balance: number;
  /** Cọc tối thiểu theo Cài đặt trước khi xếp chuyến chở (BR-17). */
  depositRequired: number;
  partsCost: number;
  signerName: string;
  signerPhone: string;
  cancelReason: string | null;
  createdBy: string | null;
  /** Phút từ lúc nhận yêu cầu tới lần check-in đầu tiên (thời gian phản hồi) (BR-36). */
  responseMinutes: number | null;
  /** Tổng phút công đã ghi trên các chuyến (mọi người). */
  laborMinutes: number;
  /** Chi phí chuyến (nhiên liệu, phí đường, gửi xe…) đã ghi (BR-41). */
  tripCosts: number;
  lines: JobLineDto[];
  items: JobItemDto[];
  claims: ClaimDto[];
  payments: JobPaymentDto[];
  events: JobEventDto[];
  photos: { id: string; kind: PhotoKind; caption: string; visitId: string | null; at: number }[];
}
export interface JobCreateResultDto {
  job: JobDto;
  /** Cảnh báo không chặn. */
  warnings: string[];
}

/**
 * Tiền của đơn (BR-10, BR-16, BR-40): khách trả các dòng đã duyệt trừ giảm giá và bồi thường đã chấp nhận
 * (có thể âm: phải hoàn lại khách); không duyệt dòng nào thì trả phí khảo sát.
 */
export function jobDue(approvedAmount: number, discount: number, inspectionFee: number, compensation = 0): number {
  return (approvedAmount > 0 ? Math.max(0, approvedAmount - discount) : inspectionFee) - compensation;
}

/** Tiền cọc tối thiểu trước khi xếp chuyến chở (BR-17): phần trăm tiền đã duyệt sau giảm giá, làm tròn lên nghìn đồng. */
export function depositRequired(approvedAmount: number, discount: number, percent: number): number {
  if (percent <= 0 || approvedAmount <= 0) return 0;
  return Math.ceil((Math.max(0, approvedAmount - discount) * percent) / 100 / 1000) * 1000;
}

/** Ngày yyyy-mm-dd theo múi giờ (không phụ thuộc múi giờ của máy). */
export function dayOf(ms: number, timeZone?: string): string {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: timeZone || undefined, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(ms));
  const get = (k: string) => p.find((x) => x.type === k)!.value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}

/** Ngày giờ (yyyy-mm-dd hh:mm, 24 giờ) theo múi giờ cho trước; không có thì theo giờ máy. */
export function dateTimeOf(ms: number, timeZone?: string): string {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: timeZone || undefined, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(ms));
  const get = (k: string) => p.find((x) => x.type === k)!.value;
  return `${get('year')}-${get('month')}-${get('day')} ${get('hour')}:${get('minute')}`;
}

/** Hoa hồng một dòng dịch vụ (BR-22): phần trăm trên tiền sau giảm giá, hoặc cố định theo số lượng. */
export function lineCommission(kind: CommissionKind, value: number, amountAfterDiscount: number, qty: number): number {
  return kind === 'percent' ? Math.round((amountAfterDiscount * Math.min(value, 100)) / 100) : value * qty;
}

/** Chia giảm giá cho các dòng theo tỷ lệ tiền, tổng khớp từng đồng. */
export function splitDiscount(amounts: number[], discount: number): number[] {
  const total = amounts.reduce((a, b) => a + b, 0);
  if (!total || !discount) return amounts.map(() => 0);
  const parts = amounts.map((a) => Math.floor((a * discount) / total));
  let rest = discount - parts.reduce((a, b) => a + b, 0);
  const order = amounts.map((a, i) => [a, i] as const).sort((x, y) => y[0] - x[0]);
  for (let k = 0; rest > 0; k = (k + 1) % order.length, rest--) {
    const i = order[k]![1];
    parts[i] = parts[i]! + 1;
  }
  return parts;
}

/** Giá vốn bình quân gia quyền sau khi nhập thêm (BR-13), làm tròn đồng. */
export function movingAverageCost(stock: number, cost: number, inQty: number, inCost: number): number {
  const base = Math.max(stock, 0);
  if (base + inQty <= 0) return inCost;
  return Math.round((base * cost + inQty * inCost) / (base + inQty));
}

/** Thể tích lít → m³ một chữ số thập phân (số, để hiển thị). */
export const toM3 = (liters: number) => Math.round(liters / 100) / 10;

// ---------- gợi ý báo giá theo xe, khối lượng, nhân công (BR-08)
export interface QuotePlanInput {
  /** Tổng thể tích đồ, lít. */
  volumeL: number;
  /** Thể tích thùng xe dự kiến, lít. */
  capacityL: number;
  distanceKm: number;
  freeKm: number;
  fromFloor: number;
  fromElevator: boolean;
  toFloor: number;
  toElevator: boolean;
  litersPerWorker: number;
  /** Số món cần tháo lắp. */
  disassembly: number;
}
export type QuotePlan = Record<ServiceUnit, number>;
/** Tầng phải khiêng bộ: tầng 1 (trệt) không tính, có thang máy không tính. */
export const stairFloors = (floor: number, elevator: boolean) => (elevator ? 0 : Math.max(0, floor - 1));
/**
 * Số lượng gợi ý cho từng đơn vị dịch vụ: số chuyến xe = thể tích / thùng xe (làm tròn lên, tối thiểu 1);
 * nhân công = thể tích / khối lượng một người (tối thiểu 2); tầng đi bộ cả hai đầu; km vượt quá km đã tính trong giá, nhân số chuyến.
 */
export function suggestQuantities(i: QuotePlanInput): QuotePlan {
  const trips = Math.max(1, Math.ceil(i.volumeL / Math.max(1, i.capacityL)));
  return {
    trip: trips,
    m3: Math.max(1, Math.ceil(i.volumeL / 1000)),
    worker: Math.max(2, Math.ceil(i.volumeL / Math.max(1, i.litersPerWorker))),
    floor: stairFloors(i.fromFloor, i.fromElevator) + stairFloors(i.toFloor, i.toElevator),
    km: Math.max(0, i.distanceKm - i.freeKm) * trips,
    hour: 0,
    item: i.disassembly,
    other: 0,
  };
}
