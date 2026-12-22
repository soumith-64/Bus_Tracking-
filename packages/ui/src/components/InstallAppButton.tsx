'use client';

import React, { useEffect, useState } from 'react';
import { Download, Share, Smartphone, X } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export interface InstallAppButtonProps {
  compact?: boolean;
  className?: string;
}

export function InstallAppButton({
  compact = false,
  className = '',
}: InstallAppButtonProps) {
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIos, setIsIos] = useState(false);
  const [showHelpModal, setShowHelpModal] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone ===
        true;
    setIsInstalled(standalone);

    const ua = window.navigator.userAgent || '';
    setIsIos(/iPad|iPhone|iPod/.test(ua));

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
      setShowHelpModal(false);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleInstalled);
    };
  }, []);

  if (isInstalled) return null;

  const handleClick = async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        setIsInstalled(true);
      }
      setDeferredPrompt(null);
      return;
    }
    setShowHelpModal(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        aria-label="Install PSGiTech Bus App"
        title="Download / Install App"
        className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[#6c1d45] px-3 py-2 text-xs font-bold text-white shadow-sm transition-colors hover:bg-[#581637] ${className}`}
      >
        <Download className="h-3.5 w-3.5 text-[#f2c966]" aria-hidden="true" />
        <span className={compact ? 'hidden sm:inline' : ''}>Install App</span>
      </button>

      {showHelpModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Install PSGiTech Bus App"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
          onClick={() => setShowHelpModal(false)}
        >
          <div
            className="w-full max-w-sm rounded-[28px] border border-slate-200 bg-white p-6 text-slate-950 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-[#6c1d45] text-[#f2c966]">
                  <Smartphone className="h-5 w-5" aria-hidden="true" />
                </span>
                <div>
                  <h3 className="text-base font-extrabold tracking-[-0.02em]">
                    Install PSGiTech Bus App
                  </h3>
                  <p className="text-xs text-slate-500">
                    One-tap home screen access &amp; live alerts
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setShowHelpModal(false)}
                className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-900"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {isIos ? (
              <ol className="mt-5 space-y-3 text-xs leading-5 text-slate-700">
                <li className="flex items-start gap-2.5 rounded-2xl bg-[#f5f8f7] p-3">
                  <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-slate-950 text-[11px] font-extrabold text-[#f2c966]">
                    1
                  </span>
                  <span>
                    Tap the <strong>Share</strong> button{' '}
                    <Share className="inline h-3.5 w-3.5 text-[#6c1d45]" aria-hidden="true" />{' '}
                    at the bottom of Safari.
                  </span>
                </li>
                <li className="flex items-start gap-2.5 rounded-2xl bg-[#f5f8f7] p-3">
                  <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-slate-950 text-[11px] font-extrabold text-[#f2c966]">
                    2
                  </span>
                  <span>
                    Scroll down and tap <strong>Add to Home Screen</strong>, then tap{' '}
                    <strong>Add</strong>.
                  </span>
                </li>
              </ol>
            ) : (
              <ol className="mt-5 space-y-3 text-xs leading-5 text-slate-700">
                <li className="flex items-start gap-2.5 rounded-2xl bg-[#f5f8f7] p-3">
                  <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-slate-950 text-[11px] font-extrabold text-[#f2c966]">
                    1
                  </span>
                  <span>
                    Open the browser menu (<strong>⋮</strong> in Chrome/Android or{' '}
                    <strong>Share → Add to Dock</strong> in Safari).
                  </span>
                </li>
                <li className="flex items-start gap-2.5 rounded-2xl bg-[#f5f8f7] p-3">
                  <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-slate-950 text-[11px] font-extrabold text-[#f2c966]">
                    2
                  </span>
                  <span>
                    Choose <strong>Install App</strong> or{' '}
                    <strong>Add to Home Screen</strong>.
                  </span>
                </li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setShowHelpModal(false)}
              className="mt-5 flex h-11 w-full items-center justify-center rounded-2xl bg-slate-950 text-xs font-bold text-white hover:bg-slate-800"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
}
