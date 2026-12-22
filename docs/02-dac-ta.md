# 02 · Đặc tả nghiệp vụ và kỹ thuật — HOLO Moving

Dịch vụ **chuyển nhà trọn gói**: cơ sở nhận yêu cầu, khảo sát, báo giá, rồi đưa xe tải, tài xế và đội bốc xếp tới chở đồ của khách từ địa chỉ đi tới địa chỉ đến. Phần mềm quản lý đơn chuyển nhà, danh sách đồ, lịch chuyến cho người và xe, chống trùng lịch, giờ công, kiểm đếm đồ, chi phí chuyến, phát sinh, hỏng mất và bồi thường, bàn giao, đối soát tài xế, vật tư đóng gói, tiền công, thu chi và báo cáo.

Tiền lưu **số nguyên đồng**. Thời gian lưu **mili-giây UTC**, hiển thị theo giờ máy; ngày của đơn, chuyến, khoản thu và kỳ tiền công tính theo múi giờ của cơ sở trong Cài đặt. Thể tích lưu **số nguyên lít** (1 m³ = 1000 lít). Máy chủ luôn tự tính lại tiền, giờ công và số đã bốc / đã giao (không tin số do giao diện gửi lên). Test đặt tên theo mã quy tắc (`tests/jobs.test.ts`, `tests/dispatch.test.ts`, `tests/api.test.ts`, `packages/shared/src/shared.test.ts`).

---

## 1. Quy trình nghiệp vụ

```
Nhận yêu cầu → Hẹn khảo sát (chuyến khảo sát) → Check-in: Đang khảo sát → Báo giá → Khách duyệt → Đã chốt, chờ chuyển
   → (cọc tối thiểu) → Xếp chuyến chở → Check-in chuyến chở đầu tiên: Đang chuyển → bốc, giao, kiểm đếm (nhiều chuyến)
   → giao đủ: Chờ bàn giao → Bàn giao, thu tiền → Đã bàn giao → Đối soát tài xế
       khách thôi chuyển sau khảo sát / từ chối hết báo giá → Chờ bàn giao, thu phí khảo sát (BR-10)
       mọi trạng thái chưa bàn giao: Hủy (BR-20)
```

| Trạng thái (`status`) | Nghĩa |
|---|---|
| `new` Mới nhận | Vừa nhận yêu cầu, chưa có chuyến nào |
| `scheduled` Đã hẹn khảo sát | Có chuyến đã xếp, đội chưa tới |
| `surveying` Đang khảo sát | Người khảo sát đã check-in tại địa chỉ đi |
| `quoted` Chờ khách duyệt | Có hạng mục báo giá chờ khách đồng ý |
| `booked` Đã chốt, chờ chuyển | Khách đã duyệt ít nhất một hạng mục; được xếp chuyến chở khi đủ cọc |
| `moving` Đang chuyển | Chuyến chở đầu tiên đã check-in; có thể còn nhiều chuyến |
| `ready` Chờ bàn giao | Đã giao đủ đồ (`result = moved`), hoặc khách thôi chuyển (`result = not_moved`) |
| `done` Đã bàn giao | Người nhận phía khách đã ký, đã thu tiền, chốt hoa hồng. Không sửa được nữa |
| `cancelled` Đã hủy | Hủy trước khi bàn giao |

Bảng chuyển trạng thái bằng tay (`JOB_FLOW`, `packages/shared/src/service.ts`): `scheduled → surveying`; `surveying → ready` (khách thôi chuyển); `booked → moving, ready`; `moving → ready` (chỉ khi đã giao đủ); `ready → moving`. Các bước khác đi qua thao tác riêng: Xếp chuyến đầu tiên (`new → scheduled`), Check-in chuyến khảo sát (`scheduled → surveying`), Lập báo giá (→ `quoted`), Ghi nhận khách duyệt (→ `booked`, hoặc `moving` nếu đã có chuyến chở chạy; từ chối hết → `ready`), Check-in chuyến chở đầu tiên (`booked → moving`), Check-out chuyến chở cuối khi đã giao đủ (`moving → ready` tự động), Bàn giao (→ `done`), Hủy (→ `cancelled`). Hủy chuyến cuối cùng của đơn `scheduled` thì đơn về `new`.

Loại chuyến (`VISIT_KINDS`): **khảo sát**, **đóng gói**, **chuyến chở** (bắt buộc có xe và tài xế), **lắp đặt, sắp xếp**. Trạng thái chuyến: đã xếp, đang chạy, xong, đã hủy.

