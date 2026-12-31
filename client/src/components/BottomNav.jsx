import React, { memo } from 'react';
import { Home, Gamepad2, Wallet, User } from 'lucide-react';

const NAV_ITEMS = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'games', label: 'Games', icon: Gamepad2 },
  { id: 'wallet', label: 'Wallet', icon: Wallet },
  { id: 'profile', label: 'Profile', icon: User },
];

function BottomNav({ activeTab, onChange }) {
  return (
    <nav
      aria-label="Primary navigation"
      className="safe-bottom fixed inset-x-0 bottom-0 z-40 border-t border-[#2A161A] bg-[#0A0708]/97 px-3 pt-2"
    >
      <div className="mx-auto grid w-full max-w-md grid-cols-4 gap-1 rounded-2xl border border-[#2A161A]/80 bg-[#150F11]/90 p-1 sm:max-w-lg">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onChange(item.id)}
              className={`relative flex flex-col items-center justify-center gap-1 rounded-xl py-2 text-[11px] font-semibold transition-all duration-200 active:scale-95 ${
                isActive
                  ? 'bg-gradient-to-b from-[#FF2E4D]/25 to-[#F97316]/10 text-[#F8FAFC] shadow-[inset_0_0_0_1px_rgba(255,46,77,0.4)]'
                  : 'text-[#94A3B8] hover:bg-white/[0.04] hover:text-[#F8FAFC]'
              }`}
            >
              <Icon
                className={`h-5 w-5 transition-transform duration-200 ${
                  isActive ? 'scale-110 text-[#FF2E4D] drop-shadow-[0_0_8px_rgba(255,46,77,0.75)]' : ''
                }`}
                strokeWidth={isActive ? 2.4 : 1.9}
              />
              <span>{item.label}</span>
              {isActive && (
                <span className="absolute -top-0.5 h-0.5 w-7 rounded-full bg-gradient-to-r from-[#FF2E4D] to-[#F97316] shadow-[0_0_10px_#FF2E4D]" />
              )}
            </button>
          );
        })}
      </div>
    </nav>
  );
}

export default memo(BottomNav);
