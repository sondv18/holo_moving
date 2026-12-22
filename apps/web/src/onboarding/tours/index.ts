// SPDX-License-Identifier: GPL-3.0-or-later
// Nội dung các tour của HOLO Moving. Chỉ là dữ liệu: câu tiếng Việt gốc (dịch ở ../i18n.en.ts) + tên data-tour.
// Thêm tour mới: viết một TourDef, thêm vào TOURS, gắn data-tour="..." vào JSX của màn tương ứng,
// thêm bản dịch tiếng Anh vào ../i18n.en.ts. onboarding.test.ts tự kiểm tra selector có trong mã nguồn.
// Quyền (perms) lấy đúng quyền của menu / nút trong app (packages/shared/src/roles.ts).
import type { ChecklistItemDef, JourneyDef, TourDef } from '../types.ts';

const welcome: TourDef = {
  id: 'welcome',
  title: 'Chào mừng đến HOLO Moving',
  screen: 'Tổng quan',
  summary: 'Làm quen menu, các con số của cơ sở và danh sách việc cần làm.',
  routes: ['/dashboard'],
  steps: [
    {
      route: '/dashboard',
      title: 'Chào mừng đến HOLO Moving',
      body: 'Hướng dẫn đi lần lượt qua các màn chính theo đường đi của một đơn chuyển nhà: nhận yêu cầu, khảo sát, báo giá, xếp chuyến cho xe và đội, đếm đồ lúc bốc và lúc giao, bàn giao, thu tiền. Bấm "Tiếp" để xem, "Bỏ qua" để dừng; mở lại và tiếp tục bất cứ lúc nào ở mục Hướng dẫn.',
    },
    {
      target: ['nav-main', 'nav-mobile-menu'],
      title: 'Menu chính',
      body: 'Đơn chuyển nhà, Lịch chuyến, Bảng đơn, Xe tải, Đối soát tài xế, Vật tư đóng gói, Thu chi, Tiền công, Cài đặt. Bạn chỉ thấy các màn mà tài khoản được phép dùng.',
      side: 'right',
    },
    {
      target: 'dash-status',
      optional: true,
      title: 'Đơn theo từng bước',
      body: 'Số đơn ở từng bước: mới nhận, đã hẹn khảo sát, đang khảo sát, chờ khách duyệt, đã chốt, đang chuyển, chờ bàn giao. Ô vàng là đơn chưa có chuyến, ô đỏ là đơn đã qua giờ chuyến mà đội chưa check-in. Bấm một ô để xem danh sách.',
      side: 'bottom',
    },
    {
      target: 'onb-checklist',
      optional: true,
      title: 'Việc cần làm để bắt đầu',
      body: 'Danh sách 6 việc tự đánh dấu khi bạn làm xong (tính từ dữ liệu thật). Bấm một việc để được hướng dẫn từng bước.',
      side: 'bottom',
    },
    {
      target: 'onb-help',
      title: 'Cần trợ giúp?',
      body: 'Nút ❓ ở góc màn hình mở hướng dẫn từ màn đang xem đến hết, hoặc chỉ màn đó. Trang Hướng dẫn trong menu cho xem lại toàn bộ hoặc tiếp tục từ chỗ dừng.',
      side: 'left',
    },
  ],
};

const shop: TourDef = {
  id: 'shop',
  title: 'Cài đặt cơ sở',
  screen: 'Cài đặt cơ sở',
  summary: 'Thông tin in trên phiếu, phí khảo sát, phần trăm cọc, km miễn phí, khoảng nghỉ di chuyển giữa hai chuyến.',
  routes: ['/settings'],
  perms: ['settings.manage'],
  steps: [
    {
      target: 'settings-shop',
      route: '/settings',
      title: 'Thông tin cơ sở',
      body: 'Tên, địa chỉ, số điện thoại, tài khoản nhận chuyển khoản. Các thông tin này in trên phiếu nhận yêu cầu, báo giá và biên bản bàn giao.',
      side: 'bottom',
    },
    {
      target: 'settings-rules',
      title: 'Quy định dịch vụ',
      body: 'Phí khảo sát (thu khi khách thôi chuyển), phần trăm cọc trước khi xếp chuyến chở, số km miễn phí, số lít đồ một người bốc được, thời lượng chuyến mặc định và khoảng nghỉ di chuyển giữa hai chuyến (dùng để chặn trùng lịch người và xe).',
      side: 'top',
    },
    {
      target: 'settings-save',
      title: 'Lưu cài đặt',
      body: 'Bấm "Lưu thay đổi" sau khi sửa. Việc này trong danh sách tự đánh dấu xong khi đã có số điện thoại hoặc địa chỉ.',
      side: 'bottom',
    },
  ],
};

