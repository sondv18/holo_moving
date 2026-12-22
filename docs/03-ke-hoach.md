# 03 · Kế hoạch xây dựng — HOLO Moving

Nguyên tắc:
- **Dựng từ khuôn HOLO**: sao chép phần mềm dịch vụ tại nhà cùng khuôn (đơn nhiều trạng thái, điều phối đội, chống trùng lịch, check-in / check-out, giờ công, tiền thu hộ, vật tư, tiền công, thu chi), giữ đăng nhập, phân quyền, i18n, giao diện sáng / tối và màu, tour hướng dẫn, launcher Windows, bộ cài, Docker, CI, sao lưu; đổi ngành sang **chuyển nhà trọn gói**, thêm **danh sách đồ**, **xe tải**, **kiểm đếm theo chuyến**, **chi phí chuyến**, **phát sinh**, **bồi thường** và **đối soát tài xế**.
- **Mỗi giai đoạn kết thúc bằng một bản dùng được.**
- Quy tắc nghiệp vụ lấy theo mã trong `02-dac-ta.md`; test đặt tên theo mã (ví dụ `BR-31 chống trùng lịch người và xe`).
- Giấy phép và miễn trừ bắt buộc theo khuôn: `MIEN-TRU-TRACH-NHIEM.md`, `DIEU-KHOAN-BO-SUNG.md`, `SECURITY.md`, ô đồng ý điều khoản ở màn Thiết lập lần đầu.
- **Phần điều phối chuyến là khuôn cho HOLO Delivery**: chuyến (`visits`) có xe và tài xế, đội đi (`visit_staff`), chống trùng lịch người và xe có thời gian quay xe, gợi ý người và xe, check-in / check-out, giờ công, kiểm đếm (`trip_items`), chi phí chuyến (`trip_costs`), đối soát tài xế. Mã nằm gọn trong `packages/shared/src/dispatch.ts` (kiểu, quy tắc thuần: trùng giờ, giờ công, gợi ý, định mức nhiên liệu, công suất xe), `apps/server/src/app/dispatch.ts` (nghiệp vụ), `apps/web/src/pages/Dispatch.tsx`, `apps/web/src/pages/Cod.tsx` và `apps/web/src/components/Visits.tsx` (giao diện), test `tests/dispatch.test.ts`. Ngành mới chỉ cần đổi trạng thái đơn, loại chuyến và nhãn, giữ nguyên phần này.

## Tên

| | Giá trị |
|---|---|
| Tên hiển thị | HOLO Moving |
| Tên kỹ thuật (exe, thư mục dữ liệu, registry, mutex) | `MovingHoloAI` |
| Repo | GitHub `sondv18/holo_moving` (thư mục máy `D:/ai_code/holo_moving`) |
| Thư mục dữ liệu Windows | `%LOCALAPPDATA%\MovingHoloAI\data` |
| Tiền tố biến môi trường | `MV_` (`MV_DATA_DIR`, `MV_WEB_DIR`, `MV_PORT`, `MV_MODE`, `MV_ALLOW_LAN`, `MV_PUBLIC_HOSTS`, `MV_SECRET`…) |
| Khóa localStorage | `mv.` (`mv.lang`, `mv.mode`, `mv.accent`, `mv.menu`, `mv.nav`); hướng dẫn `holo.onb.v1:moving:shop:<mã người dùng>` |
| Gói | `@moving/shared`, `@moving/web`, `@moving/server` |
| Cổng mặc định | 48350 |
| Cookie phiên | `mvsid` (`SESSION_COOKIE` trong `apps/server/src/http/app.ts`). Cookie không phân biệt cổng: mỗi bản sao **phải đổi tên cookie**, nếu trùng thì các phần mềm HOLO chạy cùng 127.0.0.1 sẽ đăng xuất lẫn nhau |
| Mã đơn | `CN-yyMMdd-NNN` |
| Phiên bản | 0.1.0 |
| Ảnh Docker | `ghcr.io/sondv18/holo_moving` |
| Thư mục cài trên VPS | `/opt/moving-holoai` |

> Đã phát hành thì **không đổi tên kỹ thuật** (thư mục dữ liệu, exe, registry, tên file cơ sở dữ liệu): máy đã cài sẽ mất dữ liệu. Chỉ đổi tên hiển thị.

## Giai đoạn 0 — Dựng khung (xong)

- Sao chép khuôn (bỏ `node_modules`, `release`, `.git`, dữ liệu) → đổi tên theo bảng trên, phiên bản 0.1.0, bỏ ghi chú phát hành cũ.
- Vai trò owner (chủ cơ sở) / manager (quản lý) / dispatcher (tiếp nhận, điều phối) / tech (tài xế, thợ bốc xếp) / storekeeper (thủ kho vật tư) và bảng quyền mục 9 của `02-dac-ta.md`.

