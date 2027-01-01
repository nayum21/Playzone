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
      className="safe-bottom fixed inset-x-0 bottom-0 z-40 border-t border-white/[0.07] bg-[#0D1017]/95 px-2 pt-1.5 backdrop-blur-md lg:hidden"
    >
      <div className="mx-auto grid w-full max-w-md grid-cols-4 gap-1 sm:max-w-lg">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onChange(item.id)}
              className={`relative flex min-h-[46px] flex-col items-center justify-center gap-1 rounded-xl py-1.5 text-[11px] font-medium transition-colors duration-150 ease-out active:scale-95 ${
                isActive ? 'text-[#F1F5F9]' : 'text-[#64748B] hover:text-[#94A3B8]'
              }`}
            >
              {isActive && (
                <span className="absolute -top-1.5 h-0.5 w-6 rounded-full bg-[#E11D48]" />
              )}
              <Icon
                className={`h-5 w-5 transition-colors duration-150 ease-out ${
                  isActive ? 'text-[#E11D48]' : ''
                }`}
                strokeWidth={isActive ? 2.2 : 1.8}
              />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}

export default memo(BottomNav);
