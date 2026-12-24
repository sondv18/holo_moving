// SPDX-License-Identifier: GPL-3.0-or-later
// Tổng quan: số đơn theo trạng thái, đơn chưa có chuyến, trễ hẹn; người xem được báo cáo thấy luôn báo cáo kỳ:
// doanh thu, lãi từng đơn, công suất xe, nhiên liệu so định mức, hỏng mất và bồi thường (BR-25, BR-36, BR-40, BR-41).
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { Download, Printer } from 'lucide-react';
import { JOB_STATUS_LABELS, OPEN_STATUSES, PAY_METHOD_LABELS, PAY_METHODS, PRIORITY_LABELS, ROLE_LABELS, type JobListItemDto, type ReportDto, type ShopDto, type StatusCounts } from '@moving/shared';
import { api, download, errMsg } from '../lib/api.ts';
import { t, viDates } from '../lib/i18n.ts';
import { fmtDate, fmtNum, fmtVnd } from '../lib/format.ts';
import { toast, useApp } from '../lib/store.ts';
import { PeriodPicker, presets, type Period } from '../components/PeriodPicker.tsx';
import { Button, Card, Loading, PageHeader, cx } from '../components/ui.tsx';
import { OnboardingChecklist } from '../onboarding/index.ts';
import { JobTable } from './Jobs.tsx';

/** Phút thành giờ / ngày cho dễ đọc: đơn chuyển nhà thường hẹn trước nhiều ngày. */
function duration(min: number): string {
  if (min < 60) return t('{n} phút', { n: fmtNum(Math.round(min)) });
  if (min < 48 * 60) return t('{n} giờ', { n: fmtNum(Math.round(min / 6) / 10) });
  return t('{n} ngày', { n: fmtNum(Math.round(min / 144) / 10) });
}

export default function Dashboard() {
  const me = useApp((s) => s.me)!;
  const can = useApp((s) => s.can);
  const shop = useQuery({ queryKey: ['shop'], queryFn: () => api.get<ShopDto>('/shop') });
  const view = can('job.view');
  const counts = useQuery({ queryKey: ['job-counts'], queryFn: () => api.get<StatusCounts>('/jobs/counts'), enabled: view });
  const overdue = useQuery({ queryKey: ['jobs', 'dash-late'], queryFn: () => api.get<JobListItemDto[]>('/jobs?filter=late&limit=10'), enabled: view });
  const c = counts.data;
  return (
    <div className="space-y-4">
      <PageHeader title={shop.data?.name ?? 'HOLO Moving'} subtitle={`${me.fullName} · ${t(ROLE_LABELS[me.role])}`} />
      <OnboardingChecklist />
      {view && (
        <div data-tour="dash-status" className="grid min-h-16 grid-cols-2 gap-2 sm:grid-cols-5 lg:grid-cols-10 print:hidden">
          {c && (
            <>
          {OPEN_STATUSES.map((s) => (
            <Link key={s} to={`/jobs?f=${s === 'ready' ? 'ready' : s === 'quoted' ? 'quoted' : 'open'}`} className="rounded-xl border border-slate-200 bg-white px-3 py-2 hover:border-brand-300">
              <div className="truncate text-xs text-slate-500">{t(JOB_STATUS_LABELS[s])}</div>
              <div className="text-xl font-bold tabular">{c[s]}</div>
            </Link>
          ))}
          <Link to="/jobs?f=unscheduled" className={cx('rounded-xl border px-3 py-2', c.unscheduled ? 'border-amber-300 bg-amber-50 text-amber-800' : 'border-slate-200 bg-white')}>
            <div className="truncate text-xs">{t('Chưa có chuyến')}</div>
            <div className="text-xl font-bold tabular">{c.unscheduled}</div>
          </Link>
          <Link to="/jobs?f=late" className={cx('rounded-xl border px-3 py-2', c.late ? 'border-red-300 bg-red-50 text-red-700' : 'border-slate-200 bg-white')}>
            <div className="truncate text-xs">{t('Trễ hẹn')}</div>
            <div className="text-xl font-bold tabular">{c.late}</div>
          </Link>
            </>
          )}
        </div>
      )}
      {view && !!overdue.data?.length && (
        <Card title={t('Đơn trễ hẹn: đã qua giờ chuyến, đội chưa check-in')} className="print:hidden">
          <JobTable rows={overdue.data} compact />
        </Card>
      )}
      {can('report.view') ? (
        <ReportSection />
      ) : (
        <Card title={t('Quy trình một đơn chuyển nhà')}>
          <ol className="list-decimal space-y-1 pl-5 text-sm text-slate-600">
            <li>{t('Nhận yêu cầu: địa chỉ đi và đến, tầng, thang máy, danh sách đồ.')}</li>
            <li>{t('Khảo sát, báo giá theo xe, khối lượng, nhân công; khách duyệt, đặt cọc.')}</li>
            <li>{t('Xếp chuyến: xe, tài xế, đội bốc xếp; hệ thống chặn trùng lịch người và xe.')}</li>
            <li>{t('Đếm đồ lúc bốc và lúc giao, chụp ảnh; ghi phát sinh, hỏng, mất nếu có.')}</li>
            <li>{t('Bàn giao, thu tiền; tài xế đối soát tiền thu hộ và chi phí chuyến.')}</li>
          </ol>
        </Card>
      )}
    </div>
  );
}