**Xong khi:** typecheck, lint, test, build qua; đăng nhập được.

## Giai đoạn 1 — Lõi chuyển nhà và điều phối chuyến → bản 0.1.0 (xong)

| STT | Màn hình / phần | Quy tắc |
|---|---|---|
| 1 | Nhận yêu cầu (`/jobs/new`): khách, địa chỉ đi và đến, tầng, thang máy, km, khu vực, kỹ năng, lối vào, yêu cầu, ưu tiên, ngày khách muốn chuyển, danh sách đồ, cọc | BR-01 → BR-05, BR-17, BR-38 |
| 2 | Danh sách đơn (`/jobs`): nhóm trạng thái, chưa có chuyến, trễ giờ, khu vực, ưu tiên, người phụ trách, tìm, Excel | BR-15 |
| 3 | Lịch chuyến (`/dispatch`): ngày / tuần theo người và theo xe, đơn chưa có chuyến, bấm chỗ trống để xếp, gợi ý người và xe, chống trùng lịch | BR-30 → BR-32 |
| 4 | Chi tiết đơn (`/jobs/:id`): danh sách đồ và số đã bốc / đã giao, chuyến và giờ công (xếp, đổi, hủy, check-in, check-out, sửa giờ công), kiểm đếm, chi phí chuyến, báo giá có gợi ý, khách duyệt, phát sinh, hỏng mất và bồi thường, xuất / hoàn vật tư, cọc, bàn giao, hủy, ảnh, lịch sử | BR-06 → BR-18, BR-20 → BR-22, BR-34, BR-37 → BR-41 |
| 5 | Xe tải (`/vehicles`) | BR-30, BR-36 |
| 6 | Đối soát tài xế (`/cod`) | BR-33, BR-41 |
| 7 | Bảng đơn, kho vật tư đóng gói, in phiếu nhận yêu cầu / báo giá / biên bản bàn giao | BR-11 → BR-13 |
| 8 | Tổng quan và báo cáo (doanh thu, lãi gộp, theo người, công suất xe, nhiên liệu so định mức, hỏng mất bồi thường, phản hồi, đúng giờ, lãi từng đơn), Excel | BR-25, BR-36 |
| 9 | Tiền công có giờ công, khoản trừ do bồi thường, chốt kỳ | TC-01 → TC-07 |
| 10 | Khách hàng, nhân viên (lái xe tải, kỹ năng, khu vực, đơn giá giờ), thu chi, cài đặt (phí khảo sát, phần trăm cọc, km miễn phí, lít mỗi người, giờ chạy xe, thời gian quay xe, thời lượng chuyến, bảng giá dịch vụ, kỹ năng, khu vực) | |
| 11 | Tiếng Anh đầy đủ, tour hướng dẫn và nút ❓, dữ liệu mẫu `scripts/demo.mjs` | |

**Xong khi:** typecheck, lint, `TZ=UTC pnpm test`, build qua; chạy thử trên trình duyệt ở cổng 48350 với dữ liệu mẫu (sáng / tối, tiếng Anh).

## Giai đoạn 2 — sau 0.1

- Giao diện điện thoại gọn cho tài xế và thợ bốc xếp (PWA): chuyến của tôi, check-in kèm vị trí, kiểm đếm bằng quét mã dán trên thùng, chụp ảnh nhanh, khách ký bàn giao trên màn hình.
- Bản đồ và tuyến đi trong ngày; tính quãng đường giữa hai địa chỉ và thời gian quay xe theo khoảng cách thay cho một số phút cố định.
- Nhắn tin báo khách: đã hẹn khảo sát, xe đang tới, báo giá; khách duyệt báo giá và phát sinh bằng đường dẫn.
- Kho chứa đồ gửi tạm (lưu kho theo ngày, phí lưu kho).
- Quản lý xe: hạn đăng kiểm, bảo hiểm, lịch thay dầu, chi phí sửa xe theo từng xe.
- Nhiều chi nhánh; nhà cung cấp, công nợ nhập vật tư.
- Bộ cài Windows và ảnh Docker bản 0.1 (CI khi tạo repo).

## Chạy khi phát triển

```bash
export PATH="/d/ai_code/pos_local/.tools/node:$PATH"
pnpm install
pnpm dev                       # máy chủ + giao diện
pnpm typecheck && pnpm lint && TZ=UTC pnpm test && pnpm build
# Chạy bản đã build với dữ liệu mẫu (thư mục dữ liệu trống):
MV_DATA_DIR=/tmp/mv MV_WEB_DIR=apps/web/dist node apps/server/dist/main.cjs
# MV_DEMO_OWNER_PASSWORD đặt mật khẩu chủ cơ sở; các tài khoản khác ghi vào file, không in ra màn hình
node scripts/demo.mjs http://127.0.0.1:48350 /tmp/mv/tai-khoan-mau.txt
```
