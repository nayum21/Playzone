import React from 'react';
import { Home, Gamepad2, Wallet, User } from 'lucide-react';

const NAV_ITEMS = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'games', label: 'Games', icon: Gamepad2 },
  { id: 'wallet', label: 'Wallet', icon: Wallet },
  { id: 'profile', label: 'Profile', icon: User },
];

export default function BottomNav({ activeTab, onChange }) {
  return (
    <nav
      aria-label="Primary navigation"
      className="safe-bottom fixed inset-x-0 bottom-0 z-40 border-t border-white/[0.08] bg-[#0B0E14]/88 px-3 pt-2 backdrop-blur-2xl"
    >
      <div className="mx-auto grid w-full max-w-md grid-cols-4 gap-1 rounded-2xl bg-white/[0.03] p-1 sm:max-w-lg">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onChange(item.id)}
              className={`relative flex flex-col items-center justify-center gap-1 rounded-xl py-2 text-[11px] font-semibold transition-all active:scale-95 ${
                isActive
                  ? 'bg-emerald-500/15 text-emerald-300 shadow-[inset_0_0_0_1px_rgba(16,185,129,0.28)]'
                  : 'text-slate-400 hover:bg-white/[0.04] hover:text-slate-200'
              }`}
            >
              <Icon
                className={`h-5 w-5 transition-transform ${
                  isActive ? 'scale-105 text-emerald-400' : ''
                }`}
                strokeWidth={isActive ? 2.4 : 1.9}
              />
              <span>{item.label}</span>
              {isActive && (
                <span className="absolute -top-0.5 h-0.5 w-6 rounded-full bg-emerald-400 shadow-[0_0_8px_#34D399]" />
              )}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
