# 01 · Mô tả sản phẩm — HOLO Moving

> Phần mềm quản lý **dịch vụ chuyển nhà trọn gói**: nhà ở, căn hộ, văn phòng nhỏ. Một đơn chuyển nhà đi từ lúc khách gọi, qua khảo sát, báo giá, cọc, xếp chuyến cho xe tải và đội bốc xếp, đóng gói, chở, đếm đồ lúc bốc và lúc giao, lắp đặt, tới bàn giao, thu tiền và đối soát với tài xế. Miễn phí, mã nguồn mở (GPL-3.0-or-later).

## 1. Vấn đề

Cơ sở chuyển nhà nhỏ thường điều phối bằng điện thoại, nhóm chat và sổ tay:

- **Báo giá cảm tính.** Không có danh sách đồ, không biết bao nhiêu m³, cần mấy chuyến xe, mấy người, bao nhiêu tầng phải khiêng bộ; báo thấp thì lỗ, báo cao thì mất khách.
- **Xe và người chồng lịch.** Một xe nhận hai đơn cùng buổi, một thợ bốc xếp được gọi cho hai nhà; chuyến trước kéo dài, chuyến sau trễ.
- **Mất, hỏng đồ không rõ ai chịu.** Không đếm đồ lúc bốc và lúc giao, tới nơi thiếu một thùng không ai biết mất ở đâu; khách đòi bồi thường, cơ sở không có căn cứ.
- **Phát sinh cãi nhau.** Chờ thang máy hai tiếng, xe phải đỗ xa, thêm tầng đi bộ; không ghi khách đồng ý lúc nào, qua kênh nào.
- **Tiền tài xế cầm thất lạc.** Tài xế thu tiền mặt của khách, tự ứng tiền xăng, phí đường; cuối ngày không ai biết ai còn giữ bao nhiêu.
- **Không biết lãi thật.** Nhiên liệu, phí đường, vật tư đóng gói, giờ công, bồi thường nằm rải rác; không biết đơn nào lãi, xe nào chạy ít, xe nào hao nhiên liệu.
- **Khách hủy sau khảo sát.** Đi khảo sát mất buổi nhưng không thu được gì vì không có phí khảo sát rõ ràng.

## 2. Giải pháp

```
Nhận yêu cầu (danh sách đồ) → Hẹn khảo sát → Khảo sát → Báo giá → Khách duyệt (đã chốt) → Cọc
  → Xếp chuyến (xe, tài xế, đội) → Đóng gói → Chuyến chở: bốc lên xe, giao tới nơi → Lắp đặt, sắp xếp
  → Chờ bàn giao → Bàn giao, thu tiền → Đối soát tài xế
```

1. **Nhận yêu cầu trong một màn:** khách (tự nhận khách cũ theo số điện thoại), địa chỉ đi và địa chỉ đến, tầng và thang máy ở hai đầu, quãng đường, khu vực, lối vào và chỗ đỗ xe tải, loại yêu cầu (chuyển nhà trọn gói, chuyển văn phòng, chỉ thuê xe), mức ưu tiên, ngày khách muốn chuyển, cọc. Mã đơn `CN-yyMMdd-NNN`.
2. **Danh sách đồ:** từng món có phòng, số lượng, thể tích, dễ vỡ, cần tháo lắp, giá trị khách khai; tổng m³ tự cộng. Sửa tự do tới lúc khách chốt, sau đó phải ghi lý do.
3. **Khảo sát và báo giá:** chuyến khảo sát có giờ và người đi; báo giá theo bảng giá dịch vụ (chuyến xe, m³, nhân công, tầng đi bộ, km vượt, giờ chờ, món tháo lắp) và vật tư đóng gói. Nút **gợi ý** tự tính số chuyến xe, số người, số tầng phải khiêng, số km vượt từ danh sách đồ, tầng, thang máy, quãng đường và thùng xe.
4. **Khách duyệt từng hạng mục**, ghi kênh đồng ý (tại nơi chuyển, gọi điện, tin nhắn). Khách thôi chuyển sau khảo sát thì thu **phí khảo sát**.
5. **Cọc tối thiểu** theo phần trăm tiền đã duyệt (Cài đặt) trước khi được xếp chuyến chở.
6. **Lịch chuyến:** mỗi người một hàng, mỗi xe một hàng theo giờ; đơn chưa có chuyến ở bên trái. Phần mềm **gợi ý** người rảnh, đúng kỹ năng, đúng khu vực, ít việc và **xe vừa đủ chở** hết đồ còn lại; **chặn trùng lịch người và xe**, tính cả thời gian quay xe. Đổi chuyến phải ghi lý do.
7. **Check-in, check-out** từng chuyến: tính phút công từng người trong đội, tiền giờ công theo đơn giá từng người; trễ giờ tô đỏ.
8. **Kiểm đếm theo chuyến:** số món bốc lên xe và số món giao tới nơi của từng chuyến; bốc vượt thùng xe thì cảnh báo; giao thiếu phải ghi lý do và tự tạo **yêu cầu bồi thường**. Ảnh khảo sát, lúc bốc, lúc giao, hỏng mất.
9. **Chi phí chuyến:** nhiên liệu (có số lít), phí đường, gửi xe; tài xế ứng thì hoàn khi đối soát, cơ sở trả thì ghi chi ngay.
10. **Phát sinh** (chờ, đường xa, tầng đi bộ, khác) giá theo bảng giá, ghi kênh khách đồng ý và lý do.
11. **Hỏng, mất và bồi thường:** ghi theo món, quản lý quyết định chấp nhận hay từ chối; tiền bồi thường trừ vào số khách phải trả (hoặc hoàn lại nếu đã trả đủ), có thể trừ vào tiền công người chịu trách nhiệm.
12. **Bàn giao:** người nhận phía khách ký, thu đủ số còn lại (nhiều cách trả, VietQR), in biên bản bàn giao có số món đã giao, hỏng, mất. Hoa hồng chốt lúc bàn giao.
13. **Đối soát tài xế:** tiền mặt tài xế thu ở nơi đến chưa vào két cho tới khi đối soát; thực nộp = tiền thu hộ − chi phí đã ứng.
14. **Vật tư đóng gói:** thùng carton, màng PE, xốp, băng keo xuất theo đơn, hoàn phần thừa, giá vốn bình quân, nhập kho, kiểm kê.
15. **Tiền công, thu chi, báo cáo:** doanh thu, lãi gộp, theo người, công suất xe, nhiên liệu so định mức, hỏng mất và bồi thường, lãi từng đơn; xuất Excel.
16. **Lưu vết:** mọi lần đổi trạng thái, đổi chuyến, sửa giờ công, giảm giá, phát sinh, quyết định bồi thường, hủy đều ghi người, thời điểm, lý do.

