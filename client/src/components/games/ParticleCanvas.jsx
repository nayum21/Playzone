import React, { useEffect, useRef } from 'react';

const CONFETTI_COLORS = ['#10B981', '#FBBF24', '#F43F5E', '#38BDF8', '#A855F7', '#F97316'];

/**
 * Single global 60fps 2D <canvas> particle overlay.
 * Idle cost = 0% CPU (rAF stops automatically when all particles finish).
 */
export default function ParticleCanvas() {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return undefined;

    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    const particles = [];
    const rings = [];
    let rafId = null;

    const getWalletTarget = () => ({ x: Math.min(width - 96, width * 0.72), y: 28 });

    const spawn = ({ type, x, y, count, color }) => {
      if (type === 'shockwave') {
        rings.push({ x, y, r: 10, maxR: 135, alpha: 0.9, color: color || '#FB7185' });
        const n = count || 18;
        for (let i = 0; i < n; i += 1) {
          const ang = (Math.PI * 2 * i) / n + (Math.random() - 0.5) * 0.35;
          const spd = 2.4 + Math.random() * 5.2;
          particles.push({
            kind: 'ember',
            x,
            y,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd - 0.6,
            size: 2.5 + Math.random() * 3.5,
            life: 0,
            maxLife: 34 + Math.random() * 20,
            gravity: 0.12,
            color: i % 2 === 0 ? '#F97316' : '#F43F5E',
          });
        }
      } else if (type === 'coins') {
        const wallet = getWalletTarget();
        const n = count || 22;
        for (let i = 0; i < n; i += 1) {
          const ang = -Math.PI / 2 + (Math.random() - 0.5) * 1.9;
          const spd = 3.2 + Math.random() * 4.8;
          particles.push({
            kind: 'coin',
            x: x + (Math.random() - 0.5) * 28,
            y: y + (Math.random() - 0.5) * 16,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd - 1.5,
            tx: wallet.x,
            ty: wallet.y,
            spin: Math.random() * Math.PI,
            spinSpd: 0.18 + Math.random() * 0.16,
            size: 6 + Math.random() * 3,
            life: 0,
            maxLife: 48 + Math.random() * 18,
            gravity: 0.18,
            color: '#FBBF24',
          });
        }
      } else if (type === 'gems') {
        const n = count || 18;
        for (let i = 0; i < n; i += 1) {
          const ang = Math.random() * Math.PI * 2;
          const spd = 1.6 + Math.random() * 4.2;
          particles.push({
            kind: 'gem',
            x,
            y,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd - 1,
            size: 3 + Math.random() * 4,
            rot: Math.random() * Math.PI,
            rotSpd: (Math.random() - 0.5) * 0.2,
            life: 0,
            maxLife: 30 + Math.random() * 18,
            gravity: 0.06,
            color: i % 2 === 0 ? '#34D399' : '#67E8F9',
          });
        }
      } else if (type === 'embers') {
        const n = count || 28;
        for (let i = 0; i < n; i += 1) {
          const ang = Math.random() * Math.PI * 2;
          const spd = 1.8 + Math.random() * 5.8;
          particles.push({
            kind: 'ember',
            x,
            y,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd - 1.2,
            size: 2 + Math.random() * 3.5,
            life: 0,
            maxLife: 28 + Math.random() * 20,
            gravity: 0.08,
            color: i % 3 === 0 ? '#FDE047' : i % 2 === 0 ? '#F97316' : '#F43F5E',
          });
        }
      } else if (type === 'confetti') {
        const n = count || 40;
        for (let i = 0; i < n; i += 1) {
          const ang = -Math.PI / 2 + (Math.random() - 0.5) * 1.8;
          const spd = 3.5 + Math.random() * 6.5;
          particles.push({
            kind: 'confetti',
            x,
            y,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd - 1.5,
            size: 4 + Math.random() * 5,
            rot: Math.random() * Math.PI,
            rotSpd: (Math.random() - 0.5) * 0.3,
            life: 0,
            maxLife: 58 + Math.random() * 26,
            gravity: 0.16,
            color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
          });
        }
      } else {
        const n = count || 14;
        for (let i = 0; i < n; i += 1) {
          const ang = Math.random() * Math.PI * 2;
          const spd = 2 + Math.random() * 4.5;
          particles.push({
            kind: 'ember',
            x,
            y,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd,
            size: 1.8 + Math.random() * 2.2,
            life: 0,
            maxLife: 20 + Math.random() * 14,
            gravity: 0.05,
            color: color || '#FEF08A',
          });
        }
      }

      if (!rafId) rafId = requestAnimationFrame(tick);
    };

    const tick = () => {
      ctx.clearRect(0, 0, width, height);

      for (let i = rings.length - 1; i >= 0; i -= 1) {
        const ring = rings[i];
        ring.r += (ring.maxR - ring.r) * 0.18 + 3;
        ring.alpha -= 0.045;
        if (ring.alpha <= 0) {
          rings.splice(i, 1);
          continue;
        }
        ctx.save();
        ctx.globalAlpha = Math.max(0, ring.alpha);
        ctx.strokeStyle = ring.color;
        ctx.lineWidth = 4 * ring.alpha;
        ctx.beginPath();
        ctx.arc(ring.x, ring.y, ring.r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      for (let i = particles.length - 1; i >= 0; i -= 1) {
        const p = particles[i];
        p.life += 1;
        if (p.life >= p.maxLife) {
          particles.splice(i, 1);
          continue;
        }
        const progress = p.life / p.maxLife;
        const alpha = progress < 0.7 ? 1 : Math.max(0, (1 - progress) / 0.3);

        if (p.kind === 'coin' && progress > 0.38) {
          // Gently pull winning coins toward top-right wallet pill
          p.vx += (p.tx - p.x) * 0.015;
          p.vy += (p.ty - p.y) * 0.015;
          p.vx *= 0.89;
          p.vy *= 0.89;
        } else {
          p.vy += p.gravity;
        }

        p.x += p.vx;
        p.y += p.vy;

        ctx.save();
        ctx.globalAlpha = alpha;
        if (p.kind === 'coin') {
          p.spin += p.spinSpd;
          const rx = Math.max(1.8, Math.abs(Math.cos(p.spin)) * p.size);
          ctx.fillStyle = '#F59E0B';
          ctx.beginPath();
          ctx.ellipse(p.x, p.y, rx, p.size, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#FEF08A';
          ctx.lineWidth = 1.2;
          ctx.stroke();
        } else if (p.kind === 'gem') {
          p.rot += p.rotSpd;
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.moveTo(0, -p.size);
          ctx.lineTo(p.size * 0.75, 0);
          ctx.lineTo(0, p.size);
          ctx.lineTo(-p.size * 0.75, 0);
          ctx.closePath();
          ctx.fill();
        } else if (p.kind === 'confetti') {
          p.rot += p.rotSpd;
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.fillStyle = p.color;
          ctx.fillRect(-p.size / 2, -p.size * 0.3, p.size, p.size * 0.55);
        } else {
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * (1 - progress * 0.45), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      if (particles.length > 0 || rings.length > 0) {
        rafId = requestAnimationFrame(tick);
      } else {
        rafId = null;
        ctx.clearRect(0, 0, width, height);
      }
    };

    const onBurst = (e) => {
      if (e?.detail) spawn(e.detail);
    };

    window.addEventListener('playzone:burst', onBurst);
    window.addEventListener('resize', resize);
    return () => {
      window.removeEventListener('playzone:burst', onBurst);
      window.removeEventListener('resize', resize);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[85]"
    />
  );
}
