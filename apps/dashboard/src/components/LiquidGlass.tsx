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

function GoldenWhaleSvg() {
  return (
    <svg width="168" height="72" viewBox="0 0 168 72" fill="none" className="fish-svg">
      <defs>
        <linearGradient
          id="gw-body"
          x1="18"
          y1="14"
          x2="150"
          y2="54"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#FDE68A" />
          <stop offset="45%" stopColor="#F59E0B" />
          <stop offset="100%" stopColor="#B45309" />
        </linearGradient>
        <linearGradient
          id="gw-belly"
          x1="40"
          y1="42"
          x2="146"
          y2="54"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#FEF3C7" stopOpacity="0.9" />
          <stop offset="100%" stopColor="#FDE68A" stopOpacity="0.55" />
        </linearGradient>
        <linearGradient id="gw-fin" x1="0" y1="0" x2="40" y2="40" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FBBF24" />
          <stop offset="100%" stopColor="#D97706" stopOpacity="0.72" />
        </linearGradient>
      </defs>
      <g className="fin-wag">
        <path
          d="M28 36 C16 25 8 15 4 10 C12 20 14 29 18 36 C14 43 12 52 4 61 C10 56 18 47 28 38 Z"
          fill="url(#gw-fin)"
        />
      </g>
      <path d="M84 18 C89 8 98 6 105 9 C99 15 96 19 95 22 Z" fill="url(#gw-fin)" />
      <path
        d="M24 36 C42 20 76 14 114 17 C139 19 157 28 160 39 C161 46 150 51 134 52 C96 54 52 50 24 38 Z"
        fill="url(#gw-body)"
      />
      <path
        d="M44 42 C78 46 122 48 154 44 C146 50 132 52 108 53 C76 53 54 48 44 42 Z"
        fill="url(#gw-belly)"
      />
      <circle cx="110" cy="27" r="1.4" fill="#FEF3C7" opacity="0.65" />
      <circle cx="118" cy="25" r="1.2" fill="#FEF3C7" opacity="0.55" />
      <circle cx="126" cy="28" r="1.3" fill="#FEF3C7" opacity="0.6" />
      <circle cx="102" cy="30" r="1.1" fill="#FEF3C7" opacity="0.45" />
      <path d="M98 44 C92 56 80 62 72 64 C81 58 84 50 86 43 Z" fill="url(#gw-fin)" />
      <circle cx="143" cy="34" r="3" fill="#1E293B" />
      <circle cx="144" cy="33" r="1.1" fill="#FFFFFF" />
    </svg>
  );
}

function MantaRaySvg() {
  return (
    <svg width="136" height="64" viewBox="0 0 136 64" fill="none" className="fish-svg">
      <defs>
        <linearGradient id="mr-wing" x1="20" y1="8" x2="122" y2="54" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#0284C7" />
          <stop offset="55%" stopColor="#38BDF8" />
          <stop offset="100%" stopColor="#7DD3FC" />
        </linearGradient>
        <linearGradient id="mr-rim" x1="36" y1="32" x2="126" y2="32" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#E0F2FE" stopOpacity="0.3" />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0.82" />
        </linearGradient>
      </defs>
      <path
        d="M36 32 C22 33 11 35 2 37"
        stroke="#38BDF8"
        strokeWidth="1.6"
        strokeLinecap="round"
        opacity="0.7"
      />
      <path
        d="M36 32 C48 22 60 6 76 4 C82 14 96 22 120 27 C127 28 131 30 131 32 C131 34 127 36 120 37 C96 42 82 50 76 60 C60 58 48 42 36 32 Z"
        fill="url(#mr-wing)"
      />
      <path
        d="M52 32 C68 25 94 25 123 30 C128 31 128 33 123 34 C94 39 68 39 52 32 Z"
        fill="url(#mr-rim)"
      />
      <circle cx="119" cy="27.5" r="1.8" fill="#0F172A" />
      <circle cx="119" cy="36.5" r="1.8" fill="#0F172A" />
      <circle cx="119.6" cy="27" r="0.7" fill="#FFFFFF" />
      <circle cx="119.6" cy="36" r="0.7" fill="#FFFFFF" />
    </svg>
  );
}

