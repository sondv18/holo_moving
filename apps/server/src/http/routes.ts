// SPDX-License-Identifier: GPL-3.0-or-later
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { z } from 'zod';
import {
  CashCountInput,
  CashEntryInput,
  CustomerInput,
  PayrollItemInput,
  PeriodInput,
  ReopenInput,
  StaffRatesInput,
  StaffSalaryInput,
  buildVietQr,
  ChangePasswordInput,
  LoginInput,
  permissionsOf,
  ServiceInput,
  SetupInput,
  ShopInput,
  StaffInput,
  UserInput,
  AcceptInput,
  ApproveInput,
  AssignInput,
  CheckInInput,
  CheckOutInput,
  LaborEditInput,
  NamedInput,
  RemitInput,
  CountInput,
  TripCostInput,
  VehicleInput,
  ItemsSaveInput,
  SurchargeInput,
  ClaimInput,
  ClaimDecideInput,
  ScheduleQuery,
  SuggestQuery,
  VisitCancelInput,
  VisitInput,
  VisitUpdateInput,
  IssuePartInput,
  JobCancelInput,
  JobCreateInput,
  JobEditInput,
  JobListQuery,
  JobStatusInput,
  NoteInput,
  PartInput,
  PaymentInput,
  PhotoInput,
  QuoteInput,
  RefundInput,
  ReturnPartInput,
  StockAdjustInput,
  StockInInput,
  type MeDto,
} from '@moving/shared';
import type { Actor, AppContext } from '../core/context.ts';
import { forbidden, unauthorized } from '../core/errors.ts';
import * as auth from '../app/auth.ts';
import { resetTopPassword, topAccounts } from '../app/recovery.ts';
import * as users from '../app/users.ts';
import * as shop from '../app/shop.ts';
import * as catalog from '../app/catalog.ts';
import * as jobs from '../app/jobs.ts';
import * as parts from '../app/parts.ts';
import * as customers from '../app/customers.ts';
import * as cash from '../app/cash.ts';
import * as payroll from '../app/payroll.ts';
import * as reports from '../app/reports.ts';
import * as ordersExcel from '../app/ordersExcel.ts';
import * as dispatch from '../app/dispatch.ts';
import * as moving from '../app/moving.ts';
import { checkForUpdate } from '../app/updateCheck.ts';
import { EXIT_INSTALL_UPDATE, prepareInstall, startUpdate, updateState } from '../app/selfUpdate.ts';
import { reqLang, SESSION_COOKIE } from './app.ts';
import { backupOptions, createBackup } from '../core/backup.ts';
import { requirePerm } from '../app/perm.ts';

const actorOf = (req: FastifyRequest): Actor => {
  if (!req.actor) throw unauthorized();
  return req.actor;
};
const Id = z.object({ id: z.string().min(1).max(64) });
const Day = z.object({ day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() });