## 2. Quy tắc nghiệp vụ (BR)

### 2.1. Nhận yêu cầu và danh sách đồ

| Mã | Quy tắc |
|---|---|
| BR-01 | Đơn bắt buộc có khách (tên hoặc số điện thoại), **địa chỉ đi** và **địa chỉ đến**; ghi tầng và thang máy ở hai đầu, quãng đường ước tính (km). Số điện thoại đã có thì gắn vào khách cũ. Khách đang có đơn chưa xong thì **cảnh báo** (không chặn) |
| BR-02 | Mã đơn theo ngày của cơ sở: `CN-yyMMdd-NNN`, tăng dần trong ngày, không trùng |
| BR-03 | Mọi thao tác tạo chứng từ (tạo đơn, xếp chuyến, cọc, thu tiền, xuất kho, nhập kho, phát sinh, ghi hỏng mất, chi phí chuyến, bàn giao, đối soát tài xế) mang `clientKey`; gửi lại cùng khóa trả về kết quả cũ, không tạo thêm, không cọc hai lần |
| BR-04 | Khu vực (của địa chỉ đi) và kỹ năng cần phải có trong danh mục (Cài đặt › Kỹ năng, khu vực). Mức ưu tiên: không gấp, bình thường, gấp, khẩn cấp. Ngày giờ khách muốn chuyển lưu mili-giây UTC |
| BR-05 | Ảnh khảo sát, lúc bốc xếp, lúc giao, hỏng mất: JPEG, PNG hoặc WebP, tối đa 1,5 MB mỗi ảnh (giao diện tự thu nhỏ cạnh dài 1280 px), tối đa 20 ảnh mỗi đơn, gắn được vào chuyến, lưu trong cơ sở dữ liệu (nằm trong bản sao lưu) |
| BR-38 | **Danh sách đồ**: mỗi món có tên, phòng, số lượng (1–999), thể tích mỗi món (lít), dễ vỡ, cần tháo lắp, giá trị khách khai, ghi chú; đơn hiện tổng thể tích. Sửa tự do khi đơn còn Mới nhận, Đã hẹn khảo sát, Đang khảo sát, Chờ khách duyệt; sau khi khách chốt thì bắt buộc lý do. Món đã bốc lên xe hoặc có yêu cầu bồi thường không xóa được và không giảm số lượng dưới số đã bốc |

### 2.2. Trạng thái và lịch sử

| Mã | Quy tắc |
|---|---|
| BR-06 | Chỉ chuyển theo bảng ở mục 1. Mỗi yêu cầu đổi trạng thái gửi kèm trạng thái người dùng đang thấy (`from`); khác trạng thái thật thì báo `409 STALE` để tải lại. Sang Chờ bàn giao từ Đang chuyển chỉ khi mọi món đã giao đủ hoặc đã ghi mất (`409 ITEMS_NOT_DELIVERED`), không còn chuyến đang chạy (`409 VISIT_OPEN`) và không còn hạng mục chờ duyệt |
| BR-07 | Mọi thay đổi ghi `job_events` (chỉ thêm): loại, trạng thái trước và sau, ghi chú, dữ liệu kèm, người làm, thời điểm. Sửa thông tin đơn bắt buộc lý do và lưu giá trị trước khi sửa |
| BR-15 | Chuyến đã qua giờ hẹn mà đội chưa check-in là **trễ giờ**: tô đỏ ở lịch chuyến, danh sách, bảng đơn, tổng quan; có bộ lọc riêng. Đơn mở chưa có chuyến nào đang chờ nằm ở bộ lọc **Chưa có chuyến** |

### 2.3. Điều phối chuyến (khuôn cho HOLO Delivery)

