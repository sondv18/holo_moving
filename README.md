# HOLO Moving

Phần mềm quản lý **dịch vụ chuyển nhà trọn gói**: **đơn chuyển nhà nhiều trạng thái** từ lúc khách gọi tới lúc bàn giao ở nơi mới, **danh sách đồ** (phòng, số lượng, thể tích, dễ vỡ, cần tháo lắp, giá trị khai), khảo sát, **báo giá theo chuyến xe, m³, nhân công, tầng đi bộ, km** có gợi ý từ danh sách đồ, khách duyệt từng hạng mục, cọc tối thiểu trước khi chở, **lịch chuyến** cho xe tải, tài xế và đội bốc xếp có **chống trùng lịch người và xe**, kiểm đếm đồ lúc bốc và lúc giao, chi phí chuyến, phát sinh có khách đồng ý, hỏng mất và bồi thường, đối soát tài xế, vật tư đóng gói, tiền công, thu chi, báo cáo. Chạy trên máy Windows không cần mạng (điện thoại, máy tính bảng vào qua Wi-Fi) hoặc trên VPS gắn tên miền để tài xế và thợ bốc xếp mở lịch trên điện thoại.

Giấy phép: GPL-3.0-or-later. Cùng khuôn với HOLO POS, HOLO Repair và HOLO Content.

## Cách dùng

```
Nhận yêu cầu (danh sách đồ) → Hẹn khảo sát → Khảo sát → Báo giá → Khách duyệt (đã chốt) → Cọc
  → Xếp chuyến (xe, tài xế, đội) → Đóng gói → Chuyến chở: bốc lên xe, giao tới nơi (kiểm đếm) → Lắp đặt, sắp xếp
  → Chờ bàn giao → Bàn giao, thu tiền → Đối soát tài xế
```

Quy tắc nghiệp vụ: [docs/02-dac-ta.md](docs/02-dac-ta.md). Kế hoạch các giai đoạn: [docs/03-ke-hoach.md](docs/03-ke-hoach.md).

## Trạng thái

Bản 0.1.0: nhận yêu cầu (khách cũ theo số điện thoại, địa chỉ đi và đến, tầng, thang máy, quãng đường, khu vực, lối vào và chỗ đỗ xe tải, danh sách đồ, ưu tiên, ngày khách muốn chuyển, cọc), mã đơn `CN-yyMMdd-NNN`, chuyến khảo sát, báo giá theo bảng giá dịch vụ (chuyến xe, m³, nhân công, tầng đi bộ, km vượt, giờ chờ, món tháo lắp, vật tư đóng gói) có nút gợi ý số lượng từ danh sách đồ, khách duyệt từng hạng mục và ghi kênh đồng ý, phí khảo sát khi khách thôi chuyển, cọc tối thiểu theo phần trăm trước chuyến chở, lịch chuyến theo ngày và tuần cho từng người và từng xe, gợi ý người rảnh / đúng kỹ năng / đúng khu vực và gợi ý xe vừa đủ chở, chống trùng lịch người và xe có thời gian quay xe, đổi chuyến có lý do, check-in / check-out tính giờ công, kiểm đếm từng món lúc bốc và lúc giao, giao thiếu tự tạo yêu cầu bồi thường, ảnh, chi phí chuyến (nhiên liệu, phí đường, gửi xe; tài xế ứng hoặc cơ sở trả), phát sinh (chờ, đường xa, tầng, khác), hỏng mất và bồi thường có quyết định của quản lý, bàn giao có người nhận ký và thu tiền (VietQR), đối soát tài xế (tiền thu hộ trừ chi phí đã ứng), kho vật tư đóng gói giá vốn bình quân, tiền công (hoa hồng, giờ công, lương cứng, thưởng, phạt, tạm ứng, chốt kỳ), khách hàng, thu chi và kiểm két, báo cáo (doanh thu, lãi gộp, theo người, công suất xe, nhiên liệu so định mức, hỏng mất bồi thường, lãi từng đơn) và Excel, 5 vai trò, sáng/tối, tiếng Việt/English, tour hướng dẫn.

## Chạy khi phát triển

Cần Node 26 và pnpm 10.

```bash
pnpm install
pnpm dev          # máy chủ :48350 (tsx watch) + giao diện Vite :5180
pnpm typecheck && pnpm lint && TZ=UTC pnpm test
pnpm build        # apps/web/dist + apps/server/dist/main.cjs
```