const services: TourDef = {
  id: 'services',
  title: 'Bảng giá dịch vụ',
  screen: 'Bảng giá dịch vụ',
  summary: 'Giá theo chuyến xe, nhân công, tầng đi bộ, km, giờ chờ, món tháo lắp; hoa hồng.',
  routes: ['/settings'],
  perms: ['catalog.manage'],
  steps: [
    {
      target: 'settings-tabs',
      route: '/settings',
      title: 'Tab Bảng giá dịch vụ',
      body: 'Bấm tab "Bảng giá dịch vụ" để lập bảng giá: chuyến xe tải nhỏ, xe tải lớn, nhân công bốc xếp, phụ phí tầng đi bộ, phụ phí km, giờ chờ, tháo lắp tủ giường…',
      side: 'bottom',
      advanceWhen: { appear: 'services-add' },
    },
    {
      target: 'services-add',
      optional: true,
      title: 'Thêm dịch vụ',
      body: 'Mỗi dịch vụ có giá, đơn vị tính (chuyến, m³, nhân công, tầng, km, giờ, món), nhóm và hoa hồng. Nút gợi ý trong báo giá dùng dịch vụ đầu tiên của mỗi đơn vị để tự tính số lượng theo danh sách đồ.',
      side: 'left',
    },
  ],
};

const skills: TourDef = {
  id: 'skills',
  title: 'Kỹ năng và khu vực',
  screen: 'Kỹ năng, khu vực',
  summary: 'Danh mục kỹ năng và khu vực dùng để gợi ý đúng người khi xếp chuyến.',
  routes: ['/settings'],
  perms: ['catalog.manage'],
  steps: [
    {
      target: 'settings-tabs',
      route: '/settings',
      title: 'Tab Kỹ năng, khu vực',
      body: 'Bấm tab "Kỹ năng, khu vực". Kỹ năng là việc cần tay nghề (lái xe tải, tháo lắp, đóng gói đồ dễ vỡ), khu vực là quận hoặc tuyến đội hay chạy.',
      side: 'bottom',
      advanceWhen: { appear: 'settings-dispatch' },
    },
    {
      target: 'settings-dispatch',
      optional: true,
      title: 'Gắn cho đơn và cho người',
      body: 'Đơn ghi kỹ năng cần và khu vực của địa chỉ đi; hồ sơ nhân viên ghi kỹ năng và khu vực. Lúc xếp chuyến phần mềm gợi ý người rảnh, đúng kỹ năng, đúng khu vực, ít việc trước.',
      side: 'top',
    },
  ],
};

const staff: TourDef = {
  id: 'staff',
  title: 'Tài xế và thợ bốc xếp',
  screen: 'Nhân viên',
  summary: 'Thêm tài xế, thợ bốc xếp với kỹ năng, khu vực, đơn giá giờ công; tài khoản đăng nhập theo vai trò.',
  routes: ['/staff'],
  perms: ['users.manage'],
  steps: [
    {
      target: 'staff-add',
      route: '/staff',
      title: 'Thêm nhân viên',
      body: 'Thêm tài xế (đánh dấu Lái xe tải) và thợ bốc xếp kèm kỹ năng, khu vực và đơn giá giờ công. Tạo tài khoản khi người đó cần dùng phần mềm: tiếp nhận điều phối, tài xế thợ bốc xếp, thủ kho, quản lý.',
      side: 'left',
    },
    {
      target: 'staff-list',
      title: 'Danh sách nhân viên',
      body: 'Người nghỉ việc thì bỏ chọn Đang làm, lịch sử đơn, chuyến và tiền công vẫn giữ.',
      side: 'top',
    },
  ],
};