| Mã | Quy tắc |
|---|---|
| BR-30 | Xếp **chuyến** (`visits`): loại chuyến, giờ bắt đầu, giờ kết thúc, **đội đi** 1–10 người, trưởng đội (mặc định người đầu tiên), ghi chú. Chuyến đầu tiên của đơn Mới nhận đưa đơn sang Đã hẹn khảo sát; người đầu tiên thành trưởng đội phụ trách đơn. **Chuyến chở** bắt buộc có **xe** đang dùng và **tài xế** lái được xe tải (`is_driver`); tài xế tự vào đội. Chỉ xếp chuyến chở khi khách đã duyệt báo giá (`409 NOT_BOOKED`). **Gợi ý người** cho một khung giờ (`/dispatch/suggest`): rảnh trước, rồi đúng kỹ năng, đúng khu vực, ít phút việc trong ngày. **Gợi ý xe** (`/dispatch/vehicles`): rảnh trước, chở hết đồ còn lại trong một chuyến, rồi xe nhỏ nhất đủ chở (đỡ tốn nhiên liệu). Khác kỹ năng, khác khu vực, xe nhỏ hơn khối lượng còn lại chỉ là **cảnh báo**, không chặn |
| BR-31 | **Chống trùng lịch người và xe**: một người hoặc một xe không có hai chuyến (đã xếp hoặc đang chạy) chồng nhau, và giữa hai chuyến phải cách ít nhất **thời gian quay xe / di chuyển** (Cài đặt, mặc định 30 phút). Trùng thì máy chủ trả `409 SCHEDULE_CONFLICT` (người) hoặc `409 VEHICLE_CONFLICT` (xe) kèm đơn và giờ bị trùng. Chuyến đã hủy, đã xong không chặn. Một chuyến dài tối đa 12 giờ |
| BR-32 | Đổi giờ, đổi đội, đổi xe của chuyến chưa bắt đầu bắt buộc **lý do**, kiểm trùng lại, ghi lịch sử đơn và nhật ký thao tác (`409 VISIT_STARTED` nếu chuyến đã chạy). Hủy chuyến cũng cần lý do |
| BR-34 | **Giờ công**: người có tên trong đội check-in khi bắt đầu, check-out khi xong; mỗi người một dòng `visit_staff` ghi số phút và tiền giờ công. Chưa check-out chuyến trước thì không check-in chuyến khác (`409 STILL_ON_SITE`); xe đang chạy chuyến khác thì không chạy chuyến mới (`409 VEHICLE_BUSY`). Người không có tên trong đội không check-in được (người có quyền điều phối check-in/out thay được). Sửa số phút cần quyền điều phối và lý do, ghi nhật ký; kỳ lương đã chốt thì khóa |
| — | Lịch theo ngày, tuần của cơ sở (`/schedule`, tối đa 62 ngày): mỗi người một hàng, mỗi xe một hàng; tài xế, thợ bốc xếp thấy chuyến của mình; điều phối thấy tất cả và danh sách đơn chưa có chuyến |

### 2.4. Kiểm đếm, chi phí chuyến, đối soát tài xế

| Mã | Quy tắc |
|---|---|
| BR-39 | **Kiểm đếm theo chuyến chở**: số món **bốc lên xe** (khi chuyến chưa xong) không vượt số khai trừ số các chuyến khác đã bốc; số món **giao tới nơi** (khi chuyến đang chạy) không vượt số chuyến này đã bốc. Đồ đã bốc vượt thể tích thùng xe thì **cảnh báo** (không chặn). Check-out chuyến chở có đồ phải ghi **tên người nhận** ở nơi đến và số km xe chạy; giao thiếu so với số đã bốc thì phải ghi lý do (`409 COUNT_MISMATCH` nếu thiếu lý do), mỗi món thiếu tự thành một **yêu cầu bồi thường (mất)** chờ xử lý. Mọi món giao đủ (hoặc đã ghi mất) và không còn chuyến chở nào chờ thì đơn tự sang Chờ bàn giao |
| BR-41 | **Chi phí chuyến**: nhiên liệu (chỉ loại này ghi số lít), phí đường và cầu, gửi xe và bến bãi, chi phí khác; ghi khi chuyến đang chạy hoặc đã xong. **Tài xế ứng**: ghi tên tài xế của chuyến, hoàn khi đối soát. **Cơ sở trả**: cần quyền thu chi, ghi phiếu chi ngay vào sổ quỹ. Nhiên liệu định mức của chuyến = km × định mức lít/100 km của xe, để so với số lít thực đổ |
| BR-33 | **Đối soát tài xế**: tiền mặt có người thu (`collector_staff_id`, tài xế hoặc trưởng đội thu ở nơi đến) **chưa vào két** cho tới khi đối soát; chỉ tiền mặt mới ghi thu hộ. Đối soát (`/cod/remit`, quyền `cod.remit`) gửi kèm số tiền thu hộ và chi phí đã ứng đang thấy, lệch thì `409 STALE` để tải lại; **thực nộp = tiền thu hộ − chi phí đã ứng** (âm thì cơ sở trả lại tài xế), vào sổ quỹ của ngày đối soát |