const xlsx = (reply: FastifyReply, name: string, buf: Buffer) =>
  reply
    .header('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
    .header('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(name)}`)
    .send(buf);
const requireView = (a: Actor) => requirePerm(a, 'job.view');

export async function registerRoutes(app: FastifyInstance, ctx: AppContext): Promise<void> {
  /** Đóng máy chủ sau khi trả lời xong; launcher đọc mã thoát để biết việc tiếp theo. */
  const exitSoon = (code: number) => {
    if (ctx.opts.exit) return ctx.opts.exit(code);
    setTimeout(() => {
      app.close().finally(() => {
        ctx.db.close();
        process.exit(code);
      });
    }, 100);
  };
  /** Máy khác trong mạng LAN không được đóng phần mềm và mở bộ cài trên máy này. */
  const onThisPc = (req: FastifyRequest) => ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.ip);
  const ownerHere = (req: FastifyRequest) => {
    if (actorOf(req).role !== 'owner') throw forbidden();
    if (!onThisPc(req)) throw forbidden('Chỉ cập nhật được trên chính máy cài phần mềm');
  };
  const P = '/api/v1';

  // ---------- hệ thống / xác thực
  app.get(`${P}/health`, async () => ({ ok: true, version: ctx.opts.version }));

  // ---------- launcher bản Windows (xác thực bằng token trong file cục bộ, xem app.ts)
  app.post(`${P}/launcher/backup`, async () => {
    if (!auth.isSetupDone(ctx)) return { ok: false };
    return { ok: true, file: path.basename(createBackup(ctx.db, backupOptions(ctx.opts.dataDir), 'thu-cong')) };
  });
  // Đặt lại mật khẩu khi chủ quên (biểu tượng cạnh đồng hồ). Danh sách dạng văn bản: mỗi dòng tên đăng nhập<TAB>họ tên.
  app.get(`${P}/launcher/accounts`, async (_req, reply) => {
    const list = auth.isSetupDone(ctx) ? topAccounts(ctx) : [];
    return reply.type('text/plain; charset=utf-8').send(list.map((a) => `${a.username}\t${a.fullName.replace(/\s+/g, ' ')}\n`).join(''));
  });
  app.post(`${P}/launcher/reset-password`, async (req) => {
    const b = (req.body ?? {}) as { username?: unknown; password?: unknown };
    resetTopPassword(ctx, String(b.username ?? ''), String(b.password ?? ''), 'launcher');
    return { ok: true };
  });
  app.post(`${P}/launcher/shutdown`, async (_req, reply) => {
    if (auth.isSetupDone(ctx)) {
      try {
        createBackup(ctx.db, backupOptions(ctx.opts.dataDir), 'thoat');
      } catch (e) {
        app.log.error(e);
      }
    }
    reply.send({ ok: true });
    exitSoon(0);
    return reply;
  });
  // Mở trang hiện tại trong trình duyệt mặc định (Chrome, Edge…) của máy đang chạy máy chủ.
  // Chỉ bản chạy trên máy, và chỉ khi yêu cầu đến từ chính máy đó (không cho máy khác trong LAN mở trình duyệt ở đây).
  // Có bản phát hành mới hơn không (chỉ báo, không tự tải).
  // Cập nhật ngay (bản cài Windows): tải, sao lưu, rồi thoát để launcher mở bộ cài
  app.post(`${P}/system/update/start`, async (req) => {
    ownerHere(req);
    return startUpdate(ctx);
  });
  app.get(`${P}/system/update/status`, async (req) => {
    ownerHere(req);
    return updateState(ctx);
  });
  app.post(`${P}/system/update/install`, async (req, reply) => {
    ownerHere(req);
    const r = await prepareInstall(ctx, actorOf(req));
    reply.send({ ok: true, ...r });
    exitSoon(EXIT_INSTALL_UPDATE);
    return reply;
  });
  app.get(`${P}/system/update-check`, async (req) => {
    actorOf(req);
    const u = await checkForUpdate(ctx);
    return onThisPc(req) ? u : { ...u, canInstall: false };
  });
  app.post(`${P}/system/open-browser`, async (req) => {
    if (ctx.isServer) throw forbidden('Chức năng này chỉ dùng khi chạy trên một máy');
    if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.ip)) throw forbidden('Chỉ mở được trình duyệt trên chính máy chạy HOLO Moving');
    const b = z.object({ path: z.string().max(500).regex(/^\/[\w\-/?=&.%]*$/) }).parse(req.body);
    // Host đã được kiểm tra ở app.ts (chỉ localhost khi chạy trên máy)
    const url = `http://${req.headers.host ?? '127.0.0.1'}${b.path}`;
    if (process.env.MV_NO_OPEN !== '1') {
      // Không đi qua cmd: dấu & trong địa chỉ sẽ bị cmd hiểu thành tách lệnh
      if (process.platform === 'win32') spawn('rundll32', ['url.dll,FileProtocolHandler', url], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
      else spawn(process.platform === 'darwin' ? 'open' : 'xdg-open', [url], { detached: true, stdio: 'ignore' }).unref();
    }
    return { ok: true, url };
  });
  app.get(`${P}/setup/status`, async () => ({
    setup: auth.isSetupDone(ctx),
    mode: ctx.isServer ? 'server' : 'desktop',
    needsToken: !!ctx.opts.server?.setupToken,
    version: ctx.opts.version,
  }));
  app.post(`${P}/setup`, async (req) => {
    auth.setup(ctx, SetupInput.parse(req.body));
    return { ok: true };
  });
  app.post(`${P}/auth/login`, async (req, reply) => {
    const r = auth.login(ctx, LoginInput.parse(req.body), req.ip, String(req.headers['user-agent'] ?? ''));
    reply.setCookie(SESSION_COOKIE, r.token, {
      path: '/',
      httpOnly: true,
      sameSite: 'lax',
      secure: !!ctx.opts.server?.secureCookie,
      maxAge: 30 * 24 * 3600,
    });
    return r.me;
  });
  app.post(`${P}/auth/logout`, async (req, reply) => {
    auth.logout(ctx, actorOf(req));
    reply.clearCookie(SESSION_COOKIE, { path: '/' });
    return { ok: true };
  });
  app.get(`${P}/auth/me`, async (req) => {
    const a = actorOf(req);
    const me: MeDto = { id: a.userId, username: a.username, fullName: a.fullName, role: a.role, permissions: permissionsOf(a.role), csrfToken: req.csrf ?? '' };
    return me;
  });
  app.post(`${P}/auth/password`, async (req) => {
    auth.changePassword(ctx, actorOf(req), ChangePasswordInput.parse(req.body));
    return { ok: true };
  });

  // ---------- thông tin cơ sở (tên hiện trên giao diện và giấy in)
  app.get(`${P}/shop`, async (req) => {
    actorOf(req);
    return shop.getShop(ctx);
  });
  app.put(`${P}/shop`, async (req) => shop.saveShop(ctx, actorOf(req), ShopInput.parse(req.body)));

  // ---------- Excel đơn hằng ngày (cạnh bản sao lưu)
  app.get(`${P}/admin/orders-excel`, async (req) => ordersExcel.listOrdersExcel(ctx, actorOf(req)));
  app.put(`${P}/admin/orders-excel`, async (req) => {
    ordersExcel.setOrdersExcelEnabled(ctx, actorOf(req), z.object({ enabled: z.boolean() }).parse(req.body).enabled);
    return ordersExcel.listOrdersExcel(ctx, actorOf(req));
  });
  app.get(`${P}/admin/orders-excel/:name/download`, async (req, reply) => {
    const name = z.object({ name: z.string().max(80) }).parse(req.params).name;
    return xlsx(reply, name, ordersExcel.readOrdersExcel(ctx, actorOf(req), name));
  });

  // ---------- tài khoản
  app.get(`${P}/users`, async (req) => users.listUsers(ctx, actorOf(req)));
  app.post(`${P}/users`, async (req) => users.saveUser(ctx, actorOf(req), null, UserInput.parse(req.body)));
  app.put(`${P}/users/:id`, async (req) => users.saveUser(ctx, actorOf(req), Id.parse(req.params).id, UserInput.parse(req.body)));

  // ---------- bảng giá dịch vụ, xe, nhân viên, kỹ năng, khu vực
  app.get(`${P}/services`, async (req) => {
    actorOf(req);
    return catalog.listServices(ctx);
  });
  app.post(`${P}/services`, async (req) => catalog.saveService(ctx, actorOf(req), null, ServiceInput.parse(req.body)));
  app.put(`${P}/services/:id`, async (req) => catalog.saveService(ctx, actorOf(req), Id.parse(req.params).id, ServiceInput.parse(req.body)));
  app.get(`${P}/staff`, async (req) => {
    actorOf(req);
    return catalog.listStaff(ctx);
  });
  app.post(`${P}/staff`, async (req) => catalog.saveStaff(ctx, actorOf(req), null, StaffInput.parse(req.body)));
  app.put(`${P}/staff/:id`, async (req) => catalog.saveStaff(ctx, actorOf(req), Id.parse(req.params).id, StaffInput.parse(req.body)));
  app.get(`${P}/vehicles`, async (req) => {
    actorOf(req);
    return catalog.listVehicles(ctx);
  });
  app.post(`${P}/vehicles`, async (req) => catalog.saveVehicle(ctx, actorOf(req), null, VehicleInput.parse(req.body)));
  app.put(`${P}/vehicles/:id`, async (req) => catalog.saveVehicle(ctx, actorOf(req), Id.parse(req.params).id, VehicleInput.parse(req.body)));
  for (const table of ['skills', 'areas'] as const) {
    app.get(`${P}/${table}`, async (req) => {
      actorOf(req);
      return catalog.listNamed(ctx, table);
    });
    app.post(`${P}/${table}`, async (req) => catalog.saveNamed(ctx, actorOf(req), table, null, NamedInput.parse(req.body)));
    app.put(`${P}/${table}/:id`, async (req) => catalog.saveNamed(ctx, actorOf(req), table, Id.parse(req.params).id, NamedInput.parse(req.body)));
  }

  // ---------- vật tư đóng gói, kho
  app.get(`${P}/parts`, async (req) => parts.listParts(ctx, actorOf(req)));
  app.post(`${P}/parts`, async (req) => parts.savePart(ctx, actorOf(req), null, PartInput.parse(req.body)));
  app.put(`${P}/parts/:id`, async (req) => parts.savePart(ctx, actorOf(req), Id.parse(req.params).id, PartInput.parse(req.body)));
  app.post(`${P}/stock/in`, async (req) => parts.stockIn(ctx, actorOf(req), StockInInput.parse(req.body)));
  app.post(`${P}/stock/adjust`, async (req) => parts.adjustStock(ctx, actorOf(req), StockAdjustInput.parse(req.body)));
  app.get(`${P}/stock/moves`, async (req) => parts.listMoves(ctx, actorOf(req), z.object({ part: z.string().max(64).optional() }).parse(req.query).part ?? null));

  // ---------- đơn chuyển nhà
  const JobPhoto = z.object({ id: z.string().min(1).max(64), photoId: z.string().min(1).max(64) });
  app.get(`${P}/jobs`, async (req) => jobs.listJobs(ctx, actorOf(req), JobListQuery.parse(req.query)));
  app.get(`${P}/jobs/counts`, async (req) => {
    requireView(actorOf(req));
    return jobs.statusCounts(ctx);
  });
  app.get(`${P}/jobs/export`, async (req, reply) => {
    const a = actorOf(req);
    const list = jobs.listJobs(ctx, a, JobListQuery.parse({ ...(req.query as object), limit: 500 }));
    return xlsx(reply, `don-chuyen-nha_${shop.shopDay(ctx)}.xlsx`, await reports.jobsXlsx(ctx, a, list, reqLang(req)));
  });
  app.post(`${P}/jobs`, async (req) => jobs.createJob(ctx, actorOf(req), JobCreateInput.parse(req.body)));
  app.get(`${P}/jobs/:id`, async (req) => jobs.getJob(ctx, actorOf(req), Id.parse(req.params).id));
  app.put(`${P}/jobs/:id`, async (req) => jobs.updateJob(ctx, actorOf(req), Id.parse(req.params).id, JobEditInput.parse(req.body)));
  app.post(`${P}/jobs/:id/status`, async (req) => jobs.changeStatus(ctx, actorOf(req), Id.parse(req.params).id, JobStatusInput.parse(req.body)));
  app.post(`${P}/jobs/:id/quote`, async (req) => jobs.quote(ctx, actorOf(req), Id.parse(req.params).id, QuoteInput.parse(req.body)));
  app.post(`${P}/jobs/:id/approve`, async (req) => jobs.approve(ctx, actorOf(req), Id.parse(req.params).id, ApproveInput.parse(req.body)));
  app.post(`${P}/jobs/:id/assign`, async (req) => jobs.assign(ctx, actorOf(req), Id.parse(req.params).id, AssignInput.parse(req.body)));
  app.post(`${P}/jobs/:id/issue`, async (req) => jobs.issuePart(ctx, actorOf(req), Id.parse(req.params).id, IssuePartInput.parse(req.body)));
  app.post(`${P}/jobs/:id/return`, async (req) => jobs.returnPart(ctx, actorOf(req), Id.parse(req.params).id, ReturnPartInput.parse(req.body)));
  app.post(`${P}/jobs/:id/payments`, async (req) => jobs.addPayment(ctx, actorOf(req), Id.parse(req.params).id, PaymentInput.parse(req.body)));
  app.post(`${P}/jobs/:id/refund`, async (req) => jobs.refund(ctx, actorOf(req), Id.parse(req.params).id, RefundInput.parse(req.body)));
  app.post(`${P}/jobs/:id/accept`, async (req) => jobs.accept(ctx, actorOf(req), Id.parse(req.params).id, AcceptInput.parse(req.body)));
  app.post(`${P}/jobs/:id/cancel`, async (req) => jobs.cancelJob(ctx, actorOf(req), Id.parse(req.params).id, JobCancelInput.parse(req.body)));
  app.put(`${P}/jobs/:id/items`, async (req) => moving.saveItems(ctx, actorOf(req), Id.parse(req.params).id, ItemsSaveInput.parse(req.body)));
  app.post(`${P}/jobs/:id/surcharges`, async (req) => moving.addSurcharge(ctx, actorOf(req), Id.parse(req.params).id, SurchargeInput.parse(req.body)));
  app.post(`${P}/jobs/:id/claims`, async (req) => moving.addClaim(ctx, actorOf(req), Id.parse(req.params).id, ClaimInput.parse(req.body)));
  app.post(`${P}/claims/:id/decide`, async (req) => moving.decideClaim(ctx, actorOf(req), Id.parse(req.params).id, ClaimDecideInput.parse(req.body)));
  app.post(`${P}/jobs/:id/notes`, async (req) => jobs.addNote(ctx, actorOf(req), Id.parse(req.params).id, NoteInput.parse(req.body)));
  app.post(`${P}/jobs/:id/photos`, async (req) => jobs.addPhoto(ctx, actorOf(req), Id.parse(req.params).id, PhotoInput.parse(req.body)));
  app.get(`${P}/jobs/:id/photos/:photoId`, async (req, reply) => {
    const p = JobPhoto.parse(req.params);
    const ph = jobs.getPhoto(ctx, actorOf(req), p.id, p.photoId);
    return reply.header('Content-Type', ph.mime).header('Cache-Control', 'private, max-age=86400').send(ph.data);
  });

  // ---------- điều phối: chuyến, xe, đội, lịch, gợi ý, check-in/out, giờ công, kiểm đếm, chi phí chuyến
  app.get(`${P}/jobs/:id/visits`, async (req) => dispatch.visitsOfJob(ctx, actorOf(req), Id.parse(req.params).id));
  app.post(`${P}/jobs/:id/visits`, async (req) => dispatch.scheduleVisit(ctx, actorOf(req), Id.parse(req.params).id, VisitInput.parse(req.body)));
  app.put(`${P}/visits/:id`, async (req) => dispatch.updateVisit(ctx, actorOf(req), Id.parse(req.params).id, VisitUpdateInput.parse(req.body)));
  app.post(`${P}/visits/:id/cancel`, async (req) => dispatch.cancelVisit(ctx, actorOf(req), Id.parse(req.params).id, VisitCancelInput.parse(req.body)));
  app.post(`${P}/visits/:id/checkin`, async (req) => dispatch.checkIn(ctx, actorOf(req), Id.parse(req.params).id, CheckInInput.parse(req.body ?? {})));
  app.post(`${P}/visits/:id/checkout`, async (req) => dispatch.checkOut(ctx, actorOf(req), Id.parse(req.params).id, CheckOutInput.parse(req.body ?? {})));
  app.post(`${P}/visits/:id/count`, async (req) => dispatch.countItems(ctx, actorOf(req), Id.parse(req.params).id, CountInput.parse(req.body)));
  app.post(`${P}/visits/:id/costs`, async (req) => dispatch.addTripCost(ctx, actorOf(req), Id.parse(req.params).id, TripCostInput.parse(req.body)));
  app.post(`${P}/visits/:id/labor`, async (req) => dispatch.editLabor(ctx, actorOf(req), Id.parse(req.params).id, LaborEditInput.parse(req.body)));
  app.get(`${P}/schedule`, async (req) => dispatch.schedule(ctx, actorOf(req), ScheduleQuery.parse(req.query)));
  app.get(`${P}/dispatch/suggest`, async (req) => dispatch.suggest(ctx, actorOf(req), SuggestQuery.parse(req.query)));
  app.get(`${P}/dispatch/vehicles`, async (req) => dispatch.suggestVehicles(ctx, actorOf(req), SuggestQuery.parse(req.query)));
  app.get(`${P}/cod`, async (req) => dispatch.codStatus(ctx, actorOf(req)));
  app.post(`${P}/cod/remit`, async (req) => dispatch.remit(ctx, actorOf(req), RemitInput.parse(req.body)));

  // Mã VietQR cho khách chuyển khoản đúng số tiền (tạo ngay trên máy, không cần mạng)
  app.get(`${P}/vietqr`, async (req) => {
    actorOf(req);
    const q = z.object({ amount: z.coerce.number().int().min(0).max(1_000_000_000), code: z.string().max(30).regex(/^[\w-]*$/).default('') }).parse(req.query);
    const s = shop.getShop(ctx);
    if (!s.bankBin || !s.bankAccountNo) return { payload: null };
    return { payload: buildVietQr({ bankBin: s.bankBin, accountNo: s.bankAccountNo, amountMinor: q.amount, content: q.code ? `Chuyen nha ${q.code}` : 'Chuyen nha' }), accountNo: s.bankAccountNo, accountName: s.bankAccountName };
  });

  // ---------- khách hàng
  app.get(`${P}/customers`, async (req) => customers.listCustomers(ctx, actorOf(req), z.object({ q: z.string().max(80).default('') }).parse(req.query).q));
  app.get(`${P}/customers/:id`, async (req) => customers.getCustomer(ctx, actorOf(req), Id.parse(req.params).id));
  app.post(`${P}/customers`, async (req) => customers.saveCustomer(ctx, actorOf(req), null, CustomerInput.parse(req.body)));
  app.put(`${P}/customers/:id`, async (req) => customers.saveCustomer(ctx, actorOf(req), Id.parse(req.params).id, CustomerInput.parse(req.body)));

  // ---------- thu chi, sổ quỹ, kiểm két
  app.get(`${P}/cash`, async (req) => cash.cashBook(ctx, actorOf(req), Day.parse(req.query).day ?? shop.shopDay(ctx)));
  app.post(`${P}/cash/entries`, async (req) => cash.addEntry(ctx, actorOf(req), CashEntryInput.parse(req.body)));
  app.delete(`${P}/cash/entries/:id`, async (req) => {
    cash.deleteEntry(ctx, actorOf(req), Id.parse(req.params).id);
    return { ok: true };
  });
  app.post(`${P}/cash/count`, async (req) => cash.countCash(ctx, actorOf(req), CashCountInput.parse(req.body)));

  // ---------- tiền công
  const Range = (q: unknown) => PeriodInput.parse(q);
  app.get(`${P}/payroll`, async (req) => {
    const r = Range(req.query);
    return payroll.payroll(ctx, actorOf(req), r.from, r.to);
  });
  app.post(`${P}/payroll/items`, async (req) => payroll.addItem(ctx, actorOf(req), PayrollItemInput.parse(req.body)));
  app.delete(`${P}/payroll/items/:id`, async (req) => {
    payroll.deleteItem(ctx, actorOf(req), Id.parse(req.params).id);
    return { ok: true };
  });
  app.get(`${P}/payroll/periods`, async (req) => payroll.listPeriods(ctx, actorOf(req)));
  app.post(`${P}/payroll/periods`, async (req) => {
    const r = Range(req.body);
    return payroll.closePeriod(ctx, actorOf(req), r.from, r.to);
  });
  app.post(`${P}/payroll/periods/:id/reopen`, async (req) => payroll.reopenPeriod(ctx, actorOf(req), Id.parse(req.params).id, ReopenInput.parse(req.body)));
  app.get(`${P}/staff/:id/rates`, async (req) => payroll.getRates(ctx, actorOf(req), Id.parse(req.params).id));
  app.get(`${P}/staff-salaries`, async (req) => payroll.currentSalaries(ctx, actorOf(req)));
  app.get(`${P}/staff/:id/salary`, async (req) => payroll.getSalary(ctx, actorOf(req), Id.parse(req.params).id));
  app.put(`${P}/staff/:id/salary`, async (req) => payroll.saveSalary(ctx, actorOf(req), Id.parse(req.params).id, StaffSalaryInput.parse(req.body)));
  app.put(`${P}/staff/:id/rates`, async (req) => payroll.saveRates(ctx, actorOf(req), Id.parse(req.params).id, StaffRatesInput.parse(req.body)));

  // ---------- báo cáo, xuất Excel
  app.get(`${P}/reports`, async (req) => {
    const r = Range(req.query);
    return reports.report(ctx, actorOf(req), r.from, r.to);
  });
  app.get(`${P}/reports/export`, async (req, reply) => {
    const r = Range(req.query);
    return xlsx(reply, `bao-cao_${r.from}_${r.to}.xlsx`, await reports.reportXlsx(ctx, actorOf(req), r.from, r.to, reqLang(req)));
  });
  app.get(`${P}/payroll/export`, async (req, reply) => {
    const r = Range(req.query);
    return xlsx(reply, `tien-cong_${r.from}_${r.to}.xlsx`, await reports.payrollXlsx(ctx, actorOf(req), r.from, r.to, reqLang(req)));
  });

  // ---------- cập nhật tức thời cho các màn hình đang mở (bảng việc, lịch điều phối, danh sách đơn, kho)
  const streams = new Set<() => void>();
  app.addHook('onClose', async () => {
    for (const end of [...streams]) end();
  });
  app.get(`${P}/events`, async (req, reply) => {
    actorOf(req);
    reply.hijack();
    const res = reply.raw;
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    res.write('event: hello\ndata: {}\n\n');
    const onChange = (kind: string) => res.write(`event: change\ndata: ${JSON.stringify({ kind })}\n\n`);
    ctx.events.on('change', onChange);
    const ping = setInterval(() => res.write(': ping\n\n'), 25_000);
    const stop = () => {
      clearInterval(ping);
      ctx.events.off('change', onChange);
      streams.delete(end);
    };
    const end = () => {
      stop();
      res.end();
    };
    streams.add(end);
    req.raw.on('close', stop);
  });
}