/** Khối báo cáo: chọn kỳ, In, Excel và các bảng số liệu (BR-25). */
function ReportSection() {
  const [p, setP] = useState<Period>(() => presets()[2]!.p);
  const q = useQuery({ queryKey: ['report', p.from, p.to], queryFn: () => api.get<ReportDto>(`/reports?from=${p.from}&to=${p.to}`) });
  const r = q.data;
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 print:hidden">
        <div data-tour="reports-period">
          <PeriodPicker value={p} onChange={setP} />
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => window.print()}>
            <Printer size={16} /> {t('In')}
          </Button>
          <Button data-tour="reports-export" variant="outline" onClick={() => void download(`/reports/export?from=${p.from}&to=${p.to}`, 'bao-cao.xlsx').catch((e) => toast(errMsg(e), 'error'))}>
            <Download size={16} /> {t('Excel')}
          </Button>
        </div>
      </div>
      <div className="mb-3 hidden text-sm print:block">
        {fmtDate(p.from)} → {fmtDate(p.to)}
      </div>
      <div data-tour="reports-stats" className="mb-4">
      {!r ? (
        <Loading />
      ) : (
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Tile label={t('Doanh thu')} value={fmtVnd(r.revenue)} sub={r.discount ? t('đã trừ giảm giá {n}', { n: fmtVnd(r.discount) }) : undefined} strong />
            <Tile label={t('Lãi gộp')} value={fmtVnd(r.grossProfit)} sub={t('doanh thu − vật tư − chi phí chuyến')} tone={r.grossProfit < 0 ? 'red' : undefined} />
            <Tile
              label={t('Đơn đã bàn giao')}
              value={fmtNum(r.done)}
              sub={t('nhận {a} · hủy {b} · thôi chuyển {c}', { a: r.received, b: r.cancelled, c: r.notMoved })}
            />
            <Tile
              label={t('Phản hồi trung bình')}
              value={r.avgResponseMin === null ? '—' : duration(r.avgResponseMin)}
              sub={t('đúng hẹn {a}', { a: r.onTimeRate === null ? '—' : `${r.onTimeRate}%` })}
            />
          </div>
      )}
      </div>
      {r && (
        <div className="space-y-4">

          <Card title={t('Doanh thu theo ngày')}>
            <DayBars data={r.byDay} from={r.from} to={r.to} />
          </Card>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card title={t('Theo người phụ trách')}>
              <table className="w-full text-sm tabular">
                <thead className="text-right text-xs text-slate-500">
                  <tr>
                    <th className="py-1 pr-3 text-left">{t('Người')}</th>
                    <th className="pr-3">{t('Đơn')}</th>
                    <th className="pr-3">{t('Chuyến')}</th>
                    <th className="pr-3">{t('Giờ công')}</th>
                    <th className="pr-3">{t('Doanh thu dịch vụ')}</th>
                    <th>{t('Hoa hồng')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-right">
                  {r.byTech.map((s) => (
                    <tr key={s.staffId}>
                      <td className="py-1.5 pr-3 text-left font-medium">{s.name}</td>
                      <td className="pr-3">{s.jobs}</td>
                      <td className="pr-3">{s.visits}</td>
                      <td className="pr-3">{fmtNum(Math.round(s.laborMinutes / 6) / 10)}h</td>
                      <td className="pr-3 font-semibold">{fmtVnd(s.laborRevenue)}</td>
                      <td>{fmtVnd(s.commission)}</td>
                    </tr>
                  ))}
                  {r.byTech.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-3 text-left text-slate-500">
                        {t('Không có đơn bàn giao trong kỳ.')}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </Card>
            <Card title={t('Cơ cấu doanh thu')}>
              <dl className="space-y-1.5 text-sm tabular">
                <Line label={t('Dịch vụ (xe, nhân công, tầng, km)')} value={fmtVnd(r.laborRevenue)} />
                <Line label={t('Phát sinh')} value={fmtVnd(r.surchargeRevenue)} />
                <Line label={t('Vật tư đóng gói')} value={fmtVnd(r.partsRevenue)} />
                <Line label={t('Phí khảo sát')} value={fmtVnd(r.inspectionFees)} />
                <Line label={`− ${t('Giảm giá')}`} value={`−${fmtVnd(r.discount)}`} muted />
                <Line label={`− ${t('Bồi thường')}`} value={`−${fmtVnd(r.compensation)}`} muted />
                <Line label={`− ${t('Giá vốn vật tư')}`} value={`−${fmtVnd(r.partsCost)}`} muted />
                <Line label={`− ${t('Chi phí chuyến')}`} value={`−${fmtVnd(r.tripCosts)}`} muted />
                <div className="border-t border-slate-200 pt-1.5">
                  <Line label={t('Lãi gộp')} value={fmtVnd(r.grossProfit)} strong />
                </div>
              </dl>
              {r.refunds > 0 && <p className="mt-3 text-xs text-slate-500">{t('Đã hoàn tiền cho khách trong kỳ: {n}.', { n: fmtVnd(r.refunds) })}</p>}
              {r.laborCost > 0 && <p className="mt-1 text-xs text-slate-500">{t('Tiền giờ công đội trong kỳ: {n}.', { n: fmtVnd(r.laborCost) })}</p>}
              {r.codHeld > 0 && (
                <p className="mt-1 text-xs text-amber-700">
                  {t('Tài xế đang giữ tiền thu hộ chưa đối soát: {n}.', { n: fmtVnd(r.codHeld) })}{' '}
                  <Link to="/cod" className="underline">
                    {t('Xem')}
                  </Link>
                </p>
              )}
            </Card>
            <Card title={t('Thời gian phản hồi theo mức ưu tiên')}>
              {r.responseByPriority.length ? (
                <ul className="divide-y divide-slate-100 text-sm tabular">
                  {r.responseByPriority.map((x) => (
                    <li key={x.priority} className="flex justify-between py-1.5">
                      <span>
                        {t(PRIORITY_LABELS[x.priority])} <span className="text-slate-400">({x.jobs})</span>
                      </span>
                      <span className="font-semibold">{duration(x.avgMin)}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-slate-500">{t('Chưa có đơn nào có chuyến check-in trong kỳ.')}</p>
              )}
              <p className="mt-2 text-xs text-slate-500">{t('Tính từ lúc nhận yêu cầu tới lúc chuyến đầu tiên check-in.')}</p>
            </Card>
            <Card title={t('Công suất xe')} className="lg:col-span-2">
              {r.byVehicle.length ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm tabular">
                    <thead className="text-right text-xs text-slate-500">
                      <tr>
                        <th className="py-1 pr-3 text-left">{t('Xe')}</th>
                        <th className="pr-3">{t('Chuyến')}</th>
                        <th className="pr-3">{t('Giờ chạy')}</th>
                        <th className="pr-3">{t('Công suất')}</th>
                        <th className="pr-3">{t('Km')}</th>
                        <th className="pr-3">{t('Nhiên liệu')}</th>
                        <th className="pr-3">{t('Lít thực / định mức')}</th>
                        <th>{t('Phí đường, gửi xe')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-right">
                      {r.byVehicle.map((v) => (
                        <tr key={v.vehicleId}>
                          <td className="py-1.5 pr-3 text-left font-medium">
                            {v.name}
                            {v.plate && <span className="ml-1 text-xs text-slate-500">{v.plate}</span>}
                          </td>
                          <td className="pr-3">{v.trips}</td>
                          <td className="pr-3">{fmtNum(Math.round(v.minutes / 6) / 10)}h</td>
                          <td className="pr-3">
                            <span className="inline-flex items-center gap-1.5">
                              <span className="inline-block h-2 w-14 rounded-r bg-slate-100">
                                <span className="block h-2 rounded-r bg-brand-500" style={{ width: `${Math.min(100, v.utilization)}%` }} />
                              </span>
                              {v.utilization}%
                            </span>
                          </td>
                          <td className="pr-3">{fmtNum(v.km)}</td>
                          <td className="pr-3">{fmtVnd(v.fuelCost)}</td>
                          <td className={cx('pr-3', v.fuelNormLiters > 0 && v.fuelLiters > v.fuelNormLiters * 1.1 && 'font-semibold text-red-600')}>
                            {fmtNum(v.fuelLiters)} / {fmtNum(v.fuelNormLiters)}
                          </td>
                          <td>{fmtVnd(v.otherCosts)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="text-sm text-slate-500">{t('Chưa có xe nào.')}</p>
              )}
              <p className="mt-2 text-xs text-slate-500">{t('Công suất = giờ chạy các chuyến chở / (số ngày × giờ chạy mỗi ngày ở Cài đặt). Lít thực đỏ khi vượt định mức quá 10%.')}</p>
            </Card>
            <Card title={t('Hỏng, mất, bồi thường')}>
              <dl className="space-y-1.5 text-sm tabular">
                <Line label={t('Chờ xử lý')} value={fmtNum(r.claims.open)} />
                <Line label={t('Chấp nhận bồi thường')} value={fmtNum(r.claims.accepted)} />
                <Line label={t('Từ chối')} value={fmtNum(r.claims.rejected)} />
                <div className="border-t border-slate-200 pt-1.5">
                  <Line label={t('Tiền bồi thường')} value={fmtVnd(r.compensation)} strong />
                </div>
                <Line label={t('Đã trừ vào tiền công')} value={fmtVnd(r.deducted)} muted />
              </dl>
            </Card>
            <Card title={t('Theo khu vực')}>
              <Bars rows={r.byArea.map((s) => ({ label: s.name || t('Chưa chọn'), value: s.revenue, note: `×${s.jobs}` }))} empty={t('Không có số liệu.')} />
            </Card>
            <Card title={t('Lãi từng đơn')} className="lg:col-span-2">
              {r.jobProfit.length ? (
                <div className="max-h-72 overflow-y-auto">
                  <table className="w-full text-sm tabular">
                    <thead className="text-right text-xs text-slate-500">
                      <tr>
                        <th className="py-1 pr-3 text-left">{t('Đơn')}</th>
                        <th className="pr-3">{t('Doanh thu')}</th>
                        <th className="pr-3">{t('Vật tư')}</th>
                        <th className="pr-3">{t('Công đội')}</th>
                        <th className="pr-3">{t('Chi phí chuyến')}</th>
                        <th>{t('Lãi')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-right">
                      {r.jobProfit.slice(0, 50).map((x) => (
                        <tr key={x.id}>
                          <td className="py-1.5 pr-3 text-left">
                            <Link to={`/jobs/${x.id}`} className="text-brand-700 hover:underline">
                              {x.code}
                            </Link>
                            <div className="max-w-72 truncate text-xs text-slate-500">{x.route}</div>
                          </td>
                          <td className="pr-3">{fmtVnd(x.revenue)}</td>
                          <td className="pr-3">{fmtVnd(x.partsCost)}</td>
                          <td className="pr-3">{fmtVnd(x.labor)}</td>
                          <td className="pr-3">{fmtVnd(x.tripCosts)}</td>
                          <td className={cx('font-semibold', x.profit < 0 && 'text-red-600')}>{fmtVnd(x.profit)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="text-sm text-slate-500">{t('Không có số liệu.')}</p>
              )}
              <p className="mt-2 text-xs text-slate-500">{t('Lãi = doanh thu − giá vốn vật tư − hoa hồng và tiền giờ công đội − chi phí chuyến của đơn.')}</p>
            </Card>
            <Card title={t('Vật tư đóng gói dùng nhiều')}>
              <Bars rows={r.topParts.slice(0, 10).map((s) => ({ label: s.name, value: s.amount, note: `×${s.qty}` }))} empty={t('Không có số liệu.')} />
            </Card>
            <Card title={t('Dịch vụ bán nhiều')}>
              <Bars rows={r.topLabor.slice(0, 10).map((s) => ({ label: s.name, value: s.amount, note: `×${s.qty}` }))} empty={t('Không có số liệu.')} />
            </Card>
            <Card title={t('Theo cách thanh toán')}>
              <Bars rows={PAY_METHODS.map((m) => ({ label: t(PAY_METHOD_LABELS[m]), value: r.byMethod[m] }))} empty="" />
            </Card>
            <Card title={t('Thu chi và lãi lỗ')}>
              <dl className="space-y-1.5 text-sm tabular">
                <Line label={t('Lãi gộp dịch vụ')} value={fmtVnd(r.grossProfit)} />
                {r.cash
                  .filter((x) => x.kind === 'in')
                  .map((x) => (
                    <Line key={'i' + x.category} label={`+ ${x.category}`} value={fmtVnd(x.amount)} muted />
                  ))}
                {r.cash
                  .filter((x) => x.kind === 'out')
                  .map((x) => (
                    <Line key={'o' + x.category} label={`− ${x.category}`} value={`−${fmtVnd(x.amount)}`} muted />
                  ))}
                <div className="border-t border-slate-200 pt-1.5">
                  <Line label={t('Lãi lỗ (đã trừ tiền giờ công)')} value={fmtVnd(r.profit)} strong />
                </div>
              </dl>
              <p className="mt-3 text-xs text-slate-500">
                {t('Hoa hồng trong kỳ {n}: chỉ trừ vào lãi lỗ khi đã lập phiếu chi Lương.', { n: fmtVnd(r.commission) })}
                {r.newCustomers > 0 && ` ${t('Khách mới: {n}.', { n: r.newCustomers })}`}
              </p>
            </Card>
            <Card title={t('Vật tư sắp hết')} actions={<Link to="/parts" className="text-sm text-brand-700 hover:underline">{t('Kho vật tư')}</Link>}>
              {r.lowStock.length ? (
                <ul className="divide-y divide-slate-100 text-sm">
                  {r.lowStock.map((x) => (
                    <li key={x.id} className="flex justify-between py-1.5">
                      <span>{x.name}</span>
                      <span className="font-semibold text-red-600 tabular">
                        {x.stock} / {x.minStock}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-slate-500">{t('Không có vật tư nào dưới mức tối thiểu.')}</p>
              )}
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}

function Tile({ label, value, sub, strong, tone }: { label: string; value: string; sub?: string; strong?: boolean; tone?: 'red' }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
      <div className="text-xs text-slate-500">{label}</div>
      <div className={cx('mt-0.5 font-bold tabular', strong ? 'text-2xl text-brand-700' : 'text-xl text-slate-900', tone === 'red' && 'text-red-600')}>{value}</div>
      {sub && <div className="text-xs text-slate-500">{sub}</div>}
    </div>
  );
}

function Line({ label, value, strong, muted }: { label: string; value: string; strong?: boolean; muted?: boolean }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className={muted ? 'text-slate-500' : 'text-slate-700'}>{label}</dt>
      <dd className={strong ? 'text-base font-bold' : 'font-semibold'}>{value}</dd>
    </div>
  );
}

/** Thanh ngang so sánh (một chuỗi, một màu). */
function Bars({ rows, empty }: { rows: { label: string; value: number; note?: string }[]; empty: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  if (!rows.length || rows.every((r) => !r.value)) return <p className="text-sm text-slate-500">{empty || t('Không có số liệu.')}</p>;
  return (
    <ul className="space-y-2 text-sm">
      {rows.map((r) => (
        <li key={r.label} title={`${r.label}: ${fmtVnd(r.value)}`}>
          <div className="mb-0.5 flex justify-between gap-2">
            <span className="truncate">
              {r.label} {r.note && <span className="text-slate-400">{r.note}</span>}
            </span>
            <span className="font-semibold tabular">{fmtVnd(r.value)}</span>
          </div>
          <div className="h-2 rounded-r bg-slate-100">
            <div className="h-2 rounded-r bg-brand-500" style={{ width: `${(r.value / max) * 100}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Cột doanh thu theo ngày, có chú thích khi rê chuột. */
function DayBars({ data: raw, from, to }: { data: ReportDto['byDay']; from: string; to: string }) {
  const [hover, setHover] = useState<number | null>(null);
  if (!raw.length) return <p className="text-sm text-slate-500">{t('Không có số liệu.')}</p>;
  const days: string[] = [];
  for (let d = new Date(`${from}T00:00:00Z`); days.length <= 92 && d <= new Date(`${to}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + 1)) days.push(d.toISOString().slice(0, 10));
  const byDay = new Map(raw.map((d) => [d.day, d]));
  const data = days.length <= 92 ? days.map((day) => byDay.get(day) ?? { day, received: 0, done: 0, revenue: 0 }) : raw;
  const max = Math.max(1, ...data.map((d) => d.revenue));
  const h = hover !== null ? data[hover]! : null;
  return (
    <div>
      <div className="mb-2 h-5 text-sm text-slate-600">
        {h ? `${viDates(h.day)} · ${fmtVnd(h.revenue)} · ${t('nhận {a} đơn, bàn giao {b} đơn', { a: h.received, b: h.done })}` : t('Rê chuột vào cột để xem số liệu')}
      </div>
      <div className="flex h-40 items-end gap-[2px] border-b border-slate-200" onMouseLeave={() => setHover(null)}>
        {data.map((d, i) => (
          <div key={d.day} className="flex h-full min-w-0 flex-1 cursor-default items-end" onMouseEnter={() => setHover(i)}>
            {d.revenue > 0 && <div className={cx('mx-auto w-full max-w-10 rounded-t', hover === i ? 'bg-brand-700' : 'bg-brand-500')} style={{ height: `${Math.max(2, (d.revenue / max) * 100)}%` }} />}
          </div>
        ))}
      </div>
      <div className="mt-1 flex justify-between text-xs text-slate-400">
        <span>{viDates(data[0]!.day)}</span>
        {data.length > 1 && <span>{viDates(data[data.length - 1]!.day)}</span>}
      </div>
    </div>
  );
}
