import { useEffect, useRef, type ReactNode } from 'react';

const BUBBLES = [
  { left: '8%', size: 7, duration: 15, delay: 0, drift: 14 },
  { left: '19%', size: 5, duration: 19, delay: 3, drift: -10 },
  { left: '31%', size: 9, duration: 22, delay: 7, drift: 18 },
  { left: '44%', size: 6, duration: 17, delay: 2, drift: -14 },
  { left: '58%', size: 10, duration: 24, delay: 5, drift: 12 },
  { left: '71%', size: 5, duration: 16, delay: 9, drift: -12 },
  { left: '83%', size: 8, duration: 20, delay: 1, drift: 16 },
  { left: '92%', size: 6, duration: 18, delay: 6, drift: -8 },
];

export function OceanBackdrop() {
  return (
    <div className="ocean-backdrop" aria-hidden="true">
      <div className="sea-caustics">
        <span className="sea-ray ray-1" />
        <span className="sea-ray ray-2" />
        <span className="sea-ray ray-3" />
      </div>

      <div className="sea-bubbles">
        {BUBBLES.map((b, idx) => (
          <span
            key={idx}
            className="sea-bubble"
            style={{
              left: b.left,
              width: `${b.size}px`,
              height: `${b.size}px`,
              animationDuration: `${b.duration}s`,
              animationDelay: `-${b.delay}s`,
              ['--bubble-drift' as string]: `${b.drift}px`,
            }}
          />
        ))}
      </div>

      <svg className="sea-floor-wave" viewBox="0 0 1440 160" preserveAspectRatio="none">
        <path
          className="wave-back"
          d="M0,78 C240,34 480,122 720,84 C960,46 1200,118 1440,74 L1440,160 L0,160 Z"
        />
        <path
          className="wave-front"
          d="M0,104 C320,138 640,68 960,106 C1180,132 1320,96 1440,112 L1440,160 L0,160 Z"
        />
      </svg>
    </div>
  );
}

/**
 * Cross-device optical Liquid Glass container:
 * - Uses GPU-composited backdrop blur + pointer-following specular glare (`--lg-x`/`--lg-y`).
 * - Never applies SVG displacement `filter` to foreground children, keeping text razor-sharp on hover.
 */
export function LiquidGlassSurface({
  as = 'div',
  className = '',
  children,
  ...rest
}: {
  as?: 'div' | 'nav';
  className?: string;
  children: ReactNode;
  'aria-label'?: string;
}) {
  const hostRef = useRef<HTMLDivElement & HTMLElement>(null);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    const fine = window.matchMedia?.('(hover: hover) and (pointer: fine)').matches;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (!fine || reduced) return;

    const onMove = (e: PointerEvent) => {
      if (rafRef.current !== null) return;
      const clientX = e.clientX;
      const clientY = e.clientY;
      rafRef.current = window.requestAnimationFrame(() => {
        rafRef.current = null;
        const rect = el.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const xPct = Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100));
        const yPct = Math.max(0, Math.min(100, ((clientY - rect.top) / rect.height) * 100));
        el.style.setProperty('--lg-x', `${xPct.toFixed(1)}%`);
        el.style.setProperty('--lg-y', `${yPct.toFixed(1)}%`);
      });
    };

    const onLeave = () => {
      el.style.setProperty('--lg-x', '50%');
      el.style.setProperty('--lg-y', '0%');
    };

    el.addEventListener('pointermove', onMove, { passive: true });
    el.addEventListener('pointerleave', onLeave, { passive: true });
    return () => {
      if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current);
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerleave', onLeave);
    };
  }, []);

  const Tag = as;

  return (
    <Tag ref={hostRef as never} className={`liquid-glass-surface ${className}`} {...rest}>
      {children}
    </Tag>
  );
}
