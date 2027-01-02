import React, { memo } from 'react';

/**
 * Minimal geometric PlayZone monogram (`PZ` + subtle play cut).
 * Props:
 *  - iconOnly: boolean (renders only the rounded-squircle mark for collapsed sidebar / avatars)
 *  - size: number (icon px size, default 32)
 *  - showSubtitle: boolean (optional tagline under wordmark)
 *  - subtitle: string
 *  - className: string
 */
function PlayZoneLogo({
  iconOnly = false,
  wordmarkClassName = '',
  size = 32,
  showSubtitle = false,
  subtitle = 'Live Arena',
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
          stroke="#1E2636"
          strokeWidth="6"
        />
        <path
          d="M96 144H224C272 144 304 176 304 222C304 268 272 300 224 300H156V368H96V144ZM156 196V248H216C234 248 244 238 244 222C244 206 234 196 216 196H156Z"
          fill="#F8FAFC"
        />
        <polygon points="180,206 222,222 180,238" fill="#10B981" />
        <polygon
          points="274,144 416,144 416,196 312,316 416,316 416,368 228,368 228,316 332,196 250,196"
          fill="#10B981"
          stroke="#0B0E14"
          strokeWidth="16"
          strokeLinejoin="miter"
        />
      </svg>

      {!iconOnly && (
        <span className={`flex flex-col leading-none ${wordmarkClassName}`}>
          <span className="text-[17px] font-extrabold tracking-[-0.03em] text-[#F8FAFC]">
            Play<span className="text-[#10B981]">Zone</span>
          </span>
          {showSubtitle && (
            <span className="mt-1 text-[10px] font-medium text-[#64748B]">{subtitle}</span>
          )}
        </span>
      )}
    </span>
  );
}

export default memo(PlayZoneLogo);