function AngelfishSvg() {
  return (
    <svg width="76" height="72" viewBox="0 0 76 72" fill="none" className="fish-svg">
      <defs>
        <linearGradient id="af-body" x1="18" y1="8" x2="66" y2="62" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#818CF8" />
          <stop offset="55%" stopColor="#6366F1" />
          <stop offset="100%" stopColor="#38BDF8" />
        </linearGradient>
        <linearGradient
          id="af-stripe"
          x1="34"
          y1="12"
          x2="48"
          y2="60"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#E0E7FF" stopOpacity="0.85" />
          <stop offset="100%" stopColor="#A5B4FC" stopOpacity="0.35" />
        </linearGradient>
      </defs>
      <g className="fin-wag">
        <path
          d="M22 36 C12 28 6 24 3 22 C8 30 8 42 3 50 C6 48 12 44 22 36 Z"
          fill="#818CF8"
          opacity="0.88"
        />
      </g>
      <path
        d="M20 36 C25 22 34 8 42 4 C45 14 52 22 68 33 C72 35 72 38 68 40 C52 50 45 58 42 68 C34 64 25 50 20 36 Z"
        fill="url(#af-body)"
      />
      <path d="M36 16 C39 28 39 44 36 56 L42 59 C45 45 45 27 42 13 Z" fill="url(#af-stripe)" />
      <path d="M49 24 C51 32 51 40 49 48 L54 46 C55 39 55 33 54 26 Z" fill="url(#af-stripe)" />
      <path d="M43 40 C38 44 34 45 30 43 C34 39 39 38 43 40 Z" fill="#C7D2FE" opacity="0.72" />
      <circle cx="60" cy="34" r="2.5" fill="#0F172A" />
      <circle cx="60.8" cy="33.2" r="0.9" fill="#FFFFFF" />
    </svg>
  );
}

function ClownfishSvg() {
  return (
    <svg width="64" height="38" viewBox="0 0 64 38" fill="none" className="fish-svg">
      <defs>
        <linearGradient id="cf-body" x1="12" y1="8" x2="58" y2="28" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FB7185" />
          <stop offset="50%" stopColor="#F97316" />
          <stop offset="100%" stopColor="#EA580C" />
        </linearGradient>
      </defs>
      <g className="fin-wag">
        <path d="M16 19 C9 12 4 10 2 10 C5 15 5 23 2 28 C4 28 9 26 16 19 Z" fill="#FB923C" />
      </g>
      <path d="M27 11 C31 5 39 5 43 10 C39 12 34 12 27 11 Z" fill="#FB923C" />
      <path d="M26 27 C29 33 36 33 40 28 C35 28 30 28 26 27 Z" fill="#EA580C" />
      <path
        d="M14 19 C22 10 38 8 52 14 C58 16.5 60 19 60 20.5 C60 22 57 25 51 27 C37 31 22 28 14 19 Z"
        fill="url(#cf-body)"
      />
      <path
        d="M35 10.5 C37 16 37 23 35 28.5 L40 28.2 C42 22.5 42 16 40 11 Z"
        fill="#FFFFFF"
        opacity="0.94"
      />
      <path
        d="M21 13.5 C23 17 23 21.5 21 24.5 L25 25.5 C27 21.5 27 17 25 12.5 Z"
        fill="#FFFFFF"
        opacity="0.9"
      />
      <circle cx="51" cy="18.5" r="2.2" fill="#0F172A" />
      <circle cx="51.7" cy="17.8" r="0.8" fill="#FFFFFF" />
    </svg>
  );
}

function BlueTangSvg() {
  return (
    <svg width="74" height="44" viewBox="0 0 74 44" fill="none" className="fish-svg">
      <defs>
        <linearGradient id="bt-body" x1="12" y1="8" x2="66" y2="34" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#1D4ED8" />
          <stop offset="55%" stopColor="#2563EB" />
          <stop offset="100%" stopColor="#38BDF8" />
        </linearGradient>
      </defs>
      <g className="fin-wag">
        <path d="M18 22 L4 11 C8 18 8 26 4 33 Z" fill="#FACC15" />
      </g>
      <path d="M28 11 C38 6 52 7 62 15 C52 13 38 14 28 11 Z" fill="#1E40AF" />
      <path
        d="M15 22 C24 10 46 8 64 17 C68 19 69 21 69 22 C69 23.5 67 25.5 63 27.5 C46 35 24 33 15 22 Z"
        fill="url(#bt-body)"
      />
      <path d="M27 21 C34 15 47 15 55 19 C49 24 37 25 27 21 Z" fill="#0F172A" opacity="0.72" />
      <path d="M40 25 C36 29 31 30 28 28 C31 24 36 24 40 25 Z" fill="#FDE047" opacity="0.88" />
      <circle cx="59" cy="20" r="2.3" fill="#0F172A" />
      <circle cx="59.7" cy="19.3" r="0.8" fill="#FFFFFF" />
    </svg>
  );
}