### 2.5. Báo giá, khách duyệt, phát sinh

| Mã | Quy tắc |
|---|---|
| BR-08 | Báo giá gồm dòng dịch vụ (bảng giá theo đơn vị: chuyến xe, m³, nhân công, tầng đi bộ, km vượt, giờ chờ, món đồ, khác; hoặc tự nhập tên) và dòng vật tư đóng gói (từ kho). Giá mặc định lấy từ danh mục, máy chủ tự tính; giá khác cần quyền `job.price`; dịch vụ tự nhập phải có giá. Lập lại chỉ thay các dòng **chờ duyệt**, dòng đã duyệt giữ nguyên; báo giá bổ sung đưa đơn về Chờ khách duyệt. **Gợi ý số lượng** từ danh sách đồ: số chuyến xe = tổng thể tích / thùng xe (làm tròn lên, tối thiểu 1); m³ làm tròn lên; nhân công = tổng thể tích / lít một người bốc được mỗi chuyến (Cài đặt, mặc định 5 m³; tối thiểu 2); tầng đi bộ = tầng − 1 ở mỗi đầu không có thang máy; km vượt = (quãng đường − km đã tính trong giá) × số chuyến; món đồ = số món cần tháo lắp |
| BR-09 | Khách duyệt hoặc từ chối **từng hạng mục**, phải quyết định đủ mọi hạng mục chờ, ghi kênh xác nhận (tại nơi chuyển, gọi điện, tin nhắn). Duyệt xong là đơn **đã chốt**, được xếp chuyến chở. Dòng chưa duyệt không xuất vật tư, không xếp chuyến chở được |
| BR-10 | Khách từ chối hết báo giá, hoặc **thôi chuyển sau khảo sát**: đơn sang Chờ bàn giao với `result = not_moved`, chuyến đã xếp tự hủy, khách trả **phí khảo sát** (Cài đặt, sửa trên đơn cần quyền). Báo thôi chuyển thì phải hoàn vật tư đã xuất về kho trước; đơn đang chuyển không báo thôi chuyển được |
| BR-17 | Cọc lúc nhận yêu cầu hoặc thu trước bất kỳ lúc nào (quyền `job.accept`), không vượt số phải trả. **Cọc tối thiểu** trước khi xếp chuyến chở = phần trăm (Cài đặt) × tiền đã duyệt sau giảm giá, làm tròn lên nghìn đồng; chưa đủ thì `409 DEPOSIT_REQUIRED`. Hủy đơn đã thu tiền thì lập chứng từ hoàn tiền |
| BR-21 | Giảm giá cần quyền `job.price` và lý do, không lớn hơn tổng tiền báo giá; ghi nhật ký. Giảm giá phân bổ theo tỉ lệ vào các dòng, tổng khớp từng đồng |
| BR-37 | **Phát sinh** khi đơn đã chốt, đang chuyển hoặc chờ bàn giao: chờ đợi (theo giờ), đường xa (theo km), tầng đi bộ (theo tầng), phát sinh khác. Giá theo dịch vụ đầu tiên đúng đơn vị trong bảng giá (sửa giá cần quyền `job.price`; chưa có dịch vụ thì phải nhập đơn giá); bắt buộc **kênh khách đồng ý** và **lý do**; dòng phát sinh được duyệt luôn, gắn được với chuyến gây phát sinh, không ghi trùng |

Tiền phải trả = tổng dòng đã duyệt − giảm giá − bồi thường đã chấp nhận; nếu không có dòng nào được duyệt thì bằng phí khảo sát − bồi thường. Số âm nghĩa là phải hoàn lại khách.

### 2.6. Vật tư đóng gói và kho

| Mã | Quy tắc |
|---|---|
| BR-11 | Chỉ xuất vật tư cho **dòng đã duyệt**, khi đơn Đã chốt, Đang chuyển hoặc Chờ bàn giao; không vượt số lượng của dòng; tồn kho không âm (`409 OUT_OF_STOCK`). Mỗi lần xuất ghi `stock_moves` và chốt giá vốn bình quân vào dòng |
| BR-12 | **Hoàn vật tư thừa** (thùng carton dùng không hết, khách thôi chuyển) về kho bắt buộc lý do, không vượt số đã xuất. Hủy đơn tự hoàn hết vật tư đã xuất |
| BR-13 | Giá vốn **bình quân gia quyền** cập nhật mỗi lần nhập kho (làm tròn đồng). Kiểm kê: số đếm thực tế và lý do, ghi điều chỉnh chênh lệch. Tồn kho không bao giờ âm |