Chạy bản đã build:

```bash
MV_WEB_DIR=apps/web/dist node apps/server/dist/main.cjs
```

Mở trình duyệt tại địa chỉ máy chủ in ra, tạo tài khoản chủ cơ sở. Dữ liệu mẫu để thử (thư mục dữ liệu trống): `node scripts/demo.mjs http://127.0.0.1:48350 <file ghi tài khoản>` (mật khẩu sinh ngẫu nhiên, ghi vào file, không in ra màn hình; `MV_DEMO_OWNER_PASSWORD` đặt sẵn mật khẩu chủ cơ sở). Tên người, địa chỉ, số điện thoại, biển số trong dữ liệu mẫu đều là giả.

## Cài trên VPS

```bash
curl -fsSL https://raw.githubusercontent.com/sondv18/holo_moving/main/deploy/install.sh -o install.sh
sudo bash install.sh
```

Docker + Caddy (HTTPS tự động), sao lưu hằng ngày. Chi tiết: [docs/04-cai-dat-vps.md](docs/04-cai-dat-vps.md).

## Biến môi trường

| Biến | Ý nghĩa | Mặc định |
|---|---|---|
| `MV_DATA_DIR` | Thư mục dữ liệu (file cơ sở dữ liệu, `secret.key`, log) | `%LOCALAPPDATA%\MovingHoloAI\data` hoặc `~/.local/share/MovingHoloAI/data` |
| `MV_PORT` | Cổng | 48350 (chế độ máy tự tìm cổng trống) |
| `MV_WEB_DIR` | Thư mục giao diện đã build | — |
| `MV_SECRET` | Chuỗi bí mật để mã hóa thông tin nhạy cảm (nên đặt trên VPS); nếu trống tự sinh `secret.key` | — |
| `MV_MODE` | `desktop` hoặc `server` (VPS) | desktop |
| `MV_PUBLIC_HOSTS` | Tên miền được phép (chế độ server) | — |
| `MV_SETUP_TOKEN` | Mã bắt buộc khi tạo tài khoản chủ trên VPS | sinh ngẫu nhiên, in ra log và file `setup-token.txt` |
| `MV_HOST`, `MV_ALLOW_LAN` | Địa chỉ lắng nghe (server); cho máy khác trong LAN truy cập (desktop) | 127.0.0.1 ở desktop, 0.0.0.0 ở server |
| `MV_SECURE_COOKIE`, `MV_TRUST_PROXY` | Cookie chỉ qua HTTPS; IP proxy tin cậy (sau Caddy/Nginx) | 1; loopback,uniquelocal |
| `MV_BACKUP_DIR`, `MV_BACKUP_KEEP` | Thư mục sao lưu hằng ngày; số bản giữ lại | `<dữ liệu>/backups`; 14 |

## Cấu trúc

```
apps/server     Fastify 5 + node:sqlite, API /api/v1
apps/web        React 19 + Vite + Tailwind 4 + TanStack Query
packages/shared Kiểu dữ liệu, Zod, vai trò/quyền, bản dịch
tests           Test API bằng vitest
docs            Mô tả, đặc tả, kế hoạch
```

Tài liệu chi tiết: [docs/README.md](docs/README.md).

## Miễn trừ trách nhiệm, điều khoản bổ sung, bảo mật

HOLO Moving được cung cấp **nguyên trạng, không có bảo hành**. Tác giả chỉ chịu trách nhiệm về bản phát hành chính thức tại kho mã này; **bản do người khác sửa đổi, đóng gói lại hoặc tải từ nguồn khác thuộc trách nhiệm của người sửa đổi, phân phối**, kể cả lỗi bảo mật do họ gây ra.

- [MIEN-TRU-TRACH-NHIEM.md](MIEN-TRU-TRACH-NHIEM.md): miễn trừ trách nhiệm (tiếng Việt, có tóm tắt tiếng Anh).
- [DIEU-KHOAN-BO-SUNG.md](DIEU-KHOAN-BO-SUNG.md): điều khoản bổ sung theo Điều 7 GPL-3 (bản sửa đổi phải ghi rõ, không dùng tên và thương hiệu HOLO, bồi hoàn).
- [SECURITY.md](SECURITY.md): cơ chế bảo mật và cách báo lỗ hổng (báo riêng, không mở issue công khai).

The additional terms under GPLv3 section 7 in `DIEU-KHOAN-BO-SUNG.md` apply to this program and all modified versions.
