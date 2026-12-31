import React, { memo, useEffect, useRef, useState } from 'react';
import { formatMoney } from '../api/client';

/**
 * Smooth roll / count-up animation whenever wallet balance loads or updates.
 */
function AnimatedBalance({ value, prefix = '', className = '' }) {
  const target = Number(value) || 0;
  const [display, setDisplay] = useState(target);
  const currentRef = useRef(target);
  const rafRef = useRef(null);

  useEffect(() => {
    const startVal = currentRef.current;
    const endVal = target;
    if (Math.abs(endVal - startVal) < 0.005) {
      setDisplay(endVal);
      currentRef.current = endVal;
      return undefined;
    }

    const duration = 240;
    const startTime = performance.now();

    const tick = (now) => {
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / duration);
      // Cubic ease-out
      const eased = 1 - Math.pow(1 - t, 3);
      const next = startVal + (endVal - startVal) * eased;
      currentRef.current = next;
      setDisplay(next);
      if (t < 1) {
        rafRef.current = requestAnimationFrame(tick);
      } else {
        currentRef.current = endVal;
        setDisplay(endVal);
      }
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [target]);

  return (
    <span className={className}>
      {prefix}
      {formatMoney(display)}
    </span>
  );
}

export default memo(AnimatedBalance);