const vehicles: TourDef = {
  id: 'vehicles',
  title: 'Xe tải',
  screen: 'Xe tải',
  summary: 'Danh mục xe: thể tích thùng, tải trọng, định mức nhiên liệu.',
  routes: ['/vehicles'],
  perms: ['dispatch.manage'],
  steps: [
    {
      target: 'vehicles-add',
      route: '/vehicles',
      title: 'Thêm xe',
      body: 'Tên xe, biển số, thể tích thùng (lít), tải trọng và định mức nhiên liệu lít/100 km. Thùng xe dùng để gợi ý xe khi báo giá và cảnh báo chở quá thùng; định mức dùng để so với nhiên liệu tài xế khai trong báo cáo.',
      side: 'left',
    },
  ],
};

const parts: TourDef = {
  id: 'parts',
  title: 'Vật tư đóng gói',
  screen: 'Vật tư đóng gói',
  summary: 'Thêm vật tư đóng gói, nhập kho, kiểm kê, xem lịch sử xuất nhập.',
  routes: ['/parts'],
  perms: ['stock.manage'],
  steps: [
    {
      target: 'parts-add',
      route: '/parts',
      title: 'Thêm vật tư',
      body: 'Mã, tên, giá bán cho khách và mức tồn tối thiểu của vật tư đóng gói, ví dụ thùng carton, màng PE, xốp chống sốc, băng keo.',
      side: 'left',
    },
    {
      target: 'parts-list',
      title: 'Tồn kho và nhập kho',
      body: 'Các nút cuối mỗi dòng: nhập kho (ghi giá vốn, nhà cung cấp), kiểm kê, lịch sử, sửa. Vật tư sắp hết được báo ở Tổng quan.',
      side: 'top',
    },
    {
      target: 'parts-tabs',
      title: 'Lịch sử xuất nhập',
      body: 'Vật tư xuất theo từng đơn cho đội mang đi; dùng không hết thì hoàn về kho. Mọi lần nhập, xuất, điều chỉnh đều ghi lại ở đây.',
      side: 'bottom',
    },
  ],
};

const intake: TourDef = {
  id: 'intake',
  title: 'Nhận yêu cầu',
  screen: 'Nhận yêu cầu',
  summary: 'Ghi khách, địa chỉ đi và đến, tầng, thang máy, danh sách đồ, giờ khách muốn chuyển.',
  routes: ['/jobs/new'],
  perms: ['job.create'],
  steps: [
    {
      target: 'intake-customer',
      route: '/jobs/new',
      title: 'Khách và lộ trình',
      body: 'Gõ số điện thoại: khách cũ tự hiện tên và địa chỉ. Ghi địa chỉ đi, địa chỉ đến, tầng, có thang máy hay không và quãng đường ước tính.',
      side: 'bottom',
    },
    {
      target: 'intake-device',
      title: 'Yêu cầu của khách',
      body: 'Loại yêu cầu (chuyển nhà trọn gói, chuyển văn phòng, chỉ thuê xe…), kỹ năng cần, khu vực, lối vào và chỗ đỗ xe tải, mức ưu tiên, giờ khách muốn chuyển.',
      side: 'bottom',
    },
    {
      target: 'intake-condition',
      title: 'Danh sách đồ',
      body: 'Ghi từng món: phòng, số lượng, thể tích, dễ vỡ, cần tháo lắp, giá trị khai. Bấm nhanh các món hay gặp. Tổng m³ dùng để gợi ý xe và nhân công khi báo giá.',
      side: 'top',
    },
    {
      target: 'intake-promise',
      title: 'Cọc, ghi chú',
      body: 'Ghi chi phí dự kiến, tiền cọc nếu khách đặt trước và ghi chú nội bộ.',
      side: 'top',
    },
    {
      target: 'intake-save',
      title: 'Lưu đơn',
      body: 'Bấm "Lưu đơn". Đơn mới nằm ở mục Chưa có chuyến để điều phối hẹn khảo sát.',
      side: 'bottom',
    },
  ],
};