function PufferfishSvg() {
  return (
    <svg width="58" height="46" viewBox="0 0 58 46" fill="none" className="fish-svg">
      <defs>
        <radialGradient id="pf-body" cx="0.6" cy="0.4" r="0.65">
          <stop offset="0%" stopColor="#FEF08A" />
          <stop offset="60%" stopColor="#FBBF24" />
          <stop offset="100%" stopColor="#D97706" />
        </radialGradient>
      </defs>
      <g className="fin-wag">
        <path d="M14 23 L4 16 C6 20 6 26 4 30 Z" fill="#F59E0B" opacity="0.88" />
      </g>
      <path d="M25 9 C28 4 34 5 35 10 Z" fill="#FCD34D" opacity="0.85" />
      <ellipse cx="32" cy="23" rx="18" ry="15" fill="url(#pf-body)" />
      <ellipse cx="34" cy="30" rx="13" ry="6.5" fill="#FEF9C3" opacity="0.72" />
      <circle cx="24" cy="18" r="1.4" fill="#92400E" opacity="0.45" />
      <circle cx="31" cy="15" r="1.6" fill="#92400E" opacity="0.4" />
      <circle cx="27" cy="24" r="1.3" fill="#92400E" opacity="0.38" />
      <circle cx="43" cy="20" r="2.7" fill="#0F172A" />
      <circle cx="43.8" cy="19.1" r="1" fill="#FFFFFF" />
    </svg>
  );
}

function TetraSchoolSvg() {
  return (
    <svg width="112" height="54" viewBox="0 0 112 54" fill="none" className="fish-svg">
      <defs>
        <linearGradient id="nt-body" x1="0" y1="0" x2="36" y2="14" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#0EA5E9" />
          <stop offset="65%" stopColor="#38BDF8" />
          <stop offset="100%" stopColor="#BAE6FD" />
        </linearGradient>
      </defs>
      {[
        { x: 64, y: 8, scale: 1 },
        { x: 26, y: 24, scale: 0.92 },
        { x: 6, y: 4, scale: 0.86 },
      ].map((f, idx) => (
        <g key={idx} transform={`translate(${f.x}, ${f.y}) scale(${f.scale})`}>
          <path d="M8 8 L2 3 C4 6.5 4 9.5 2 13 Z" fill="#38BDF8" opacity="0.85" />
          <path d="M7 8 C13 3 25 2 34 8 C25 14 13 13 7 8 Z" fill="url(#nt-body)" />
          <path d="M12 7.5 L30 7.5" stroke="#67E8F9" strokeWidth="1.8" strokeLinecap="round" />
          <circle cx="29" cy="7.2" r="1.2" fill="#0F172A" />
        </g>
      ))}
    </svg>
  );
}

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

      <div className="sea-swimmers">
        <div
          className="sea-swimmer is-ltr swimmer-school"
          style={{ animationDuration: '20s', animationDelay: '-4s' }}
        >
          <TetraSchoolSvg />
        </div>
        <div
          className="sea-swimmer is-ltr swimmer-whale"
          style={{ animationDuration: '34s', animationDelay: '-11s' }}
        >
          <GoldenWhaleSvg />
        </div>
        <div
          className="sea-swimmer is-rtl swimmer-angel"
          style={{ animationDuration: '26s', animationDelay: '-17s' }}
        >
          <div className="fish-flip">
            <AngelfishSvg />
          </div>
        </div>
        <div
          className="sea-swimmer is-ltr swimmer-tang"
          style={{ animationDuration: '24s', animationDelay: '-9s' }}
        >
          <BlueTangSvg />
        </div>
        <div
          className="sea-swimmer is-ltr swimmer-manta"
          style={{ animationDuration: '30s', animationDelay: '-20s' }}
        >
          <MantaRaySvg />
        </div>
        <div
          className="sea-swimmer is-rtl swimmer-clown"
          style={{ animationDuration: '22s', animationDelay: '-6s' }}
        >
          <div className="fish-flip">
            <ClownfishSvg />
          </div>
        </div>
        <div
          className="sea-swimmer is-ltr swimmer-puffer"
          style={{ animationDuration: '28s', animationDelay: '-14s' }}
        >
          <PufferfishSvg />
        </div>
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
