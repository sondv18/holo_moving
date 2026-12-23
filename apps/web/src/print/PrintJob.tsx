// SPDX-License-Identifier: GPL-3.0-or-later
// In khổ máy in nhiệt 80mm / 58mm (trưởng đội mang máy in nhỏ theo xe): phiếu nhận yêu cầu, báo giá, biên bản bàn giao kèm danh sách đồ đã giao,
// hỏng, mất và bồi thường.
import { useEffect } from 'react';
import { useParams, useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { CLAIM_KIND_LABELS, PAY_METHOD_LABELS, PRIORITY_LABELS, toM3, type JobDto, type ShopDto } from '@moving/shared';
import { api } from '../lib/api.ts';
import { autoPrint } from '../lib/print.ts';
import { t } from '../lib/i18n.ts';
import { fmtDateTime, fmtNum } from '../lib/format.ts';
import { QrImage } from '../components/QrImage.tsx';

const Line = ({ l, r, b }: { l: string; r: string; b?: boolean }) => (
  <div className={`row ${b ? 'b' : ''}`}>
    <span>{l}</span>
    <span>{r}</span>
  </div>
);
const dt = (ms: number) => fmtDateTime(ms);

/** Tầng và thang máy của một đầu lộ trình. */
const floor = (n: number, elevator: boolean) => (n <= 1 ? t('Tầng trệt') : `${t('Tầng {n}', { n })}, ${elevator ? t('thang máy') : t('đi bộ')}`);

export type PrintKind = 'receipt' | 'quote' | 'acceptance';

export default function PrintJob() {
  const { id } = useParams();
  const [sp] = useSearchParams();
  const kind = (sp.get('kind') as PrintKind) || 'receipt';
  const shop = useQuery({ queryKey: ['shop'], queryFn: () => api.get<ShopDto>('/shop') });
  const jq = useQuery({ queryKey: ['job', id], queryFn: () => api.get<JobDto>(`/jobs/${id}`) });
  const ready = !!shop.data && !!jq.data;
  useEffect(() => {
    if (ready) autoPrint();
  }, [ready]);
  if (!shop.data || !jq.data) return null;
  const s = shop.data;
  const j = jq.data;
  const w = s.paperWidth === '58' ? 58 : 80;
  const approved = j.lines.filter((l) => l.state === 'approved');
  // Phiếu nhận có thể in lại sau khi khách đã trả thêm: tiền cọc chỉ tính các khoản cọc
  const deposit = j.payments.reduce((a, p) => a + (p.kind === 'deposit' ? p.amount : 0), 0);
  const shown = kind === 'quote' ? j.lines.filter((l) => l.state !== 'declined') : approved;
  const title = kind === 'receipt' ? t('PHIẾU NHẬN YÊU CẦU CHUYỂN NHÀ') : kind === 'quote' ? t('BÁO GIÁ CHUYỂN NHÀ') : t('BIÊN BẢN BÀN GIAO');
  return (
    <div className="receipt" style={{ width: `${w - 6}mm` }}>
      <style>{`
        @page { size: ${w}mm auto; margin: 0; }
        html, body, #root { height: auto; background: #fff; }
        body { margin: 0; }
        .receipt { margin: 0 auto; padding: 2mm 3mm; font-family: Arial, 'Segoe UI', sans-serif; font-size: ${w === 58 ? 10 : 12}px; color: #000; line-height: 1.3; }
        .receipt .c { text-align: center; }
        .receipt .b { font-weight: bold; }
        .receipt .big { font-size: ${w === 58 ? 13 : 16}px; font-weight: bold; }
        .receipt .code { font-size: ${w === 58 ? 16 : 20}px; font-weight: bold; letter-spacing: 1px; }
        .receipt hr { border: 0; border-top: 1px dashed #000; margin: 4px 0; }
        .receipt .row { display: flex; justify-content: space-between; gap: 4px; }
        .receipt .muted { font-size: 0.9em; }
        @media screen { body { background: #e2e8f0; } .receipt { background: #fff; margin: 16px auto; box-shadow: 0 1px 4px rgba(0,0,0,.2); } }
      `}</style>
      <div className="c">
        <div className="big">{s.name}</div>
        {s.address && <div>{s.address}</div>}
        {s.phone && <div>{t('ĐT: {phone}', { phone: s.phone })}</div>}
      </div>
      <hr />
      <div className="c b">{title}</div>
      <div className="c code">{j.code}</div>
      {j.status === 'cancelled' && <div className="c b">{t('ĐÃ HỦY')}</div>}
      <div>{t('Ngày nhận')}: {dt(j.createdAt)}</div>
      <div>
        {t('Khách')}: <b>{j.customerName}</b> {j.customerPhone}
      </div>
      <hr />
      <div>
        {t('Đi')}: <b>{j.address}</b> · {floor(j.fromFloor, j.fromElevator)}
        {j.areaName ? ` (${j.areaName})` : ''}
      </div>
      <div>
        {t('Đến')}: <b>{j.toAddress}</b> · {floor(j.toFloor, j.toElevator)}
      </div>
      {j.distanceKm > 0 && <Line l={t('Quãng đường')} r={t('{n} km', { n: j.distanceKm })} />}
      {j.issue && (
        <div>
          {t('Yêu cầu')}: {j.issue}
        </div>
      )}
      {j.items.length > 0 && kind !== 'quote' && (
        <>
          <hr />
          <div className="b">{t('Danh sách đồ ({n} món, khoảng {m3} m³)', { n: j.items.reduce((a, x) => a + x.qty, 0), m3: toM3(j.volumeL) })}</div>
          {j.items.map((x) => (
            <Line
              key={x.id}
              l={`${x.name}${x.fragile ? ` (${t('dễ vỡ')})` : ''}`}
              r={kind === 'acceptance' ? `${x.delivered}/${x.qty}${x.damaged ? ` · ${t('hỏng {n}', { n: x.damaged })}` : ''}${x.lost ? ` · ${t('mất {n}', { n: x.lost })}` : ''}` : String(x.qty)}
            />
          ))}
        </>
      )}
      {kind === 'receipt' && (
        <>
          <div>
            {t('Mức ưu tiên')}: {t(PRIORITY_LABELS[j.priority])}
          </div>
          {j.accessNote && (
            <div>
              {t('Lối vào, đỗ xe')}: {j.accessNote}
            </div>
          )}
          {j.estimate > 0 && <Line l={t('Dự kiến chi phí')} r={fmtNum(j.estimate)} />}
          {j.nextVisitAt && <Line l={t('Chuyến tới')} r={dt(j.nextVisitAt)} b />}
          {j.techName && <Line l={t('Trưởng đội')} r={j.techName} />}
          {deposit > 0 && <Line l={t('Đã đặt cọc')} r={fmtNum(deposit)} b />}
          {j.paid > 0 && j.paid !== deposit && <Line l={t('Tổng đã trả')} r={fmtNum(j.paid)} b />}
          <hr />
          {s.intakeTerms && <div className="muted">{s.intakeTerms}</div>}
          <div className="row" style={{ marginTop: 18 }}>
            <span className="c" style={{ flex: 1 }}>
              {t('Khách ký')}
            </span>
            <span className="c" style={{ flex: 1 }}>
              {t('Người nhận yêu cầu')}
            </span>
          </div>
          <div style={{ height: 36 }} />
        </>
      )}
      {kind !== 'receipt' && (
        <>
          {j.diagnosis && (
            <div>
              {t('Kết quả khảo sát')}: {j.diagnosis}
            </div>
          )}
          <hr />
          {shown.length === 0 && <Line l={t('Phí khảo sát')} r={fmtNum(j.inspectionFee)} />}
          {shown.map((l) => (
            <div key={l.id}>
              <div className="b">
                {l.name}
                {l.surcharge ? ` (${t('phát sinh')})` : ''}
              </div>
              <Line l={`${l.qty} × ${fmtNum(l.price)}`} r={fmtNum(l.amount)} />
            </div>
          ))}
          <hr />
          {j.discount > 0 && <Line l={t('Giảm giá')} r={`-${fmtNum(j.discount)}`} />}
          {kind === 'acceptance' &&
            j.claims
              .filter((c) => c.state === 'accepted' && c.amount > 0)
              .map((c) => <Line key={c.id} l={`${t('Bồi thường')} ${t(CLAIM_KIND_LABELS[c.kind]).toLowerCase()} ${c.itemName}`} r={`-${fmtNum(c.amount)}`} />)}
          <Line l={kind === 'quote' ? t('Tổng báo giá') : t('Tổng cộng')} r={fmtNum(kind === 'quote' ? Math.max(0, j.approvedAmount + j.pendingAmount - j.discount) : j.due)} b />
          {kind === 'acceptance' && (
            <>
              {j.payments.map((p) => (
                <Line key={p.id} l={`${p.kind === 'refund' ? t('Hoàn lại') : p.kind === 'deposit' ? t('Đặt cọc') : t('Thanh toán')} (${t(PAY_METHOD_LABELS[p.method])})`} r={(p.kind === 'refund' ? '-' : '') + fmtNum(p.amount)} />
              ))}
              {j.doneAt && <div>{t('Bàn giao lúc {at}', { at: dt(j.doneAt) })}</div>}
              <div className="muted">{t('Khách đã kiểm đồ theo danh sách và nhận bàn giao. Hỏng, mất phát hiện sau khi ký cần báo trong vòng 24 giờ, kèm ảnh, để cơ sở xem xét.')}</div>
              <div className="row" style={{ marginTop: 18 }}>
                <span className="c" style={{ flex: 1 }}>
                  {t('Người nhận ký')}
                  <br />
                  {j.signerName}
                </span>
                <span className="c" style={{ flex: 1 }}>
                  {t('Trưởng đội')}
                  <br />
                  {j.techName}
                </span>
              </div>
              <div style={{ height: 36 }} />
            </>
          )}
          {kind === 'quote' && <div className="muted">{t('Báo giá theo khối lượng khảo sát; đồ thêm, chờ đợi, đường xa, tầng đi bộ phát sinh sẽ báo khách trước khi tính.')}</div>}
        </>
      )}
      <hr />
      <div className="c" style={{ marginTop: 4 }}>
        <QrImage text={j.code} size={w === 58 ? 90 : 110} />
      </div>
      {s.receiptFooter && <div className="c">{s.receiptFooter}</div>}
      <div className="c muted">HOLO Moving</div>
    </div>
  );
}