const dispatch: TourDef = {
  id: 'dispatch',
  title: 'Lịch chuyến',
  screen: 'Lịch chuyến',
  summary: 'Xếp chuyến theo ngày, tuần cho người và xe; phần mềm chặn trùng lịch và gợi ý đúng người, đúng xe.',
  routes: ['/dispatch'],
  perms: ['job.view'],
  steps: [
    {
      target: 'dispatch-board',
      route: '/dispatch',
      title: 'Lịch theo người và theo xe',
      body: 'Mỗi hàng là một người, bên dưới là từng xe tải; mỗi ô màu là một chuyến: xanh dương đã xếp, vàng đang chạy, xanh lá đã xong, viền đỏ là trễ hẹn. Đổi Ngày / Tuần ở góc trên. Tài xế, thợ bốc xếp chỉ thấy chuyến của mình.',
      side: 'top',
    },
    {
      target: 'dispatch-unscheduled',
      optional: true,
      title: 'Đơn chưa có chuyến',
      body: 'Chọn một đơn rồi bấm vào chỗ trống trên hàng của một người để xếp chuyến đúng giờ đó, hoặc bấm "Xếp chuyến" để xem gợi ý. Chuyến chở cần xe và tài xế; hai chuyến của cùng người hay cùng xe phải cách nhau đủ thời gian di chuyển, trùng thì phần mềm báo lỗi.',
      side: 'right',
    },
  ],
};

const board: TourDef = {
  id: 'board',
  title: 'Bảng đơn và xử lý đơn',
  screen: 'Bảng đơn',
  summary: 'Theo dõi đơn theo từng bước, khảo sát, báo giá, khách duyệt, đếm đồ lúc bốc và lúc giao.',
  routes: ['/board'],
  perms: ['job.view'],
  steps: [
    {
      target: 'board-columns',
      route: '/board',
      title: 'Đơn theo từng bước',
      body: 'Mỗi cột là một bước: mới nhận, đã hẹn khảo sát, đang khảo sát, chờ khách duyệt, đã chốt, đang chuyển, chờ bàn giao. Thẻ đỏ là đơn trễ hẹn. Bấm một thẻ để mở đơn.',
      side: 'bottom',
    },
    {
      title: 'Xử lý một đơn chuyển nhà',
      body: 'Trong đơn: khảo sát, sửa danh sách đồ, lập báo giá (bấm Gợi ý theo danh sách đồ), ghi khách duyệt, thu cọc, xếp chuyến chở. Trên chuyến: check-in, đếm bốc lên xe, đếm giao tới nơi, ghi chi phí nhiên liệu, phí đường, check-out với người nhận. Phát sinh chờ đợi, đường xa, hỏng mất đều ghi lý do; mọi thao tác ghi ai làm, lúc nào.',
    },
  ],
};

const jobs: TourDef = {
  id: 'jobs',
  title: 'Đơn chuyển nhà và bàn giao',
  screen: 'Đơn chuyển nhà',
  summary: 'Tìm đơn, bàn giao thu tiền, xử lý hỏng mất và bồi thường.',
  routes: ['/jobs'],
  perms: ['job.view'],
  steps: [
    {
      target: 'jobs-filters',
      route: '/jobs',
      title: 'Lọc đơn',
      body: 'Đang xử lý, Chưa có chuyến, Trễ hẹn, Chờ bàn giao, Chờ khách duyệt, Đã bàn giao, Đã hủy; lọc thêm theo khu vực, mức ưu tiên và trưởng đội.',
      side: 'bottom',
    },
    {
      target: 'jobs-search',
      title: 'Tìm đơn',
      body: 'Tìm theo mã đơn, tên khách, số điện thoại, địa chỉ đi hoặc địa chỉ đến.',
      side: 'bottom',
    },
    {
      target: 'jobs-list',
      title: 'Bàn giao, thu tiền',
      body: 'Mở đơn Chờ bàn giao, bấm "Bàn giao, thu tiền": ghi người nhận, thu tiền mặt (tài xế thu hộ), chuyển khoản VietQR hoặc thẻ, in biên bản bàn giao có danh sách đồ. Hỏng, mất phải được quản lý xử lý bồi thường trước; tiền bồi thường trừ vào số khách phải trả.',
      side: 'top',
    },
    {
      target: 'jobs-new',
      optional: true,
      title: 'Nhận yêu cầu',
      body: 'Khách gọi điện hoặc nhắn tin: bấm đây để tạo đơn mới.',
      side: 'left',
    },
  ],
};

