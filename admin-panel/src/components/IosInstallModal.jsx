import React from 'react';
import { createPortal } from 'react-dom';
import { MoreVertical, PlusSquare, Share, Smartphone, X } from 'lucide-react';

export default function IosInstallModal({ open, isIos, onClose }) {
  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[110] flex items-end justify-center bg-black/75 p-4 backdrop-blur-sm sm:items-center"
      onClick={onClose}
    >
      <div
        className="modal-bounce-in w-full max-w-sm rounded-2xl border border-white/10 bg-[#121721] p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#E11D48]/30 bg-[#E11D48]/15 text-[#FB7185]">
              <Smartphone className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">Install PZ Admin App</h3>
              <p className="text-[11px] text-slate-400">
                {isIos ? 'iOS Safari — 2 quick steps' : 'Add to Home Screen / Desktop'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-white/[0.06] hover:text-white"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 space-y-2.5">
          <div className="flex items-start gap-3 rounded-xl border border-white/[0.06] bg-[#0B0E14] p-3">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-[#E11D48]/20 font-mono text-xs font-bold text-[#FB7185]">
              1
            </span>
            <div className="text-xs text-slate-300">
              {isIos ? (
                <>
                  Tap the <Share className="mx-0.5 inline h-3.5 w-3.5 text-sky-400" />{' '}
                  <strong className="text-white">Share</strong> button in Safari&apos;s toolbar.
                </>
              ) : (
                <>
                  Tap your browser&apos;s{' '}
                  <MoreVertical className="mx-0.5 inline h-3.5 w-3.5 text-sky-400" />{' '}
                  <strong className="text-white">Menu</strong> (or address bar install icon).
                </>
              )}
            </div>
          </div>

          <div className="flex items-start gap-3 rounded-xl border border-white/[0.06] bg-[#0B0E14] p-3">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-emerald-500/20 font-mono text-xs font-bold text-emerald-400">
              2
            </span>
            <div className="text-xs text-slate-300">
              Choose{' '}
              <PlusSquare className="mx-0.5 inline h-3.5 w-3.5 text-emerald-400" />{' '}
              <strong className="text-white">Add to Home Screen</strong> /{' '}
              <strong className="text-white">Install App</strong>, then confirm.
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="btn-crimson mt-4 w-full rounded-xl py-2.5 text-xs font-bold"
        >
          Got it
        </button>
      </div>
    </div>,
    document.body
  );
}