### 2.7. Hỏng mất và bồi thường, bàn giao, tiền, hủy

| Mã | Quy tắc |
|---|---|
| BR-40 | Ghi **hỏng** hoặc **mất** theo món (quyền `job.work`): số lượng, mô tả, số tiền khách đề nghị, gắn được với chuyến; tổng hỏng và mất của một món không vượt số lượng món đó. Yêu cầu còn **chờ xử lý** thì chưa bàn giao được (`409 CLAIM_OPEN`). Quyết định (quyền `job.price`, gửi kèm trạng thái đang thấy, bắt buộc lý do): **chấp nhận** thì tiền bồi thường trừ vào số khách phải trả (dư thì hoàn khách khi bàn giao), có thể chọn **người chịu trách nhiệm** và số tiền trừ vào tiền công của họ (ghi khoản phạt, không chạm kỳ đã chốt); **từ chối** thì không tính tiền |
| BR-18 | Đơn đã bàn giao **không sửa, không hủy**. Điều chỉnh bằng chứng từ liên kết: hoàn tiền (quyền `job.cancel`, lý do) hoặc bồi thường muộn (lập chứng từ hoàn tiền liên kết đơn, không lớn hơn số khách đã trả; phần còn lại chi bằng phiếu chi) |
| BR-14 | Đổi trưởng đội phụ trách đơn cần quyền `job.assign`; dòng dịch vụ của người cũ (chưa bàn giao) chuyển sang người mới; ghi lịch sử |
| BR-16 | Bàn giao chỉ từ Chờ bàn giao, khi **không còn chuyến đang chạy** (phải check-out trước, `409 VISIT_OPEN`) và không còn yêu cầu bồi thường chờ xử lý: ghi **tên người nhận bàn giao** phía khách (bắt buộc), số điện thoại; thu **đúng** số còn phải trả (tối đa 3 cách trả, có VietQR); khách trả trước dư hoặc được bồi thường thì hoàn tiền thừa. Lúc bàn giao chốt: giảm giá phân bổ, hoa hồng từng dòng dịch vụ; các chuyến đã xếp còn lại tự hủy. In biên bản bàn giao (số món đã giao, hỏng, mất, bồi thường, tiền) |
| BR-20 | Hủy đơn cần quyền `job.cancel` và lý do; không được khi còn chuyến đang chạy (`VISIT_OPEN`), tài xế còn giữ tiền thu hộ của đơn chưa đối soát (`COD_HELD`) hoặc còn đồ trên xe chưa giao (`ITEMS_ON_TRUCK`); tự hoàn vật tư, hoàn tiền đã thu, hủy các chuyến đã xếp |
| BR-22 | Hoa hồng dòng dịch vụ: phần trăm trên tiền sau giảm giá, hoặc số tiền cố định mỗi đơn vị; mức riêng của người làm ghi đè mức chung. Chốt lúc bàn giao |

### 2.8. Tiền công (TC)

| Mã | Quy tắc |
|---|---|
| TC-01 | Mỗi dịch vụ có hoa hồng (phần trăm hoặc cố định); đặt mức riêng cho từng người |
| TC-02 | Hoa hồng lưu cố định trên dòng lúc bàn giao; đổi mức sau đó không đổi tiền công cũ |
| TC-04 | Khoản theo kỳ: thưởng, phạt (kể cả phần trừ do bồi thường, BR-40), tạm ứng; lương cứng tháng theo ngày áp dụng, chia theo số ngày của kỳ trong tháng |
| TC-05 | Bảng tiền công theo kỳ: số đơn bàn giao (trưởng đội), tiền dịch vụ phụ trách, hoa hồng, **phút công và tiền giờ công** (theo ngày check-out), thưởng, phạt, tạm ứng, lương cứng, còn nhận = hoa hồng + giờ công + thưởng + lương cứng − phạt − tạm ứng. Tài xế, thợ bốc xếp xem của mình; xuất Excel |
| TC-06 | Chốt kỳ (chủ cơ sở): sau khi chốt không bàn giao, không check-out, không sửa giờ công, không hoàn tiền, không thêm hoặc xóa khoản tiền công vào ngày trong kỳ; đổi lương cứng từ một ngày nằm trước kỳ đã chốt bị chặn; mở chốt bắt buộc lý do và ghi nhật ký |
| TC-07 | Giờ công = phút từ check-in tới check-out (làm tròn phút); tiền giờ công = phút × đơn giá giờ của từng người / 60, làm tròn đồng. Đội nhiều người: mỗi người có phút công và tiền giờ công riêng |