const cod: TourDef = {
  id: 'cod',
  title: 'Đối soát tài xế',
  screen: 'Đối soát tài xế',
  summary: 'Tiền mặt tài xế thu ở nơi đến trừ chi phí chuyến đã ứng, đối soát cuối ca.',
  routes: ['/cod'],
  perms: ['cod.remit'],
  steps: [
    {
      target: 'cod-held',
      route: '/cod',
      title: 'Chờ đối soát',
      body: 'Mỗi người một dòng: tiền mặt thu hộ đang giữ, chi phí nhiên liệu, phí đường đã ứng, và số thực nộp. Cuối ca đếm tiền, đối chiếu hóa đơn rồi bấm "Đối soát"; tiền vào sổ quỹ của ngày nộp.',
      side: 'right',
    },
  ],
};

const cash: TourDef = {
  id: 'cash',
  title: 'Thu chi và kiểm két',
  screen: 'Thu chi',
  summary: 'Sổ quỹ tiền mặt, phiếu thu chi khác, kiểm két cuối ngày.',
  routes: ['/cash'],
  perms: ['cash.manage'],
  steps: [
    {
      target: 'cash-book',
      route: '/cash',
      title: 'Sổ quỹ tiền mặt',
      body: 'Tiền mặt thu cọc và bàn giao tự vào sổ quỹ; tiền tài xế thu hộ vào sổ ngày đối soát. Tồn đầu, thu, chi và tồn cuối của từng ngày.',
      side: 'right',
    },
    {
      target: 'cash-entry',
      title: 'Phiếu thu, phiếu chi',
      body: 'Ghi các khoản khác: thuê bãi đỗ xe, sửa xe, mua dụng cụ, nhập vật tư trả tiền mặt.',
      side: 'bottom',
    },
    {
      target: 'cash-count',
      title: 'Kiểm két',
      body: 'Cuối ngày đếm tiền thật trong két, phần mềm báo thừa hoặc thiếu so với sổ.',
      side: 'bottom',
    },
  ],
};

const reports: TourDef = {
  id: 'reports',
  title: 'Báo cáo',
  screen: 'Báo cáo',
  summary: 'Doanh thu, lãi từng đơn, công suất xe, nhiên liệu so định mức, hỏng mất, xuất Excel.',
  routes: ['/dashboard'],
  perms: ['report.view'],
  steps: [
    {
      target: 'reports-period',
      route: '/dashboard',
      title: 'Chọn khoảng ngày',
      body: 'Báo cáo nằm ở cuối màn Tổng quan: chọn hôm nay, tuần này, tháng này, tháng trước hoặc khoảng tùy ý.',
      side: 'bottom',
    },
    {
      target: 'reports-stats',
      optional: true,
      title: 'Số liệu tổng',
      body: 'Doanh thu, lãi gộp, số đơn bàn giao, thời gian phản hồi và tỷ lệ đúng hẹn. Bên dưới là theo người, công suất từng xe (giờ chạy, km, nhiên liệu thực so định mức), hỏng mất và bồi thường, lãi từng đơn.',
      side: 'bottom',
    },
    {
      target: 'reports-export',
      title: 'Xuất Excel',
      body: 'Tải báo cáo về máy để gửi kế toán hoặc lưu trữ.',
      side: 'left',
    },
  ],
};

const payroll: TourDef = {
  id: 'payroll',
  title: 'Tiền công tài xế, thợ bốc xếp',
  screen: 'Tiền công',
  summary: 'Hoa hồng theo đơn, giờ công, lương cứng, thưởng, phạt, tạm ứng, chốt kỳ.',
  routes: ['/payroll'],
  steps: [
    {
      target: 'payroll-period',
      route: '/payroll',
      title: 'Chọn kỳ',
      body: 'Chọn tháng hoặc khoảng ngày cần xem tiền công.',
      side: 'bottom',
    },
    {
      target: 'payroll-table',
      optional: true,
      title: 'Tiền công từng người',
      body: 'Còn nhận = hoa hồng + tiền giờ công + thưởng + lương cứng − phạt − tạm ứng. Giờ công tính từ check-in tới check-out của từng chuyến; trừ tiền khi làm hỏng mất đồ ghi thành khoản phạt. Tài xế, thợ bốc xếp chỉ thấy tiền công của mình.',
      side: 'top',
    },
  ],
};

