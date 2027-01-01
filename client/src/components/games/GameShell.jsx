import React, { memo } from 'react';
import { ArrowLeft, Coins, History, Volume2, VolumeX, Wallet } from 'lucide-react';
import { formatMoney } from '../../api/client';
import { getVolume, isSoundEnabled, setVolume, subscribeSound, subscribeVolume, toggleSound } from '../../utils/soundManager';

export const STAKE_PRESETS = [10, 50, 100, 500];

export const StakeControl = memo(function StakeControl({ value, onChange, balance, disabled = false }) {
  const numeric = Number(value) || 0;
  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between text-xs">
        <span className="font-bold uppercase tracking-wider text-slate-400">Stake Amount</span>
        <span className="font-mono text-[11px] text-slate-400">
          Bal: <span className="font-bold text-emerald-300">{formatMoney(balance)}</span>
        </span>
      </div>
      <div className="flex items-center gap-2 rounded-2xl border border-white/10 bg-[#0B0E14]/90 px-3 py-2.5 focus-within:border-emerald-400/55">
        <Coins className="h-4 w-4 shrink-0 text-emerald-400" />
        <input
          type="number"
          min="1"
          step="any"
          disabled={disabled}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="w-full bg-transparent font-mono text-sm font-bold text-white outline-none placeholder:text-slate-600 disabled:opacity-50"
          placeholder="Enter stake"
        />
        <button
          type="button"
          disabled={disabled}
          onClick={() => onChange(String(balance))}
          className="rounded-lg bg-white/[0.08] px-2.5 py-1 text-[10px] font-bold uppercase text-emerald-300 transition hover:bg-emerald-500/20 disabled:opacity-50"
        >
          Max
        </button>
      </div>
      <div className="grid grid-cols-4 gap-2">
        {STAKE_PRESETS.map((amt) => (
          <button
            key={amt}
            type="button"
            disabled={disabled}
            onClick={() => onChange(String(amt))}
            className={`rounded-xl py-1.5 font-mono text-xs font-bold transition disabled:opacity-50 ${
              numeric === amt
                ? 'border border-emerald-400/60 bg-emerald-500/20 text-emerald-300'
                : 'border border-white/10 bg-white/[0.04] text-slate-300 hover:bg-white/[0.08]'
            }`}
          >
            {amt}
          </button>
        ))}
      </div>
    </div>
  );
});

export default function GameShell({
  title,
  subtitle,
  badge = 'Live',
  balance,
  onBack,
  children,
  history = [],
  renderHistoryRow,
}) {
  const [soundOn, setSoundOn] = React.useState(() => isSoundEnabled());
  const [volume, setVolumeState] = React.useState(() => getVolume());

  React.useEffect(() => subscribeSound(setSoundOn), []);
  React.useEffect(() => subscribeVolume(setVolumeState), []);

  return (
    <div
      data-pz-arena="true"
      className="pz-pb-safe animate-fade-in-up space-y-4"
    >
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2 text-xs font-semibold text-slate-200 transition hover:border-emerald-400/35 hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          Lobby
        </button>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-2 py-1">
            <button
              type="button"
              onClick={() => toggleSound()}
              title={soundOn ? 'Mute game sounds' : 'Unmute game sounds'}
              aria-label={soundOn ? 'Mute sound' : 'Unmute sound'}
              className={`inline-flex h-6 w-6 items-center justify-center rounded-full transition active:scale-95 ${
                soundOn ? 'text-[#FF2E4D] hover:bg-[#FF2E4D]/20' : 'text-slate-400 hover:text-white'
              }`}
            >
              {soundOn ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
            </button>
            <input
              type="range"
              min="0"
              max="1"
              step="0.05"
              value={soundOn ? volume : 0}
              onChange={(e) => {
                const v = Number(e.target.value);
                setVolume(v);
                if (v > 0 && !soundOn) toggleSound();
              }}
              aria-label="Master sound volume"
              className="hidden h-1 w-14 cursor-pointer appearance-none rounded-lg bg-white/15 accent-[#FF2E4D] sm:block"
            />
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/35 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-bold text-emerald-300">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
            {badge}
          </span>
          <span className="tabular-nums inline-flex items-center gap-1.5 rounded-full border border-white/[0.07] bg-[#161B24] px-3 py-1 font-mono text-[11px] font-semibold text-[#F1F5F9]">
            <Wallet className="h-3.5 w-3.5 text-[#10B981]" />
            {formatMoney(balance)}
          </span>
        </div>
      </div>

      {/* Title Card */}
      <div>
        <h2 className="fluid-h2 font-extrabold tracking-tight text-white">{title}</h2>
        {subtitle && <p className="mt-0.5 text-xs text-slate-400 sm:text-sm">{subtitle}</p>}
      </div>

      {/* Main Game Area */}
      {children}

      {/* Shared Per-User History */}
      {renderHistoryRow && (
        <section className="glass-card rounded-3xl p-4 sm:p-5">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-300">
              <History className="h-3.5 w-3.5 text-emerald-400" />
              Your Recent Rounds
            </div>
            <span className="font-mono text-[11px] text-slate-500">{history.length} shown</span>
          </div>

          {history.length === 0 ? (
            <p className="py-4 text-center text-xs text-slate-500">
              No rounds played yet. Place a bet to build your history.
            </p>
          ) : (
            <div className="space-y-2">{history.map((item) => renderHistoryRow(item))}</div>
          )}
        </section>
      )}
    </div>
  );
}
