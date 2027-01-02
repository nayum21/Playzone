import React, { memo } from 'react';

/**
 * Minimal geometric PZ Admin monogram (`PZ` inside crimson shield crest).
 * Instantly distinguishable from Player App (emerald) on home screens & headers.
 */
function PlayZoneLogo({
  iconOnly = false,
  size = 32,
  showSubtitle = false,
  subtitle = 'Command Center',
  className = '',
}) {
  return (
    <span className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      <svg
        width={size}
        height={size}
        viewBox="0 0 512 512"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="shrink-0"
        aria-hidden="true"
      >
        <rect width="512" height="512" rx="112" fill="#0B0E14" />
        <rect
          x="6"
          y="6"
          width="500"
          height="500"
          rx="106"
          stroke="#3B1522"
          strokeWidth="6"
        />
        <path
          d="M256 68L406 120V248C406 344 342 414 256 446C170 414 106 344 106 248V120L256 68Z"
          fill="#121721"
          stroke="#E11D48"
          strokeWidth="14"
          strokeLinejoin="round"
        />
        <path d="M214 148L226 122L256 138L286 122L298 148H214Z" fill="#E11D48" />
        <path
          d="M144 184H234C268 184 292 208 292 242C292 276 268 300 234 300H188V346H144V184ZM188 222V260H228C241 260 248 252 248 242C248 230 241 222 228 222H188Z"
          fill="#F8FAFC"
        />
        <polygon points="204,229 233,241 204,253" fill="#E11D48" />
        <polygon
          points="274,184 374,184 374,222 300,308 374,308 374,346 240,346 240,308 314,222 256,222"
          fill="#E11D48"
          stroke="#121721"
          strokeWidth="12"
          strokeLinejoin="miter"
        />
      </svg>

      {!iconOnly && (
        <span className="flex flex-col leading-none">
          <span className="text-[16px] font-extrabold tracking-[-0.03em] text-[#F8FAFC]">
            PZ <span className="text-[#E11D48]">Admin</span>
          </span>
          {showSubtitle && (
            <span className="mt-1 text-[10px] font-medium text-slate-500">{subtitle}</span>
          )}
        </span>
      )}
    </span>
  );
}

export default memo(PlayZoneLogo);