const appearance: TourDef = {
  id: 'appearance',
  title: 'Giao diện và ngôn ngữ',
  summary: 'Tiếng Việt / English, chế độ tối, màu chủ đạo, menu ngang hoặc dọc.',
  routes: ['/settings'],
  steps: [
    {
      target: 'lang-switch',
      route: '/settings',
      title: 'Ngôn ngữ',
      body: 'Đổi giữa tiếng Việt và English. Lưu riêng trên máy này.',
      side: 'bottom',
    },
    {
      target: 'settings-tabs',
      title: 'Giao diện',
      body: 'Tab "Giao diện & ngôn ngữ": chế độ sáng / tối, màu chủ đạo, màu nền menu, menu ngang hoặc dọc, bật tắt hướng dẫn.',
      side: 'bottom',
    },
    {
      target: 'settings-appearance',
      optional: true,
      title: 'Tùy chỉnh giao diện',
      body: 'Đổi xong áp dụng ngay, lưu riêng trên từng máy.',
      side: 'top',
    },
  ],
};

// Chưa có tour "Có gì mới": 0.1.0 là bản đầu tiên. Bản sau thêm TourDef với whatsNewVersion (xem docs/onboarding.md).
export const TOURS: TourDef[] = [welcome, shop, services, skills, staff, vehicles, parts, intake, dispatch, board, jobs, cod, cash, reports, payroll, appearance];

/**
 * Hành trình đầy đủ theo đường đi của một đơn chuyển nhà: cài đặt cơ sở → bảng giá dịch vụ → kỹ năng, khu vực → nhân viên
 * → xe tải → vật tư đóng gói → nhận yêu cầu → lịch chuyến → bảng đơn → đơn chuyển nhà (bàn giao) → đối soát tài xế
 * → thu chi → báo cáo → tiền công. Màn không có quyền thì tự bỏ qua
 * (tài xế, thợ bốc xếp: Tổng quan → Chuyến của tôi → Bảng đơn → Đơn chuyển nhà → Tiền công).
 */
export const FULL_JOURNEY: JourneyDef = {
  id: 'journey-full',
  title: 'Hướng dẫn đầy đủ',
  summary: 'Đi lần lượt qua các màn chính, từ cài đặt, bảng giá, xe tải, nhân viên tới nhận yêu cầu, xếp chuyến, đếm đồ, bàn giao và xem báo cáo.',
  tourIds: ['welcome', 'shop', 'services', 'skills', 'staff', 'vehicles', 'parts', 'intake', 'dispatch', 'board', 'jobs', 'cod', 'cash', 'reports', 'payroll'],
  autoStartRoles: ['owner'],
};
export const JOURNEYS: JourneyDef[] = [FULL_JOURNEY];

/** Checklist người mới (chỉ hiện cho chủ cơ sở, xem CHECKLIST_PERM). */
export const CHECKLIST: ChecklistItemDef[] = [
  { id: 'shop-info', title: 'Điền thông tin cơ sở', tourId: 'shop', fact: 'shopInfo' },
  { id: 'services', title: 'Lập bảng giá dịch vụ', tourId: 'services', fact: 'hasService' },
  { id: 'first-job', title: 'Nhận yêu cầu đầu tiên', tourId: 'intake', fact: 'hasJob' },
  { id: 'first-visit', title: 'Xếp chuyến cho đội', tourId: 'dispatch', fact: 'hasVisit' },
  { id: 'first-done', title: 'Bàn giao, thu tiền lần đầu', tourId: 'jobs', fact: 'hasDone' },
  { id: 'payroll', title: 'Xem tiền công tài xế, thợ bốc xếp', tourId: 'payroll', events: ['visit:/payroll'] },
];

/** Quyền cần có để thấy checklist người mới (chủ cơ sở). */
export const CHECKLIST_PERM = 'settings.manage';
