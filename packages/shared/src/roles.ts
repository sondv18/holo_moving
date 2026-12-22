// SPDX-License-Identifier: GPL-3.0-or-later
// Vai trò và quyền của dịch vụ chuyển nhà (docs/02-dac-ta.md mục 9).

export type SystemRole = 'owner' | 'manager' | 'dispatcher' | 'tech' | 'storekeeper';
export const SYSTEM_ROLES: SystemRole[] = ['owner', 'manager', 'dispatcher', 'tech', 'storekeeper'];

export const ROLE_LABELS: Record<SystemRole, string> = {
  owner: 'Chủ cơ sở',
  manager: 'Quản lý',
  dispatcher: 'Tiếp nhận, điều phối',
  tech: 'Tài xế, thợ bốc xếp',
  storekeeper: 'Thủ kho vật tư',
};

export type Permission =
  | 'job.view' // xem đơn, bảng việc, lịch chuyến
  | 'job.create' // nhận yêu cầu, sửa thông tin đơn, danh sách đồ
  | 'job.work' // khảo sát, báo giá, cập nhật tiến độ, ghi hỏng / mất
  | 'job.assign' // đổi trưởng đội của đơn
  | 'job.approve' // ghi nhận khách duyệt báo giá, phát sinh
  | 'job.accept' // bàn giao, thu tiền, cọc
  | 'job.price' // sửa giá khác bảng giá, giảm giá, quyết định bồi thường
  | 'job.cancel' // hủy đơn, hoàn tiền
  | 'dispatch.manage' // xếp chuyến, phân xe và đội, đổi giờ, hủy chuyến, sửa giờ công
  | 'visit.work' // check-in / check-out, kiểm đếm, chi phí chuyến của mình
  | 'cod.remit' // đối soát tài xế: nhận tiền thu hộ, hoàn chi phí đã ứng
  | 'part.issue' // xuất / hoàn vật tư đóng gói theo đơn
  | 'stock.manage' // danh mục vật tư, nhập kho, điều chỉnh tồn
  | 'cash.manage' // thu chi, kiểm két
  | 'payroll.view_all'
  | 'payroll.manage'
  | 'payroll.close'
  | 'report.view'
  | 'customer.manage'
  | 'catalog.manage' // bảng giá dịch vụ, xe, nhân viên, kỹ năng, khu vực
  | 'settings.manage'
  | 'users.manage';

const MATRIX: Record<SystemRole, Permission[]> = {
  owner: [
    'job.view',
    'job.create',
    'job.work',
    'job.assign',
    'job.approve',
    'job.accept',
    'job.price',
    'job.cancel',
    'dispatch.manage',
    'visit.work',
    'cod.remit',
    'part.issue',
    'stock.manage',
    'cash.manage',
    'payroll.view_all',
    'payroll.manage',
    'payroll.close',
    'report.view',
    'customer.manage',
    'catalog.manage',
    'settings.manage',
    'users.manage',
  ],
  manager: [
    'job.view',
    'job.create',
    'job.work',
    'job.assign',
    'job.approve',
    'job.accept',
    'job.price',
    'job.cancel',
    'dispatch.manage',
    'visit.work',
    'cod.remit',
    'part.issue',
    'stock.manage',
    'cash.manage',
    'payroll.view_all',
    'payroll.manage',
    'report.view',
    'customer.manage',
  ],
  dispatcher: ['job.view', 'job.create', 'job.assign', 'job.approve', 'job.accept', 'dispatch.manage', 'visit.work', 'cod.remit', 'customer.manage'],
  tech: ['job.view', 'job.work', 'job.approve', 'job.accept', 'visit.work', 'part.issue'],
  storekeeper: ['job.view', 'part.issue', 'stock.manage'],
};

export function roleCan(role: SystemRole, p: Permission): boolean {
  return MATRIX[role]?.includes(p) ?? false;
}

export function permissionsOf(role: SystemRole): Permission[] {
  return [...(MATRIX[role] ?? [])];
}

export const isOwner = (r: SystemRole) => r === 'owner';