### 2.9. Báo cáo (BR-25, BR-36)

| Mã | Quy tắc |
|---|---|
| BR-25 | Theo kỳ: đơn nhận, bàn giao, hủy, thôi chuyển; doanh thu (dịch vụ, vật tư, phát sinh, phí khảo sát), giảm giá, bồi thường và phần trừ tiền công, giá vốn vật tư, tiền giờ công, chi phí chuyến, **lãi gộp**, hoàn tiền; theo cách trả; theo ngày; **theo người** (đơn, chuyến, giờ công, tiền dịch vụ, hoa hồng); theo khu vực; dịch vụ và vật tư dùng nhiều, vật tư dưới tồn tối thiểu; tiền tài xế đang giữ và chi phí đã ứng chưa hoàn; thu chi và lãi lỗ; **lãi từng đơn** = doanh thu − vật tư − hoa hồng − giờ công − chi phí chuyến. Xuất Excel báo cáo, danh sách đơn, tiền công |
| BR-36 | **Công suất xe**: số chuyến, giờ chạy, % công suất = giờ chạy / (số ngày × giờ chạy mỗi ngày trong Cài đặt), km, nhiên liệu thực tế (tiền, lít) so với **định mức**, phí khác; **thời gian phản hồi** (nhận yêu cầu → check-in đầu tiên) trung bình và theo mức ưu tiên; **tỷ lệ đúng giờ** (check-in không trễ quá 15 phút so với giờ hẹn); số yêu cầu bồi thường theo trạng thái |

Các mã BR-19, BR-23, BR-24, BR-26 → BR-29, BR-35 và TC-03 không dùng trong HOLO Moving (để trống, không cấp lại cho quy tắc khác).

## 3. Kiểm soát chung

| Yêu cầu | Cách làm |
|---|---|
| Phân quyền theo vai trò | Bảng mục 9; máy chủ kiểm lại mọi API (`requirePerm`), giao diện chỉ ẩn nút |
| Chi nhánh | Bản 0.1 một cơ sở. Nhiều chi nhánh là việc sau 0.1 (`03-ke-hoach.md`) |
| Lưu người, thời điểm, lý do sửa, hủy, giảm giá | `job_events` + `audit_log`; lý do bắt buộc khi sửa thông tin đơn, sửa danh sách đồ sau khi chốt, đổi chuyến, hủy chuyến, sửa giờ công, giảm giá, phát sinh, giao thiếu, quyết định bồi thường, hủy đơn, hoàn tiền, hoàn kho, kiểm kê, mở chốt kỳ |
| Giao dịch đã chốt điều chỉnh bằng chứng từ liên kết | BR-18, TC-06 |
| Chống gửi trùng | BR-03 |
| Tìm kiếm, lọc, xuất Excel | Danh sách đơn: mã, tên, số điện thoại, địa chỉ đi và đến; lọc đang mở, của tôi, chưa có chuyến, trễ giờ, chờ bàn giao, chờ duyệt, đã bàn giao, đã hủy, khu vực, ưu tiên, người phụ trách, khoảng ngày; Excel ghi giờ theo múi giờ cơ sở |
| Sao lưu | Theo khuôn: tự động hằng ngày, trước khi nâng cấp cấu trúc dữ liệu và khi thoát (bản máy), sao lưu ngay, khôi phục |
| Đối soát cuối ca | Đối soát tài xế (tiền thu hộ − chi phí đã ứng); sổ quỹ theo ngày, kiểm két; chốt kỳ tiền công |

## 4. Các phân hệ

