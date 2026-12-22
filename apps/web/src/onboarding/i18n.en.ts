// SPDX-License-Identifier: GPL-3.0-or-later
// Bản dịch tiếng Anh của module Hướng dẫn. Khóa = câu tiếng Việt gốc (như packages/shared/src/i18n/en).
// Để riêng trong module để chép sang app HOLO khác chỉ cần chép cả thư mục onboarding/
const en: Record<string, string> = {
  // Giao diện chung
  'Hướng dẫn': 'Guide',
  'Hướng dẫn màn này': 'Guide for this screen',
  'Có gì mới': "What's new",
  'Tiếp': 'Next',
  'Trước': 'Back',
  'Xong': 'Done',
  'Đóng': 'Close',
  'Bước {current}/{total}': 'Step {current}/{total}',
  'Xem': 'Start',
  'Xem lại': 'Replay',
  'Đã xem': 'Viewed',
  'Có cập nhật': 'Updated',
  'Mới': 'New',
  'Tất cả hướng dẫn': 'All guides',
  'Hướng dẫn từng bước': 'Step-by-step guides',
  'Bấm "Xem" để được chỉ từng bước ngay trên màn hình. Chỉ liệt kê các màn tài khoản của bạn được dùng.':
    'Click "Start" for an on-screen walkthrough. Only screens your account can use are listed.',
  'Hiện lại hướng dẫn cho người mới': 'Show beginner guides again',
  'Đã bật lại hướng dẫn cho người mới.': 'Beginner guides are back on.',
  'Bật hướng dẫn và mẹo trên màn hình': 'Show on-screen guides and tips',
  'Tắt thì không tự hiện hướng dẫn, ẩn nút ❓ và danh sách việc cần làm. Lưu riêng trên máy này cho tài khoản của bạn.':
    'When off, guides no longer start on their own and the ❓ button and to-do list are hidden. Saved on this device for your account.',
  'Hướng dẫn đang tắt. Bật lại để dùng nút ❓ và danh sách việc cần làm.': 'Guides are turned off. Turn them on to use the ❓ button and the to-do list.',
  'Hướng dẫn đã bị tắt khi đóng gói phần mềm.': 'Guides were disabled when this build was made.',
  'Hướng dẫn nhanh (văn bản)': 'Quick guide (text)',
  'Bản hướng dẫn dạng chữ hiện có bằng tiếng Việt.': 'The text guide is currently available in Vietnamese only.',
  'Không mở được hướng dẫn trên màn này.': 'Could not open the guide on this screen.',
  'Màn này chưa có hướng dẫn từng bước. Xem tất cả hướng dẫn?': 'This screen has no walkthrough yet. See all guides?',
  // Checklist
  'Việc cần làm để bắt đầu': 'Getting started',
  'Bấm một việc để được hướng dẫn từng bước.': 'Click a task for a step-by-step walkthrough.',
  '{done}/{total} việc': '{done}/{total} tasks',
  'Thu gọn': 'Collapse',
  'Mở rộng': 'Expand',
  'Ẩn': 'Hide',
  'Hiện danh sách việc cần làm': 'Show the to-do list',
  'Đã ẩn danh sách việc cần làm. Mở lại ở trang Hướng dẫn.': 'To-do list hidden. Reopen it from the Guide page.',
  'Tuyệt vời! Bạn đã hoàn thành các bước bắt đầu.': 'Great! You have finished getting started.',
  'Điền thông tin cơ sở': 'Fill in business details',
  'Lập bảng giá dịch vụ': 'Set up the price list',
  'Nhận yêu cầu đầu tiên': 'Log your first moving request',
  'Xếp chuyến cho đội': 'Schedule a trip for a crew',
  'Bàn giao, thu tiền lần đầu': 'Complete your first handover and payment',
  'Xem tiền công tài xế, thợ bốc xếp': 'View driver and mover pay',
  // Tour: Chào mừng
  'Chào mừng đến HOLO Moving': 'Welcome to HOLO Moving',
  'Làm quen menu, các con số của cơ sở và danh sách việc cần làm.': 'Get to know the menu, your business figures and the to-do list.',
  'Hướng dẫn đi lần lượt qua các màn chính theo đường đi của một đơn chuyển nhà: nhận yêu cầu, khảo sát, báo giá, xếp chuyến cho xe và đội, đếm đồ lúc bốc và lúc giao, bàn giao, thu tiền. Bấm "Tiếp" để xem, "Bỏ qua" để dừng; mở lại và tiếp tục bất cứ lúc nào ở mục Hướng dẫn.':
    'This guide walks through the main screens along the path of one moving order: log the request, survey, quote, schedule trips for trucks and crews, count items at loading and delivery, hand over, collect payment. Click "Next" to continue or "Skip" to stop; reopen and continue any time from the Guide page.',
  'Menu chính': 'Main menu',
  'Đơn chuyển nhà, Lịch chuyến, Bảng đơn, Xe tải, Đối soát tài xế, Vật tư đóng gói, Thu chi, Tiền công, Cài đặt. Bạn chỉ thấy các màn mà tài khoản được phép dùng.':
    'Moving orders, Trip schedule, Order board, Trucks, Driver settlement, Packing supplies, Cash book, Pay, Settings. You only see the screens your account may use.',
  'Đơn theo từng bước': 'Orders by stage',
  'Số đơn ở từng bước: mới nhận, đã hẹn khảo sát, đang khảo sát, chờ khách duyệt, đã chốt, đang chuyển, chờ bàn giao. Ô vàng là đơn chưa có chuyến, ô đỏ là đơn đã qua giờ chuyến mà đội chưa check-in. Bấm một ô để xem danh sách.':
    'Orders at each stage: new, survey booked, surveying, awaiting approval, booked, moving, awaiting handover. The yellow tile is orders with no trip yet; the red tile is orders past the trip time with no crew check-in. Click a tile to see the list.',
  'Danh sách 6 việc tự đánh dấu khi bạn làm xong (tính từ dữ liệu thật). Bấm một việc để được hướng dẫn từng bước.':
    'Six tasks that tick themselves off as you complete them (based on real data). Click a task for a step-by-step walkthrough.',
  'Cần trợ giúp?': 'Need help?',
  'Nút ❓ ở góc màn hình mở hướng dẫn từ màn đang xem đến hết, hoặc chỉ màn đó. Trang Hướng dẫn trong menu cho xem lại toàn bộ hoặc tiếp tục từ chỗ dừng.':
    'The ❓ button in the corner opens the guide from the current screen to the end, or for this screen only. The Guide page in the menu replays everything or continues where you left off.',
  // Tour: Cài đặt cơ sở
  'Cài đặt cơ sở': 'Business settings',
  'Thông tin in trên phiếu, phí khảo sát, phần trăm cọc, km miễn phí, khoảng nghỉ di chuyển giữa hai chuyến.':
    'Details printed on documents, survey fee, deposit percentage, free kilometers, travel gap between two trips.',
  'Thông tin cơ sở': 'Business details',
  'Tên, địa chỉ, số điện thoại, tài khoản nhận chuyển khoản. Các thông tin này in trên phiếu nhận yêu cầu, báo giá và biên bản bàn giao.':
    'Name, address, phone, bank account for transfers. These are printed on the request slip, quote and handover record.',
  'Quy định dịch vụ': 'Service rules',
  'Phí khảo sát (thu khi khách thôi chuyển), phần trăm cọc trước khi xếp chuyến chở, số km miễn phí, số lít đồ một người bốc được, thời lượng chuyến mặc định và khoảng nghỉ di chuyển giữa hai chuyến (dùng để chặn trùng lịch người và xe).':
    'Survey fee (charged when the customer cancels the move), deposit percentage before a moving trip is scheduled, free kilometers, liters of goods one mover can carry, default trip length and the travel gap between two trips (used to block double-booking of people and trucks).',
  'Lưu cài đặt': 'Save settings',
  'Bấm "Lưu thay đổi" sau khi sửa. Việc này trong danh sách tự đánh dấu xong khi đã có số điện thoại hoặc địa chỉ.':
    'Click "Save changes" after editing. This to-do item ticks itself off once a phone number or address is set.',
  // Tour: Bảng giá dịch vụ
  'Bảng giá dịch vụ': 'Price list',
  'Giá theo chuyến xe, nhân công, tầng đi bộ, km, giờ chờ, món tháo lắp; hoa hồng.': 'Prices per truck trip, mover, stair floor, kilometer, waiting hour, item to dismantle; commission.',
  'Tab Bảng giá dịch vụ': 'Price list tab',
  'Bấm tab "Bảng giá dịch vụ" để lập bảng giá: chuyến xe tải nhỏ, xe tải lớn, nhân công bốc xếp, phụ phí tầng đi bộ, phụ phí km, giờ chờ, tháo lắp tủ giường…':
    'Open the "Price list" tab to build your prices: small truck trip, large truck trip, movers, stair surcharge, distance surcharge, waiting time, wardrobe and bed dismantling…',
  'Thêm dịch vụ': 'Add a service',
  'Mỗi dịch vụ có giá, đơn vị tính (chuyến, m³, nhân công, tầng, km, giờ, món), nhóm và hoa hồng. Nút gợi ý trong báo giá dùng dịch vụ đầu tiên của mỗi đơn vị để tự tính số lượng theo danh sách đồ.':
    'Each service has a price, a unit (trip, m³, mover, floor, km, hour, item), a group and a commission. The suggest button in a quote uses the first service of each unit to work out quantities from the item list.',
  // Tour: Kỹ năng, khu vực
  'Kỹ năng và khu vực': 'Skills and areas',
  'Kỹ năng, khu vực': 'Skills, areas',
  'Danh mục kỹ năng và khu vực dùng để gợi ý đúng người khi xếp chuyến.': 'Skill and area lists used to suggest the right people when scheduling trips.',
  'Tab Kỹ năng, khu vực': 'Skills, areas tab',
  'Bấm tab "Kỹ năng, khu vực". Kỹ năng là việc cần tay nghề (lái xe tải, tháo lắp, đóng gói đồ dễ vỡ), khu vực là quận hoặc tuyến đội hay chạy.':
    'Open the "Skills, areas" tab. A skill is work that needs know-how (truck driving, dismantling, packing fragile items); an area is a district or route the crew usually covers.',
  'Gắn cho đơn và cho người': 'Tag orders and people',
  'Đơn ghi kỹ năng cần và khu vực của địa chỉ đi; hồ sơ nhân viên ghi kỹ năng và khu vực. Lúc xếp chuyến phần mềm gợi ý người rảnh, đúng kỹ năng, đúng khu vực, ít việc trước.':
    'An order records the skill needed and the area of the pickup address; staff profiles record skills and areas. When scheduling, the app suggests people who are free, have the skill, cover the area and have the lightest load first.',
  // Tour: Nhân viên
  'Tài xế và thợ bốc xếp': 'Drivers and movers',
  'Nhân viên': 'Staff',
  'Thêm tài xế, thợ bốc xếp với kỹ năng, khu vực, đơn giá giờ công; tài khoản đăng nhập theo vai trò.': 'Add drivers and movers with skills, areas, hourly rates; sign-in accounts by role.',
  'Thêm nhân viên': 'Add staff',
  'Thêm tài xế (đánh dấu Lái xe tải) và thợ bốc xếp kèm kỹ năng, khu vực và đơn giá giờ công. Tạo tài khoản khi người đó cần dùng phần mềm: tiếp nhận điều phối, tài xế thợ bốc xếp, thủ kho, quản lý.':
    'Add drivers (tick Drives trucks) and movers with skills, areas and hourly rates. Create an account when the person needs the app: intake and dispatch, driver and mover, storekeeper, manager.',
  'Danh sách nhân viên': 'Staff list',
  'Người nghỉ việc thì bỏ chọn Đang làm, lịch sử đơn, chuyến và tiền công vẫn giữ.': 'When someone leaves, untick Active; their order, trip and pay history is kept.',
  // Tour: Xe tải
  'Xe tải': 'Trucks',
  'Danh mục xe: thể tích thùng, tải trọng, định mức nhiên liệu.': 'Truck list: cargo volume, payload, fuel norm.',
  'Thêm xe': 'Add a truck',
  'Tên xe, biển số, thể tích thùng (lít), tải trọng và định mức nhiên liệu lít/100 km. Thùng xe dùng để gợi ý xe khi báo giá và cảnh báo chở quá thùng; định mức dùng để so với nhiên liệu tài xế khai trong báo cáo.':
    'Truck name, plate, cargo volume (liters), payload and fuel norm in liters/100 km. Cargo volume is used to suggest a truck when quoting and to warn about overloading; the fuel norm is compared with the fuel drivers report in the reports.',
  // Tour: Vật tư đóng gói
  'Vật tư đóng gói': 'Packing supplies',
  'Thêm vật tư đóng gói, nhập kho, kiểm kê, xem lịch sử xuất nhập.': 'Add packing supplies, receive stock, count stock, view stock history.',
  'Thêm vật tư': 'Add a supply',
  'Mã, tên, giá bán cho khách và mức tồn tối thiểu của vật tư đóng gói, ví dụ thùng carton, màng PE, xốp chống sốc, băng keo.':
    'Code, name, customer price and minimum stock of packing supplies, such as cardboard boxes, stretch film, bubble wrap, tape.',
  'Tồn kho và nhập kho': 'Stock and receiving',
  'Các nút cuối mỗi dòng: nhập kho (ghi giá vốn, nhà cung cấp), kiểm kê, lịch sử, sửa. Vật tư sắp hết được báo ở Tổng quan.':
    'Buttons at the end of each row: receive stock (cost, supplier), stock count, history, edit. Low stock is flagged on the Overview.',
  'Lịch sử xuất nhập': 'Stock history',
  'Vật tư xuất theo từng đơn cho đội mang đi; dùng không hết thì hoàn về kho. Mọi lần nhập, xuất, điều chỉnh đều ghi lại ở đây.':
    'Supplies are issued per order for the crew to take; unused items are returned to stock. Every receipt, issue and adjustment is recorded here.',
  // Tour: Nhận yêu cầu
  'Nhận yêu cầu': 'New request',
  'Ghi khách, địa chỉ đi và đến, tầng, thang máy, danh sách đồ, giờ khách muốn chuyển.': 'Record the customer, pickup and drop-off addresses, floors, elevators, item list and preferred moving time.',
  'Khách và lộ trình': 'Customer and route',
  'Gõ số điện thoại: khách cũ tự hiện tên và địa chỉ. Ghi địa chỉ đi, địa chỉ đến, tầng, có thang máy hay không và quãng đường ước tính.':
    'Type the phone number: returning customers fill in their name and address. Enter the pickup and drop-off addresses, floors, whether there is an elevator and the estimated distance.',
  'Yêu cầu của khách': 'Customer request',
  'Loại yêu cầu (chuyển nhà trọn gói, chuyển văn phòng, chỉ thuê xe…), kỹ năng cần, khu vực, lối vào và chỗ đỗ xe tải, mức ưu tiên, giờ khách muốn chuyển.':
    'Request type (full-service home move, office move, truck only…), skill needed, area, access and truck parking, priority, preferred moving time.',
  'Danh sách đồ': 'Item list',
  'Ghi từng món: phòng, số lượng, thể tích, dễ vỡ, cần tháo lắp, giá trị khai. Bấm nhanh các món hay gặp. Tổng m³ dùng để gợi ý xe và nhân công khi báo giá.':
    'Record each item: room, quantity, volume, fragile, needs dismantling, declared value. Tap common items to add them quickly. The total m³ is used to suggest trucks and movers when quoting.',
  'Cọc, ghi chú': 'Deposit, notes',
  'Ghi chi phí dự kiến, tiền cọc nếu khách đặt trước và ghi chú nội bộ.': 'Enter the estimated cost, any deposit paid upfront and internal notes.',
  'Lưu đơn': 'Save order',
  'Bấm "Lưu đơn". Đơn mới nằm ở mục Chưa có chuyến để điều phối hẹn khảo sát.': 'Click "Save order". New orders appear under No trip yet so dispatch can book a survey.',
  // Tour: Lịch chuyến
  'Lịch chuyến': 'Trip schedule',
  'Xếp chuyến theo ngày, tuần cho người và xe; phần mềm chặn trùng lịch và gợi ý đúng người, đúng xe.': 'Schedule trips by day or week for people and trucks; the app blocks double-booking and suggests the right people and truck.',
  'Lịch theo người và theo xe': 'Schedule by person and by truck',
  'Mỗi hàng là một người, bên dưới là từng xe tải; mỗi ô màu là một chuyến: xanh dương đã xếp, vàng đang chạy, xanh lá đã xong, viền đỏ là trễ hẹn. Đổi Ngày / Tuần ở góc trên. Tài xế, thợ bốc xếp chỉ thấy chuyến của mình.':
    'Each row is a person, with each truck below; each colored block is a trip: blue scheduled, yellow in progress, green done, red border late. Switch Day / Week at the top. Drivers and movers only see their own trips.',
  'Đơn chưa có chuyến': 'Orders with no trip',
  'Chọn một đơn rồi bấm vào chỗ trống trên hàng của một người để xếp chuyến đúng giờ đó, hoặc bấm "Xếp chuyến" để xem gợi ý. Chuyến chở cần xe và tài xế; hai chuyến của cùng người hay cùng xe phải cách nhau đủ thời gian di chuyển, trùng thì phần mềm báo lỗi.':
    'Pick an order, then click an empty slot in a person\'s row to schedule at that time, or click "Schedule trip" for suggestions. A moving trip needs a truck and a driver; two trips of the same person or truck must leave enough travel time, otherwise the app shows an error.',
  // Tour: Bảng đơn
  'Bảng đơn và xử lý đơn': 'Order board and handling an order',
  'Bảng đơn': 'Order board',
  'Theo dõi đơn theo từng bước, khảo sát, báo giá, khách duyệt, đếm đồ lúc bốc và lúc giao.': 'Track orders by stage: survey, quote, customer approval, counting items at loading and delivery.',
  'Mỗi cột là một bước: mới nhận, đã hẹn khảo sát, đang khảo sát, chờ khách duyệt, đã chốt, đang chuyển, chờ bàn giao. Thẻ đỏ là đơn trễ hẹn. Bấm một thẻ để mở đơn.':
    'Each column is a stage: new, survey booked, surveying, awaiting approval, booked, moving, awaiting handover. Red cards are late orders. Click a card to open the order.',
  'Xử lý một đơn chuyển nhà': 'Handling a moving order',
  'Trong đơn: khảo sát, sửa danh sách đồ, lập báo giá (bấm Gợi ý theo danh sách đồ), ghi khách duyệt, thu cọc, xếp chuyến chở. Trên chuyến: check-in, đếm bốc lên xe, đếm giao tới nơi, ghi chi phí nhiên liệu, phí đường, check-out với người nhận. Phát sinh chờ đợi, đường xa, hỏng mất đều ghi lý do; mọi thao tác ghi ai làm, lúc nào.':
    'In the order: survey, edit the item list, build the quote (click Suggest from item list), record customer approval, take the deposit, schedule the moving trip. On the trip: check in, count items loaded, count items delivered, record fuel and road fees, check out with the receiver. Waiting time, long distance, damage and loss all need a reason; every action records who and when.',
  // Tour: Đơn chuyển nhà
  'Đơn chuyển nhà và bàn giao': 'Moving orders and handover',
  'Đơn chuyển nhà': 'Moving orders',
  'Tìm đơn, bàn giao thu tiền, xử lý hỏng mất và bồi thường.': 'Find orders, hand over and collect payment, handle damage, loss and compensation.',
  'Lọc đơn': 'Filter orders',
  'Đang xử lý, Chưa có chuyến, Trễ hẹn, Chờ bàn giao, Chờ khách duyệt, Đã bàn giao, Đã hủy; lọc thêm theo khu vực, mức ưu tiên và trưởng đội.':
    'In progress, No trip yet, Late, Awaiting handover, Awaiting approval, Handed over, Cancelled; filter further by area, priority and crew lead.',
  'Tìm đơn': 'Search orders',
  'Tìm theo mã đơn, tên khách, số điện thoại, địa chỉ đi hoặc địa chỉ đến.': 'Search by order code, customer name, phone, pickup or drop-off address.',
  'Bàn giao, thu tiền': 'Hand over, collect payment',
  'Mở đơn Chờ bàn giao, bấm "Bàn giao, thu tiền": ghi người nhận, thu tiền mặt (tài xế thu hộ), chuyển khoản VietQR hoặc thẻ, in biên bản bàn giao có danh sách đồ. Hỏng, mất phải được quản lý xử lý bồi thường trước; tiền bồi thường trừ vào số khách phải trả.':
    'Open an order awaiting handover and click "Hand over, collect payment": record the receiver, take cash (held by the driver), a VietQR transfer or card, and print the handover record with the item list. Damage and loss must be settled by a manager first; compensation is deducted from what the customer pays.',
  'Khách gọi điện hoặc nhắn tin: bấm đây để tạo đơn mới.': 'Customer calls or messages: click here to create a new order.',
  // Tour: Đối soát tài xế
  'Đối soát tài xế': 'Driver settlement',
  'Tiền mặt tài xế thu ở nơi đến trừ chi phí chuyến đã ứng, đối soát cuối ca.': 'Cash drivers collect at drop-off minus trip costs they paid, settled at the end of the shift.',
  'Chờ đối soát': 'Awaiting settlement',
  'Mỗi người một dòng: tiền mặt thu hộ đang giữ, chi phí nhiên liệu, phí đường đã ứng, và số thực nộp. Cuối ca đếm tiền, đối chiếu hóa đơn rồi bấm "Đối soát"; tiền vào sổ quỹ của ngày nộp.':
    'One row per person: cash held, fuel and road fees paid out of pocket, and the net amount to hand in. At the end of the shift count the cash, check the receipts and click "Settle"; the money goes into that day\'s cash book.',
  // Tour: Thu chi
  'Thu chi và kiểm két': 'Cash book and till count',
  'Thu chi': 'Cash book',
  'Sổ quỹ tiền mặt, phiếu thu chi khác, kiểm két cuối ngày.': 'Cash book, other receipts and payments, end-of-day till count.',
  'Sổ quỹ tiền mặt': 'Cash book',
  'Tiền mặt thu cọc và bàn giao tự vào sổ quỹ; tiền tài xế thu hộ vào sổ ngày đối soát. Tồn đầu, thu, chi và tồn cuối của từng ngày.':
    'Cash deposits and handover payments go into the cash book automatically; cash held by drivers is booked on the settlement day. Opening balance, receipts, payments and closing balance for each day.',
  'Phiếu thu, phiếu chi': 'Receipts and payments',
  'Ghi các khoản khác: thuê bãi đỗ xe, sửa xe, mua dụng cụ, nhập vật tư trả tiền mặt.': 'Record other items: parking lot rent, truck servicing, tools, supplies paid in cash.',
  'Kiểm két': 'Till count',
  'Cuối ngày đếm tiền thật trong két, phần mềm báo thừa hoặc thiếu so với sổ.': 'At the end of the day count the real cash; the app shows any surplus or shortage against the book.',
  // Tour: Báo cáo
  'Báo cáo': 'Reports',
  'Doanh thu, lãi từng đơn, công suất xe, nhiên liệu so định mức, hỏng mất, xuất Excel.': 'Revenue, profit per order, truck utilization, fuel against norm, damage and loss, Excel export.',
  'Chọn khoảng ngày': 'Pick a date range',
  'Báo cáo nằm ở cuối màn Tổng quan: chọn hôm nay, tuần này, tháng này, tháng trước hoặc khoảng tùy ý.': 'Reports are at the bottom of the Overview: pick today, this week, this month, last month or a custom range.',
  'Số liệu tổng': 'Key figures',
  'Doanh thu, lãi gộp, số đơn bàn giao, thời gian phản hồi và tỷ lệ đúng hẹn. Bên dưới là theo người, công suất từng xe (giờ chạy, km, nhiên liệu thực so định mức), hỏng mất và bồi thường, lãi từng đơn.':
    'Revenue, gross profit, orders handed over, response time and on-time rate. Below: by person, utilization of each truck (hours, km, actual fuel against norm), damage, loss and compensation, profit per order.',
  'Xuất Excel': 'Export to Excel',
  'Tải báo cáo về máy để gửi kế toán hoặc lưu trữ.': 'Download the report to send to your accountant or keep on file.',
  // Tour: Tiền công
  'Tiền công tài xế, thợ bốc xếp': 'Driver and mover pay',
  'Tiền công': 'Pay',
  'Hoa hồng theo đơn, giờ công, lương cứng, thưởng, phạt, tạm ứng, chốt kỳ.': 'Commission per order, labor hours, base salary, bonuses, penalties, advances, period closing.',
  'Chọn kỳ': 'Pick a period',
  'Chọn tháng hoặc khoảng ngày cần xem tiền công.': 'Pick the month or date range to view pay for.',
  'Tiền công từng người': 'Pay per person',
  'Còn nhận = hoa hồng + tiền giờ công + thưởng + lương cứng − phạt − tạm ứng. Giờ công tính từ check-in tới check-out của từng chuyến; trừ tiền khi làm hỏng mất đồ ghi thành khoản phạt. Tài xế, thợ bốc xếp chỉ thấy tiền công của mình.':
    'Net pay = commission + hourly pay + bonus + base salary − penalties − advances. Hours run from check-in to check-out of each trip; deductions for damaged or lost items are recorded as penalties. Drivers and movers only see their own pay.',
  // Tour: Giao diện
  'Giao diện và ngôn ngữ': 'Appearance and language',
  'Tiếng Việt / English, chế độ tối, màu chủ đạo, menu ngang hoặc dọc.': 'Vietnamese / English, dark mode, accent color, top or side menu.',
  'Ngôn ngữ': 'Language',
  'Đổi giữa tiếng Việt và English. Lưu riêng trên máy này.': 'Switch between Vietnamese and English. Saved on this device.',
  'Giao diện': 'Appearance',
  'Tab "Giao diện & ngôn ngữ": chế độ sáng / tối, màu chủ đạo, màu nền menu, menu ngang hoặc dọc, bật tắt hướng dẫn.':
    'The "Appearance & language" tab: light / dark mode, accent color, menu background, top or side menu, guides on or off.',
  'Tùy chỉnh giao diện': 'Customize the look',
  'Đổi xong áp dụng ngay, lưu riêng trên từng máy.': 'Changes apply at once and are saved per device.',
  // Hành trình
  'Hướng dẫn đầy đủ': 'Complete walkthrough',
  'Đi lần lượt qua các màn chính, từ cài đặt, bảng giá, xe tải, nhân viên tới nhận yêu cầu, xếp chuyến, đếm đồ, bàn giao và xem báo cáo.':
    'Goes through the main screens in order, from settings, prices, trucks and staff to logging requests, scheduling trips, counting items, handover and reports.',
  'Tổng quan': 'Overview',
  'Tiếp: {screen} →': 'Next: {screen} →',
  'Màn {screen}/{screens} · Bước {current}/{total}': 'Screen {screen}/{screens} · Step {current}/{total}',
  'Bỏ qua': 'Skip',
  'Dừng hướng dẫn': 'Stop the guide',
  'Xem toàn bộ từ đầu': 'Start from the beginning',
  'Tiếp tục từ chỗ dừng': 'Continue where you left off',
  'Đang dừng ở: {screen}': 'Stopped at: {screen}',
  'Từ màn này đến hết': 'From this screen to the end',
  'Chỉ màn này': 'This screen only',
  'Hướng dẫn theo từng màn': 'Guides by screen',
  'Xem lại một màn riêng lẻ.': 'Replay a single screen.',
  'Chạy liền mạch qua {n} màn; màn tài khoản của bạn không dùng sẽ tự bỏ qua.': 'Runs through {n} screens in one go; screens your account cannot use are skipped.',
};

export default en;
