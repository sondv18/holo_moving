// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { countWords, depositRequired, fuelNorm, jobDue, laborMinutes, laborPay, movingAverageCost, normalizeSearch, overlaps, rankVehicles, roleCan, splitDiscount, suggestQuantities, translate, utilization } from './index.ts';

describe('shared', () => {
  it('chuẩn hóa tìm kiếm và đếm chữ tiếng Việt', () => {
    expect(normalizeSearch('  Đường  Phố Hà Nội ')).toBe('duong pho ha noi');
    expect(countWords('Tủ lạnh hai cánh, bọc xốp')).toBe(6);
  });

  it('quyền theo vai trò (đặc tả mục 9)', () => {
    expect(roleCan('owner', 'settings.manage')).toBe(true);
    expect(roleCan('manager', 'job.cancel')).toBe(true);
    expect(roleCan('manager', 'settings.manage')).toBe(false);
    expect(roleCan('dispatcher', 'job.create')).toBe(true);
    expect(roleCan('dispatcher', 'dispatch.manage')).toBe(true);
    expect(roleCan('dispatcher', 'job.work')).toBe(false);
    expect(roleCan('tech', 'dispatch.manage')).toBe(false);
    expect(roleCan('tech', 'visit.work')).toBe(true);
    expect(roleCan('tech', 'part.issue')).toBe(true);
    expect(roleCan('storekeeper', 'stock.manage')).toBe(true);
    expect(roleCan('storekeeper', 'visit.work')).toBe(false);
  });

  it('BR-10 BR-16 tiền phải trả; BR-13 giá vốn bình quân; chia giảm giá khớp từng đồng', () => {
    expect(jobDue(0, 0, 50000)).toBe(50000);
    expect(jobDue(500000, 20000, 50000)).toBe(480000);
    // BR-40: bồi thường trừ vào tiền phải trả, có thể âm (phải hoàn khách)
    expect(jobDue(500000, 20000, 50000, 100000)).toBe(380000);
    expect(jobDue(500000, 0, 0, 600000)).toBe(-100000);
    // BR-17: cọc tối thiểu theo phần trăm, làm tròn lên nghìn đồng
    expect(depositRequired(3_333_333, 0, 30)).toBe(1_000_000);
    expect(depositRequired(0, 0, 30)).toBe(0);
    expect(depositRequired(1_000_000, 0, 0)).toBe(0);
    expect(movingAverageCost(10, 100000, 10, 120000)).toBe(110000);
    expect(movingAverageCost(0, 0, 5, 90000)).toBe(90000);
    const s = splitDiscount([100000, 50000, 1], 10001);
    expect(s.reduce((a, b) => a + b, 0)).toBe(10001);
  });

  it('BR-31 trùng lịch tính cả thời gian quay xe; BR-34 giờ công; BR-41 định mức nhiên liệu; BR-36 công suất xe', () => {
    const H = 3_600_000;
    expect(overlaps(8 * H, 10 * H, 10 * H, 11 * H)).toBe(false);
    expect(overlaps(8 * H, 10 * H, 10 * H, 11 * H, 30 * 60_000)).toBe(true);
    expect(overlaps(8 * H, 9 * H, 11 * H, 12 * H, 30 * 60_000)).toBe(false);
    expect(laborMinutes(0, 90 * 60_000 + 29_000)).toBe(90);
    expect(laborPay(90, 60000)).toBe(90000);
    expect(fuelNorm(37, 12)).toBe(4.4);
    expect(utilization(300, 1, 10)).toBe(50);
    expect(utilization(0, 0, 10)).toBe(0);
  });

  it('BR-08 gợi ý số chuyến xe, nhân công, tầng đi bộ, km vượt theo khối lượng', () => {
    const q = suggestQuantities({ volumeL: 21_500, capacityL: 10_000, distanceKm: 25, freeKm: 10, fromFloor: 4, fromElevator: false, toFloor: 12, toElevator: true, litersPerWorker: 5000, disassembly: 3 });
    expect(q).toMatchObject({ trip: 3, m3: 22, worker: 5, floor: 3, km: 45, item: 3, hour: 0 });
    // ít đồ vẫn tối thiểu 1 chuyến, 2 người
    expect(suggestQuantities({ volumeL: 800, capacityL: 10_000, distanceKm: 3, freeKm: 10, fromFloor: 1, fromElevator: false, toFloor: 1, toElevator: false, litersPerWorker: 5000, disassembly: 0 })).toMatchObject({ trip: 1, worker: 2, floor: 0, km: 0 });
  });

  it('BR-30 gợi ý xe: rảnh trước, chở hết một chuyến, xe nhỏ nhất đủ chở', () => {
    const v = (name: string, capacityL: number, free: boolean, fits: boolean) => ({ vehicleId: name, name, plate: '', capacityL, free, fits, conflict: null });
    const r = rankVehicles([v('Lớn', 20000, true, true), v('Bận', 10000, false, true), v('Vừa', 10000, true, true), v('Nhỏ', 5000, true, false)]);
    expect(r.map((x) => x.name)).toEqual(['Vừa', 'Lớn', 'Nhỏ', 'Bận']);
  });

  it('dịch câu có tham số', () => {
    expect(translate('vi', 'Xin chào {name}', { name: 'An' })).toBe('Xin chào An');
  });
});
