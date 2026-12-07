import { useEffect, useRef, type ReactNode } from 'react';

const BUBBLES = [
  { left: '5%', size: 6, duration: 14, delay: 1, drift: 14 },
  { left: '9%', size: 11, duration: 19, delay: 4, drift: -16 },
  { left: '16%', size: 4, duration: 12, delay: 7, drift: 10 },
  { left: '23%', size: 8, duration: 21, delay: 2, drift: -12 },
  { left: '31%', size: 13, duration: 25, delay: 9, drift: 20 },
  { left: '39%', size: 5, duration: 15, delay: 3, drift: -14 },
  { left: '48%', size: 7, duration: 18, delay: 11, drift: 12 },
  { left: '57%', size: 10, duration: 23, delay: 5, drift: -18 },
  { left: '64%', size: 4, duration: 13, delay: 8, drift: 9 },
  { left: '72%', size: 9, duration: 20, delay: 1, drift: -15 },
  { left: '79%', size: 6, duration: 16, delay: 6, drift: 16 },
  { left: '86%', size: 12, duration: 24, delay: 12, drift: -14 },
  { left: '91%', size: 5, duration: 14, delay: 3, drift: 11 },
  { left: '95%', size: 8, duration: 18, delay: 8, drift: -10 },
];

const PLANKTON = [
  { left: '7%', top: '26%', size: 4, duration: 11, delay: 0, tone: 'aqua' },
  { left: '14%', top: '58%', size: 3, duration: 14, delay: 2, tone: 'gold' },
  { left: '22%', top: '39%', size: 5, duration: 13, delay: 5, tone: 'aqua' },
  { left: '34%', top: '21%', size: 3, duration: 15, delay: 1, tone: 'teal' },
  { left: '43%', top: '69%', size: 4, duration: 12, delay: 4, tone: 'aqua' },
  { left: '53%', top: '31%', size: 3, duration: 16, delay: 7, tone: 'gold' },
  { left: '62%', top: '64%', size: 5, duration: 13, delay: 3, tone: 'teal' },
  { left: '74%', top: '24%', size: 4, duration: 14, delay: 6, tone: 'aqua' },
  { left: '84%', top: '48%', size: 3, duration: 11, delay: 2, tone: 'gold' },
  { left: '90%', top: '72%', size: 5, duration: 15, delay: 8, tone: 'aqua' },
  { left: '12%', top: '81%', size: 4, duration: 13, delay: 4, tone: 'teal' },
  { left: '94%', top: '34%', size: 4, duration: 12, delay: 5, tone: 'aqua' },
];

const JELLIES = [
  { className: 'jelly-1', width: 58, height: 82 },
  { className: 'jelly-2', width: 42, height: 60 },
  { className: 'jelly-3', width: 48, height: 68 },
];

export function OceanBackdrop() {
  return (
    <div className="ocean-backdrop" aria-hidden="true">
      <div className="sea-surface-shimmer" />

      <div className="sea-caustics">
        <span className="sea-ray ray-1" />
        <span className="sea-ray ray-2" />
        <span className="sea-ray ray-3" />
        <span className="sea-ray ray-4" />
        <span className="sea-ray ray-5" />
      </div>

      <div className="sea-plankton">
        {PLANKTON.map((p, idx) => (
          <span
            key={idx}
            className={`sea-spore is-${p.tone}`}
            style={{
              left: p.left,
              top: p.top,
              width: `${p.size}px`,
              height: `${p.size}px`,
              animationDuration: `${p.duration}s`,
              animationDelay: `-${p.delay}s`,
            }}
          />
        ))}
      </div>

      <div className="sea-jellies">
        {JELLIES.map((j) => (
          <svg
            key={j.className}
            className={`sea-jelly ${j.className}`}
            width={j.width}
            height={j.height}
            viewBox="0 0 64 92"
            fill="none"
          >
            <path
              className="jelly-bell"
              d="M10 38 C10 16 20 8 32 8 C44 8 54 16 54 38 C46 34 39 39 32 36 C25 39 18 34 10 38 Z"
            />
            <path className="jelly-core" d="M21 29 C22 18 27 14 32 14 C37 14 42 18 43 29 Z" />
            <path className="jelly-tentacle" d="M20 37 C17 50 23 62 19 82" />
            <path className="jelly-tentacle" d="M28 36 C31 51 25 65 29 88" />
            <path className="jelly-tentacle" d="M36 36 C33 52 39 66 35 88" />
            <path className="jelly-tentacle" d="M44 37 C47 50 41 62 45 81" />
          </svg>
        ))}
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

      <div className="sea-floor-flora">
        <svg className="sea-kelp kelp-left" viewBox="0 0 260 320" preserveAspectRatio="none">
          <path
            className="kelp-blade blade-back"
            d="M36 320 C18 258 58 214 32 152 C14 108 48 64 28 18 C46 56 32 108 54 152 C74 196 42 254 58 320 Z"
          />
          <path
            className="kelp-blade blade-mid"
            d="M78 320 C98 262 62 210 88 148 C106 106 78 68 96 34 C112 72 86 112 108 156 C126 198 88 260 102 320 Z"
          />
          <path
            className="kelp-blade blade-front"
            d="M126 320 C110 278 140 240 120 198 C108 172 134 146 122 114 C140 144 128 174 144 202 C158 232 134 274 146 320 Z"
          />
          <path
            className="coral-branch"
            d="M174 320 L174 268 C174 252 160 246 156 230 C166 232 174 242 178 252 C180 232 184 218 192 206 C198 220 190 238 190 256 C198 246 212 240 218 226 C220 242 206 254 196 264 L196 320 Z"
          />
        </svg>

        <svg className="sea-kelp kelp-right" viewBox="0 0 260 320" preserveAspectRatio="none">
          <path
            className="kelp-blade blade-back"
            d="M206 320 C224 254 186 202 214 144 C230 108 202 64 218 22 C200 62 214 108 192 148 C174 190 202 252 186 320 Z"
          />
          <path
            className="kelp-blade blade-mid"
            d="M158 320 C140 264 176 214 148 158 C134 124 158 84 142 52 C164 84 148 124 168 164 C188 206 160 262 176 320 Z"
          />
          <path
            className="coral-branch"
            d="M84 320 L84 274 C76 262 60 256 56 240 C68 242 78 250 84 260 C84 242 90 224 98 214 C104 228 96 244 98 262 C108 254 120 244 126 232 C128 248 114 260 102 272 L102 320 Z"
          />
        </svg>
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