## 3. Hai cách chạy

| | Chạy trên máy | Chạy trên VPS |
|---|---|---|
| Cài đặt | Bộ cài Windows `MovingHoloAI-Setup.exe` | Docker, xem `04-cai-dat-vps.md` |
| Dữ liệu | `%LOCALAPPDATA%\MovingHoloAI\data` | Thư mục `/data` của container |
| Dùng nhiều máy | Bật chia sẻ mạng LAN | Truy cập qua tên miền, HTTPS; tài xế và thợ bốc xếp mở trên điện thoại |

## 4. Ai dùng

| Vai trò | Việc chính |
|---|---|
| Chủ cơ sở | Mọi việc, cài đặt, tài khoản, bảng giá, xe, chốt kỳ tiền công |
| Quản lý | Điều phối, sửa giá, giảm giá, quyết định bồi thường, hủy đơn, kho, thu chi, báo cáo |
| Tiếp nhận, điều phối | Nhận yêu cầu, danh sách đồ, xếp chuyến, phân xe và đội, đổi chuyến, ghi nhận khách duyệt và phát sinh, bàn giao, đối soát tài xế |
| Tài xế, thợ bốc xếp | Lịch chuyến của mình, check-in / check-out, khảo sát, báo giá, kiểm đếm, chi phí chuyến, ghi hỏng mất, xuất vật tư, bàn giao, thu tiền tại nơi đến |
| Thủ kho vật tư | Danh mục vật tư đóng gói, nhập kho, kiểm kê, xuất vật tư theo đơn |

## 5. Phạm vi

- **Bản 0.1 (đã làm):** toàn bộ vòng đời đơn chuyển nhà ở mục 2, điều phối chuyến và chống trùng lịch người và xe, giờ công, kiểm đếm, chi phí chuyến, phát sinh, bồi thường, đối soát tài xế, kho vật tư đóng gói, tiền công, thu chi, báo cáo, Excel, sao lưu, tiếng Việt và tiếng Anh.
- **Sau 0.1:** giao diện điện thoại gọn cho tài xế (vị trí khi check-in, khách ký trên màn hình, chụp ảnh nhanh), bản đồ và tuyến đi, tính quãng đường tự động, nhắn tin báo khách, khách duyệt báo giá bằng đường dẫn, kho chứa đồ gửi tạm, nhiều chi nhánh, quản lý hạn đăng kiểm và chi phí sửa xe theo từng xe.

## 6. Khuôn cho các phần mềm khác

Phần **điều phối chuyến** (chuyến có xe, tài xế và đội; chống trùng lịch người và xe có thời gian quay xe; gợi ý theo kỹ năng, khu vực và thùng xe; check-in / check-out, giờ công; kiểm đếm theo chuyến; chi phí chuyến; đối soát tài xế) là khuôn cho **HOLO Delivery**. Chỗ cần đổi khi nhân bản: trạng thái đơn và bảng chuyển (`JOB_FLOW` trong `packages/shared/src/service.ts`), loại chuyến (`VISIT_KINDS` trong `packages/shared/src/dispatch.ts`), nhãn và mẫu in. Xem `03-ke-hoach.md`.
