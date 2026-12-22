'use client';

import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Download, Printer, QrCode, ShieldCheck, X } from 'lucide-react';
import { buildStaticBusQrUrl } from '@/lib/busQr';

export interface BusQrModalProps {
  open: boolean;
  busCode: string;
  registrationNumber?: string;
  routeLabel?: string;
  onClose: () => void;
}

export function BusQrModal({
  open,
  busCode,
  registrationNumber,
  routeLabel,
  onClose,
}: BusQrModalProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !busCode) return;
    let cancelled = false;
    const payload = buildStaticBusQrUrl(busCode);
    void QRCode.toDataURL(payload, {
      width: 320,
      margin: 2,
      color: {
        dark: '#0f172a',
        light: '#ffffff',
      },
      errorCorrectionLevel: 'H',
    }).then((url) => {
      if (!cancelled) setQrDataUrl(url);
    });
    return () => {
      cancelled = true;
    };
  }, [open, busCode]);

  if (!open) return null;

  const handleDownload = () => {
    if (!qrDataUrl) return;
    const a = document.createElement('a');
    a.href = qrDataUrl;
    a.download = `PSGiTech-Bus-${busCode.toUpperCase()}-Static-QR.png`;
    a.click();
  };

  const handlePrint = () => {
    if (!qrDataUrl) return;
    const win = window.open('', '_blank', 'width=480,height=640');
    if (!win) return;
    win.document.write(`
      <!doctype html>
      <html>
        <head>
          <title>PSGiTech Bus ${busCode} Static Cabin QR</title>
          <style>
            body { font-family: system-ui, -apple-system, sans-serif; text-align: center; padding: 32px; color: #0f172a; }
            .card { border: 3px solid #6c1d45; border-radius: 24px; padding: 28px; max-width: 360px; margin: 0 auto; }
            .badge { display: inline-block; background: #6c1d45; color: #f2c966; font-weight: 800; font-size: 12px; letter-spacing: 0.14em; padding: 6px 14px; border-radius: 999px; text-transform: uppercase; }
            h1 { margin: 14px 0 4px; font-size: 28px; }
            p { margin: 4px 0; font-size: 13px; color: #475569; }
            img { width: 260px; height: 260px; margin: 18px auto; display: block; }
            .rule { font-size: 12px; background: #f5f8f7; border-radius: 12px; padding: 12px; margin-top: 12px; color: #0f172a; font-weight: 600; }
          </style>
        </head>
        <body>
          <div class="card">
            <div class="badge">PSGiTech In-Bus GPS Sticker</div>
            <h1>Bus ${busCode}</h1>
            <p>${registrationNumber ?? ''}${routeLabel ? ` · ${routeLabel}` : ''}</p>
            <img src="${qrDataUrl}" alt="Bus ${busCode} Static QR" />
            <div class="rule">
              Scan ONCE inside bus to START secure GPS sharing.<br/>
              Scan AGAIN to STOP immediately.<br/>
              Auto-disables at final stop.
            </div>
          </div>
          <script>window.onload = function(){ window.print(); };</script>
        </body>
      </html>
    `);
    win.document.close();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Static In-Bus QR Code for Bus ${busCode}`}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-[28px] border border-slate-200 bg-white p-6 text-slate-950 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-[#6c1d45] text-[#f2c966]">
              <QrCode className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h3 className="text-lg font-extrabold tracking-[-0.02em] text-slate-950">
                Bus {busCode} — Static Cabin QR
              </h3>
              <p className="text-xs text-slate-500">
                {registrationNumber ? `${registrationNumber}` : 'Fixed cabin sticker'}
                {routeLabel ? ` · ${routeLabel}` : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close QR modal"
            onClick={onClose}
            className="rounded-xl p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-5 flex flex-col items-center rounded-[24px] border border-slate-200 bg-[#f5f8f7] p-5">
          {qrDataUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={qrDataUrl}
              alt={`Static cabin QR code for Bus ${busCode}`}
              className="h-56 w-56 rounded-2xl bg-white p-3 shadow-sm"
            />
          ) : (
            <div className="grid h-56 w-56 place-items-center rounded-2xl bg-white text-xs font-bold text-slate-400">
              Generating QR...
            </div>
          )}
          <p className="mt-3 text-center text-xs font-bold text-slate-800">
            Print &amp; stick inside Bus {busCode} dashboard
          </p>
        </div>

        <div className="mt-4 flex items-start gap-2.5 rounded-2xl bg-emerald-50 px-3.5 py-3 text-xs text-emerald-900">
          <ShieldCheck
            className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600"
            aria-hidden="true"
          />
          <p className="leading-relaxed">
            <strong>Strict Privacy Rule:</strong> Scan once inside the bus to share live GPS securely to this website only. Scan again to turn OFF immediately. GPS auto-stops at the final stop and never runs before trip start.
          </p>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={handleDownload}
            className="flex min-h-[44px] items-center justify-center gap-2 rounded-2xl bg-slate-950 px-4 text-xs font-bold text-white hover:bg-slate-800"
          >
            <Download className="h-4 w-4 text-[#f2c966]" aria-hidden="true" />
            Download PNG
          </button>
          <button
            type="button"
            onClick={handlePrint}
            className="flex min-h-[44px] items-center justify-center gap-2 rounded-2xl bg-[#6c1d45] px-4 text-xs font-bold text-white hover:bg-[#581637]"
          >
            <Printer className="h-4 w-4 text-[#f2c966]" aria-hidden="true" />
            Print Sticker
          </button>
        </div>
      </div>
    </div>
  );
}