| Phân hệ | Chức năng |
|---|---|
| Đơn chuyển nhà | Danh sách, lọc, tìm, Excel, nhận yêu cầu, chi tiết đơn (thao tác theo trạng thái, danh sách đồ và số đã bốc / đã giao, chuyến và giờ công, kiểm đếm, chi phí chuyến, báo giá có gợi ý, duyệt, phát sinh, hỏng mất và bồi thường, xuất / hoàn vật tư, tiền, ảnh, lịch sử) |
| Lịch chuyến | Theo ngày (trục giờ theo người và theo xe) và theo tuần; đơn chưa có chuyến bên trái; bấm chỗ trống để xếp chuyến; gợi ý người và xe; tài xế, thợ bốc xếp xem chuyến của mình |
| Bảng đơn | Cột theo trạng thái đang mở, trễ giờ tô đỏ |
| Xe tải | Tên, biển số (không trùng), thể tích thùng (lít), tải trọng (kg), định mức nhiên liệu (lít/100 km), ghi chú, ngưng dùng |
| Đối soát tài xế | Ai đang giữ bao nhiêu tiền thu hộ, chi phí đã ứng, thực nộp, từng khoản, lịch sử đối soát |
| Vật tư đóng gói | Danh mục, tồn, đang chờ xuất, giá bán, giá vốn, nhập kho, kiểm kê, lịch sử |
| In | Phiếu nhận yêu cầu chuyển nhà, báo giá chuyển nhà, biên bản bàn giao (khổ 80 / 58 mm), điều khoản in do cơ sở soạn |
| Khách hàng | Tìm, địa chỉ, ghi chú, lịch sử đơn, tổng chi tiêu |
| Nhân viên | Người đi chuyến, lái xe tải, kỹ năng, khu vực, đơn giá giờ công; tài khoản; lương cứng; hoa hồng riêng |
| Thu chi, tiền công, tổng quan | Sổ quỹ (gồm thực nộp đối soát tài xế, chi phí chuyến cơ sở trả), kiểm két; tiền công có giờ công; báo cáo mục 2.9 |
| Cài đặt | Thông tin cơ sở, tài khoản nhận chuyển khoản (VietQR), phí khảo sát, phần trăm cọc, km đã tính trong giá, lít đồ một người bốc mỗi chuyến, giờ chạy xe mỗi ngày, thời gian quay xe, thời lượng chuyến mặc định, điều khoản in, bảng giá dịch vụ, kỹ năng và khu vực, giao diện, ngôn ngữ, sao lưu |

## 9. Phân quyền

| Quyền | Chủ cơ sở | Quản lý | Tiếp nhận, điều phối | Tài xế, thợ bốc xếp | Thủ kho vật tư |
|---|---|---|---|---|---|
| `job.view` xem đơn, bảng đơn, lịch chuyến | ✓ | ✓ | ✓ | ✓ (chuyến của mình) | ✓ |
| `job.create` nhận yêu cầu, sửa đơn, danh sách đồ | ✓ | ✓ | ✓ | | |
| `job.work` khảo sát, báo giá, tiến độ, ghi hỏng mất | ✓ | ✓ | | ✓ | |
| `job.assign` đổi trưởng đội phụ trách | ✓ | ✓ | ✓ | | |
| `job.approve` ghi nhận khách duyệt, phát sinh | ✓ | ✓ | ✓ | ✓ | |
| `job.accept` cọc, bàn giao, thu tiền | ✓ | ✓ | ✓ | ✓ | |
| `job.price` sửa giá, giảm giá, phí khảo sát, quyết định bồi thường | ✓ | ✓ | | | |
| `job.cancel` hủy đơn, hoàn tiền | ✓ | ✓ | | | |
| `dispatch.manage` xếp chuyến, phân xe và đội, đổi giờ, hủy chuyến, sửa giờ công | ✓ | ✓ | ✓ | | |
| `visit.work` check-in, check-out, kiểm đếm, chi phí chuyến | ✓ | ✓ | ✓ | ✓ (chuyến có tên) | |
| `cod.remit` đối soát tài xế | ✓ | ✓ | ✓ | | |
| `part.issue` xuất, hoàn vật tư | ✓ | ✓ | | ✓ | ✓ |
| `stock.manage` vật tư, nhập kho, kiểm kê | ✓ | ✓ | | | ✓ |
| `customer.manage` khách hàng | ✓ | ✓ | ✓ | | |
| `cash.manage` thu chi, kiểm két | ✓ | ✓ | | | |
| `report.view`, `payroll.view_all`, `payroll.manage` | ✓ | ✓ | | | |
| `payroll.close`, `catalog.manage` (bảng giá, xe, nhân viên, kỹ năng, khu vực), `settings.manage`, `users.manage` | ✓ | | | | |

Mọi người xem được tiền công của chính mình.

## 10. Dữ liệu

Kiến trúc theo khuôn HOLO: Fastify + `node:sqlite`. Migration chỉ thêm mới (`apps/server/src/db/migrations.ts`).

