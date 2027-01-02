import React, { useRef, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';

export default function OtpInput({
  value = '',
  onChange,
  disabled = false,
  hasError = false,
}) {
  const refs = useRef([]);
  const [focusedIndex, setFocusedIndex] = useState(-1);
  const digits = Array.from({ length: 6 }, (_, i) => value[i] || '');
  const filledCount = digits.filter(Boolean).length;
  const isComplete = filledCount === 6 && !hasError;

  function updateAt(index, nextDigit) {
    const chars = digits.slice();
    chars[index] = nextDigit;
    onChange(chars.join(''));
  }

  function handleChange(index, e) {
    const raw = e.target.value.replace(/\D/g, '');
    if (!raw) {
      updateAt(index, '');
      return;
    }
    if (raw.length > 1) {
      const merged = raw.slice(0, 6);
      onChange(merged);
      const focusIdx = Math.min(5, merged.length - 1);
      refs.current[focusIdx]?.focus();
      return;
    }
    updateAt(index, raw);
    if (index < 5) {
      refs.current[index + 1]?.focus();
    }
  }

  function handleKeyDown(index, e) {
    if (e.key === 'Backspace' && !digits[index] && index > 0) {
      refs.current[index - 1]?.focus();
    } else if (e.key === 'ArrowLeft' && index > 0) {
      refs.current[index - 1]?.focus();
    } else if (e.key === 'ArrowRight' && index < 5) {
      refs.current[index + 1]?.focus();
    }
  }

  function handlePaste(e) {
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (pasted) {
      e.preventDefault();
      onChange(pasted);
      const focusIdx = Math.min(5, pasted.length - 1);
      refs.current[focusIdx]?.focus();
    }
  }

  return (
    <div className="space-y-2.5">
      <div
        className={`grid grid-cols-6 gap-2 ${hasError ? 'pz-otp-shake' : ''}`}
        onPaste={handlePaste}
      >
        {digits.map((digit, index) => {
          const isFocused = focusedIndex === index;
          return (
            <div key={index} className="relative">
              <input
                ref={(el) => {
                  refs.current[index] = el;
                }}
                type="text"
                inputMode="numeric"
                autoComplete={index === 0 ? 'one-time-code' : 'off'}
                maxLength={6}
                disabled={disabled}
                value={digit}
                onFocus={() => setFocusedIndex(index)}
                onBlur={() => setFocusedIndex(-1)}
                onChange={(e) => handleChange(index, e)}
                onKeyDown={(e) => handleKeyDown(index, e)}
                aria-label={`OTP digit ${index + 1}`}
                className={`h-12 w-full rounded-xl border bg-[#0B0E14] text-center font-mono text-lg font-extrabold tabular-nums text-[#F8FAFC] outline-none transition-[border-color,transform,background-color] duration-150 disabled:opacity-50 sm:h-14 ${
                  hasError
                    ? 'border-[#F43F5E]/70 bg-[#F43F5E]/[0.06] text-rose-100'
                    : isComplete
                      ? 'border-[#10B981]/65 bg-[#10B981]/[0.08] text-emerald-100'
                      : isFocused
                        ? '-translate-y-0.5 border-[#10B981] bg-[#0F161D]'
                        : digit
                          ? 'border-[#10B981]/45 bg-[#0E151B]'
                          : 'border-white/[0.12] hover:border-white/[0.22]'
                } ${digit ? 'pz-otp-pop' : ''}`}
              />
              {/* Bottom active indicator bar */}
              <span
                aria-hidden="true"
                className={`pointer-events-none absolute inset-x-2.5 bottom-1.5 h-[2px] rounded-full transition-all duration-150 ${
                  hasError
                    ? 'scale-x-100 bg-[#F43F5E]'
                    : digit
                      ? 'scale-x-100 bg-[#10B981]'
                      : isFocused
                        ? 'scale-x-75 bg-[#10B981]/70'
                        : 'scale-x-0 bg-white/20'
                }`}
              />
            </div>
          );
        })}
      </div>

      {/* Crisp animated digit status bar */}
      <div className="flex items-center justify-between px-0.5 text-[11px]">
        <div className="flex items-center gap-1">
          {digits.map((digit, i) => (
            <span
              key={i}
              className={`h-1 rounded-full transition-all duration-150 ${
                hasError
                  ? 'w-3 bg-[#F43F5E]/70'
                  : digit
                    ? 'w-4 bg-[#10B981]'
                    : 'w-2 bg-white/[0.12]'
              }`}
            />
          ))}
        </div>

        {isComplete ? (
          <span className="pz-check-pop inline-flex items-center gap-1 font-semibold text-[#34D399]">
            <CheckCircle2 className="h-3.5 w-3.5" />
            Ready to verify
          </span>
        ) : (
          <span className="tabular-nums font-mono text-[10px] font-medium text-[#64748B]">
            {filledCount}/6 digits
          </span>
        )}
      </div>
    </div>
  );
}
