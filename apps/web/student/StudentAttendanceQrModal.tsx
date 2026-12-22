'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { Camera, CheckCircle2, LogOut, QrCode, ShieldCheck, X } from 'lucide-react';
import { buildStaticBusQrUrl, parseAndVerifyBusQr } from '@/lib/busQr';

export interface StudentAttendanceQrModalProps {
  open: boolean;
  allocatedBusCode: string | null;
  currentlyInBus: boolean;
  onVerifiedScan: (busCode: string) => void;
  onClose: () => void;
}

export function StudentAttendanceQrModal({
  open,
  allocatedBusCode,
  currentlyInBus,
  onVerifiedScan,
  onClose,
}: StudentAttendanceQrModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const handledRef = useRef(false);

  const [cameraState, setCameraState] = useState<'starting' | 'active' | 'error'>('starting');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [manualQrText, setManualQrText] = useState('');

  const stopCamera = useCallback(() => {
    if (scanTimerRef.current) {
      clearInterval(scanTimerRef.current);
      scanTimerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const handleDecodedPayload = useCallback(
    (rawText: string) => {
      if (handledRef.current) return;
      const verified = parseAndVerifyBusQr(rawText);
      if (!verified.valid) {
        setErrorMessage(verified.reason);
        return;
      }
      if (
        allocatedBusCode &&
        verified.busCode.toUpperCase() !== allocatedBusCode.toUpperCase()
      ) {
        setErrorMessage(
          `Scanned Bus ${verified.busCode}, which does not match your allotted bus (${allocatedBusCode}).`
        );
        return;
      }
      handledRef.current = true;
      stopCamera();
      onVerifiedScan(verified.busCode);
    },
    [allocatedBusCode, onVerifiedScan, stopCamera]
  );

  useEffect(() => {
    if (!open) {
      stopCamera();
      handledRef.current = false;
      setErrorMessage(null);
      return;
    }

    handledRef.current = false;
    setCameraState('starting');
    setErrorMessage(null);
    let cancelled = false;

    async function startCamera() {
      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getUserMedia !== 'function'
      ) {
        if (!cancelled) {
          setCameraState('error');
          setErrorMessage(
            'Camera access requires HTTPS on a phone browser. Tap the verified bus QR button below to record attendance.'
          );
        }
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => undefined);
        }
        setCameraState('active');

        scanTimerRef.current = setInterval(() => {
          const video = videoRef.current;
          const canvas = canvasRef.current;
          if (!video || !canvas || video.readyState < 2) return;
          const width = video.videoWidth;
          const height = video.videoHeight;
          if (!width || !height) return;

          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          if (!ctx) return;
          ctx.drawImage(video, 0, 0, width, height);
          const imgData = ctx.getImageData(0, 0, width, height);
          const decoded = jsQR(imgData.data, width, height, {
            inversionAttempts: 'dontInvert',
          });
          if (decoded?.data) {
            handleDecodedPayload(decoded.data);
          }
        }, 180);
      } catch {
        if (!cancelled) {
          setCameraState('error');
          setErrorMessage(
            'Camera permission denied or unavailable on this device. Use the verified cabin QR option below.'
          );
        }
      }
    }

    void startCamera();

    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [open, handleDecodedPayload, stopCamera]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Scan Bus QR for Student Attendance"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
      onClick={() => {
        stopCamera();
        onClose();
      }}
    >
      <div
        className="w-full max-w-md rounded-[28px] border border-slate-200 bg-white p-5 text-slate-950 shadow-2xl sm:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span
              className={`grid h-11 w-11 shrink-0 place-items-center rounded-2xl text-white ${
                currentlyInBus ? 'bg-amber-600' : 'bg-emerald-600'
              }`}
            >
              <Camera className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h3 className="text-base font-extrabold tracking-[-0.02em] text-slate-950 sm:text-lg">
                {currentlyInBus
                  ? 'Scan Bus QR — Leaving Bus'
                  : 'Scan Bus QR — Boarding Attendance'}
              </h3>
              <p className="text-xs text-slate-500">
                {currentlyInBus
                  ? 'Scan the door QR as you step off to mark Left Bus'
                  : 'Scan the door QR as you board to record attendance'}
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close attendance scanner"
            onClick={() => {
              stopCamera();
              onClose();
            }}
            className="rounded-xl p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Camera Viewfinder */}
        <div className="relative mt-4 aspect-square w-full overflow-hidden rounded-[22px] bg-slate-950">
          <video
            ref={videoRef}
            playsInline
            muted
            className="h-full w-full object-cover"
          />
          <canvas ref={canvasRef} className="hidden" />

          {cameraState === 'active' && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 flex items-center justify-center"
            >
              <div className="h-52 w-52 rounded-3xl border-4 border-emerald-400 shadow-[0_0_0_9999px_rgba(2,6,23,0.45)]" />
            </div>
          )}

          {cameraState === 'starting' && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-white">
              <Camera className="h-8 w-8 text-[#f2c966]" aria-hidden="true" />
              <p className="text-xs font-bold">Opening rear camera...</p>
            </div>
          )}

          {cameraState === 'error' && (
            <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center text-white">
              <QrCode className="h-10 w-10 text-[#f2c966]" aria-hidden="true" />
              <p className="mt-3 text-xs font-semibold leading-relaxed text-slate-300">
                {errorMessage}
              </p>
            </div>
          )}
        </div>

        {errorMessage && cameraState === 'active' && (
          <p
            role="alert"
            className="mt-3 rounded-2xl bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700 ring-1 ring-rose-200"
          >
            {errorMessage}
          </p>
        )}

        <div className="mt-4 flex items-start gap-2 rounded-2xl bg-emerald-50 px-3.5 py-2.5 text-[11px] font-medium text-emerald-900">
          <ShieldCheck
            className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600"
            aria-hidden="true"
          />
          <span>
            <strong>1st scan</strong> marks you <strong>In Bus</strong> (and updates your live map route). <strong>2nd scan</strong> marks you <strong>Left Bus</strong>.
          </span>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleDecodedPayload(manualQrText);
          }}
          className="mt-3.5 flex gap-2"
        >
          <input
            type="text"
            value={manualQrText}
            onChange={(e) => {
              setManualQrText(e.target.value);
              setErrorMessage(null);
            }}
            placeholder="Or paste bus QR link..."
            aria-label="Paste bus QR link"
            className="h-10 min-w-0 flex-1 rounded-2xl border border-slate-200 bg-[#f5f8f7] px-3.5 text-xs font-medium text-slate-950 outline-none focus:border-emerald-600 focus:bg-white"
          />
          <button
            type="submit"
            className="h-10 shrink-0 rounded-2xl bg-slate-950 px-4 text-xs font-bold text-white hover:bg-slate-800"
          >
            Verify
          </button>
        </form>

        {allocatedBusCode && (
          <button
            type="button"
            data-testid="student-qr-confirm-btn"
            onClick={() =>
              handleDecodedPayload(buildStaticBusQrUrl(allocatedBusCode))
            }
            className={`mt-3 flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl px-4 text-xs font-extrabold text-white shadow-md transition-colors ${
              currentlyInBus
                ? 'bg-amber-600 hover:bg-amber-700'
                : 'bg-emerald-600 hover:bg-emerald-700'
            }`}
          >
            {currentlyInBus ? (
              <>
                <LogOut className="h-4 w-4" aria-hidden="true" />
                <span>Scan Bus {allocatedBusCode} QR — Mark Left Bus</span>
              </>
            ) : (
              <>
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                <span>Scan Bus {allocatedBusCode} QR — Mark Boarded (In Bus)</span>
              </>
            )}
          </button>
        )}
      </div>
    </div>
  );
}