| Bảng | Nội dung chính |
|---|---|
| `app_meta`, `users`, `sessions`, `settings`, `audit_log` | Theo khuôn |
| `services` | Bảng giá dịch vụ: nhóm, đơn vị tính, giá, hoa hồng |
| `skills`, `areas` | Danh mục kỹ năng, khu vực |
| `staff`, `staff_skills`, `staff_areas`, `staff_service_rates`, `staff_salaries` | Nhân viên (`is_tech` đi chuyến, `is_driver` lái xe tải, đơn giá giờ công), kỹ năng, khu vực phụ trách, hoa hồng riêng, lương cứng |
| `vehicles` | Xe tải: tên, biển số, thể tích thùng (lít), tải trọng, định mức nhiên liệu |
| `customers` | Khách hàng, địa chỉ |
| `parts` | Vật tư đóng gói: mã, tên, giá bán, tồn (`CHECK >= 0`), giá vốn bình quân, tồn tối thiểu |
| `jobs` | Đơn: mã, ngày, trạng thái, kết quả, khách, địa chỉ đi và đến, tầng, thang máy, km, khu vực, kỹ năng, yêu cầu, ưu tiên, ngày khách muốn chuyển, lối vào, trưởng đội, lần check-in đầu, kết quả khảo sát, lần báo giá, phí khảo sát, giảm giá, người nhận bàn giao, hủy, `client_key` |
| `job_items` | Danh sách đồ: tên, phòng, số lượng, thể tích mỗi món, dễ vỡ, tháo lắp, giá trị khai |
| `visits`, `visit_staff`, `trip_items` | Chuyến: loại, giờ, trạng thái, check-in, check-out, xe, tài xế, người nhận, km, kết quả, lý do hủy; đội đi, trưởng đội, phút công, đơn giá, tiền giờ công, ngày tính lương; số món bốc và giao của từng chuyến |
| `job_lines` | Dòng báo giá: dịch vụ hoặc vật tư, số lượng, giá, duyệt, lần báo giá, người làm, đã xuất, giá vốn, phát sinh, giảm giá phân bổ, hoa hồng |
| `stock_moves` | Nhập, xuất theo đơn, hoàn, điều chỉnh |
| `job_payments` | Cọc, thu, hoàn: cách trả, số tiền, ngày, người thu hộ, lần đối soát |
| `trip_costs` | Chi phí chuyến: loại, tiền, lít, tài xế ứng hoặc cơ sở trả, phiếu chi liên kết, đã đối soát |
| `cod_remits` | Lần đối soát tài xế: tiền thu hộ, chi phí hoàn, thực nộp |
| `claims` | Hỏng, mất: món, chuyến, số lượng, mô tả, đề nghị, trạng thái, tiền bồi thường, người chịu trách nhiệm, phần trừ tiền công |
| `job_events`, `job_photos` | Lịch sử đơn (BR-07), ảnh |
| `cash_entries`, `cash_counts`, `payroll_items`, `payroll_periods` | Thu chi, kiểm két, khoản tiền công, kỳ đã chốt |

## 11. Cập nhật tức thời giữa các máy

Máy chủ phát sự kiện qua SSE (`/api/v1/events`) với loại `jobs`, `schedule`, `stock`, `catalog`; các màn đang mở (lịch chuyến, danh sách, bảng đơn, chi tiết đơn, đối soát, kho) tự tải lại. Sau khi lưu giờ chuyến, màn chi tiết tải lại đơn và chuyến ngay.

## 12. Kiểm thử bắt buộc

- Mỗi quy tắc BR và TC đang dùng có ít nhất một test (API qua fastify inject, hoặc hàm thuần trong `packages/shared`) mang mã trong tên; giờ chuyến dùng mốc UTC cố định, chạy được ở mọi múi giờ (`TZ=UTC pnpm test`).
- Phân quyền theo bảng mục 9 (`tests/api.test.ts`).
- Tiền khớp từng đồng: phải trả, đã thu, hoàn, cọc tối thiểu, bồi thường, hoa hồng, giờ công, giá vốn bình quân, tiền thu hộ và thực nộp đối soát.
- i18n đủ bản dịch tiếng Anh cho mọi câu `t()` và nhãn trạng thái (`tests/i18n.test.ts`); không còn chữ của các ngành cũ trong bản dịch, mã nguồn và tài liệu (`tests/i18n-nganh.test.ts`).
