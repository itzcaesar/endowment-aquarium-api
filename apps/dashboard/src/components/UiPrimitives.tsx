import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';

import { ACCESSORY_LABELS, NAMED_COLORS, TIER_LABELS, numberFormat } from '../i18n';
import type { HealthStatus, TabId } from '../types';

const iconProps = {
  width: 16,
  height: 16,
  viewBox: '0 0 20 20',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.7,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true as const,
};

export function MenuIcon({ className }: { className?: string } = {}) {
  return (
    <svg {...iconProps} className={className}>
      <path d="M3.5 5.5h13" />
      <path d="M3.5 10h13" />
      <path d="M3.5 14.5h13" />
    </svg>
  );
}

export function CloseIcon({ className }: { className?: string } = {}) {
  return (
    <svg {...iconProps} className={className}>
      <path d="M5.5 5.5 14.5 14.5" />
      <path d="M14.5 5.5 5.5 14.5" />
    </svg>
  );
}

export function ChevronDownIcon({ className }: { className?: string } = {}) {
  return (
    <svg {...iconProps} width={14} height={14} className={className}>
      <path d="m5.5 7.75 4.5 4.5 4.5-4.5" />
    </svg>
  );
}

export function ExternalLinkIcon({ className }: { className?: string } = {}) {
  return (
    <svg {...iconProps} width={13} height={13} className={className}>
      <path d="M7 4.5h8.5V13" />
      <path d="M15.5 4.5 5.5 14.5" />
    </svg>
  );
}

export function RefreshIcon({ className }: { className?: string } = {}) {
  return (
    <svg {...iconProps} className={className}>
      <path d="M16.5 10a6.5 6.5 0 1 1-1.9-4.6L16.5 7.3" />
      <path d="M16.5 3.5v3.8h-3.8" />
    </svg>
  );
}

export function SunIcon({ className }: { className?: string } = {}) {
  return (
    <svg {...iconProps} className={className}>
      <circle cx={10} cy={10} r={3.2} />
      <path d="M10 2.5v1.6M10 15.9v1.6M2.5 10h1.6M15.9 10h1.6M4.7 4.7l1.1 1.1M14.2 14.2l1.1 1.1M15.3 4.7l-1.1 1.1M5.8 14.2l-1.1 1.1" />
    </svg>
  );
}

export function MoonIcon({ className }: { className?: string } = {}) {
  return (
    <svg {...iconProps} className={className}>
      <path d="M15.8 11.9A6.2 6.2 0 0 1 8.1 4.2a6.4 6.4 0 1 0 7.7 7.7Z" />
    </svg>
  );
}

export function EyeIcon({ className }: { className?: string } = {}) {
  return (
    <svg {...iconProps} className={className}>
      <path d="M2.3 10s2.8-4.8 7.7-4.8 7.7 4.8 7.7 4.8-2.8 4.8-7.7 4.8S2.3 10 2.3 10Z" />
      <circle cx={10} cy={10} r={2.2} />
    </svg>
  );
}

export function EyeOffIcon({ className }: { className?: string } = {}) {
  return (
    <svg {...iconProps} className={className}>
      <path d="M3.2 3.2 16.8 16.8" />
      <path d="M8.4 5.4A7.6 7.6 0 0 1 10 5.2c4.9 0 7.7 4.8 7.7 4.8a13.2 13.2 0 0 1-2.5 3.1" />
      <path d="M5.4 6.7A13.4 13.4 0 0 0 2.3 10s2.8 4.8 7.7 4.8c1.4 0 2.6-.3 3.7-.9" />
    </svg>
  );
}

export function SearchIcon({ className }: { className?: string } = {}) {
  return (
    <svg {...iconProps} className={className}>
      <circle cx={8.8} cy={8.8} r={5.3} />
      <path d="m13 13 3.8 3.8" />
    </svg>
  );
}

export function CopyIcon({ className }: { className?: string } = {}) {
  return (
    <svg {...iconProps} width={13} height={13} className={className}>
      <rect x={6.8} y={6.8} width={9.2} height={9.2} rx={2} />
      <path d="M4.5 13.2H4a1.5 1.5 0 0 1-1.5-1.5V4A1.5 1.5 0 0 1 4 2.5h7.7a1.5 1.5 0 0 1 1.5 1.5v.5" />
    </svg>
  );
}

export function CheckIcon({ className }: { className?: string } = {}) {
  return (
    <svg {...iconProps} width={13} height={13} className={className}>
      <path d="m4.5 10.5 3.5 3.5 7.5-8" />
    </svg>
  );
}

export function WalletIcon({ className }: { className?: string } = {}) {
  return (
    <svg {...iconProps} className={className}>
      <rect x={2.6} y={4.5} width={14.8} height={11} rx={2.5} />
      <path d="M12.5 8.5h4.9v3h-4.9a1.5 1.5 0 0 1 0-3Z" />
    </svg>
  );
}

export function SyncIcon({ className }: { className?: string } = {}) {
  return (
    <svg {...iconProps} className={className}>
      <path d="M15.8 7.5A6.2 6.2 0 0 0 5.3 5.8L3.8 7.3" />
      <path d="M3.8 4v3.3h3.3" />
      <path d="M4.2 12.5a6.2 6.2 0 0 0 10.5 1.7l1.5-1.5" />
      <path d="M16.2 16v-3.3h-3.3" />
    </svg>
  );
}

export function BoltIcon({ className }: { className?: string } = {}) {
  return (
    <svg {...iconProps} className={className}>
      <path d="M11.2 2.5 4.8 11h4.8l-.8 6.5 6.4-8.5h-4.8l.8-6.5Z" />
    </svg>
  );
}

export function SparkleIcon({ className }: { className?: string } = {}) {
  return (
    <svg {...iconProps} className={className}>
      <path d="m10 2.6 1.7 4.7 4.7 1.7-4.7 1.7-1.7 4.7-1.7-4.7-4.7-1.7 4.7-1.7L10 2.6Z" />
    </svg>
  );
}

export function ActivityIcon({ className }: { className?: string } = {}) {
  return (
    <svg {...iconProps} className={className}>
      <path d="M2.5 10.5h3l2.2-5 3.6 9 2.2-4h4" />
    </svg>
  );
}

export function LayersIcon({ className }: { className?: string } = {}) {
  return (
    <svg {...iconProps} className={className}>
      <path d="M10 3.2 3 7l7 3.8L17 7l-7-3.8Z" />
      <path d="m3 10.5 7 3.8 7-3.8" />
      <path d="m3 14 7 3.8 7-3.8" />
    </svg>
  );
}

export function ServerIcon({ className }: { className?: string } = {}) {
  return (
    <svg {...iconProps} className={className}>
      <rect x={3} y={3.5} width={14} height={5.2} rx={1.6} />
      <rect x={3} y={11.3} width={14} height={5.2} rx={1.6} />
      <circle cx={6} cy={6.1} r={0.8} fill="currentColor" stroke="none" />
      <circle cx={6} cy={13.9} r={0.8} fill="currentColor" stroke="none" />
    </svg>
  );
}

export function ClockIcon({ className }: { className?: string } = {}) {
  return (
    <svg {...iconProps} className={className}>
      <circle cx={10} cy={10} r={6.8} />
      <path d="M10 6.2v4.1l2.6 1.6" />
    </svg>
  );
}

export function DownloadIcon({ className }: { className?: string } = {}) {
  return (
    <svg {...iconProps} className={className}>
      <path d="M10 3.5v8.8" />
      <path d="m6.5 9.2 3.5 3.5 3.5-3.5" />
      <path d="M3.8 14.5v1a1.5 1.5 0 0 0 1.5 1.5h9.4a1.5 1.5 0 0 0 1.5-1.5v-1" />
    </svg>
  );
}

export function PlusIcon({ className }: { className?: string } = {}) {
  return (
    <svg {...iconProps} className={className}>
      <path d="M10 4.2v11.6" />
      <path d="M4.2 10h11.6" />
    </svg>
  );
}

export function KeyIcon({ className }: { className?: string } = {}) {
  return (
    <svg {...iconProps} className={className}>
      <circle cx={6.8} cy={10} r={3.2} />
      <path d="M10 10h7" />
      <path d="M14.5 10v2.6" />
      <path d="M17 10v2" />
    </svg>
  );
}

export function ShieldCheckIcon({ className }: { className?: string } = {}) {
  return (
    <svg {...iconProps} className={className}>
      <path d="M10 2.8 4 5.3v4.4c0 3.7 2.5 6.8 6 7.7 3.5-.9 6-4 6-7.7V5.3l-6-2.5Z" />
      <path d="m7.5 10.2 1.8 1.8 3.5-3.6" />
    </svg>
  );
}

export function LogOutIcon({ className }: { className?: string } = {}) {
  return (
    <svg {...iconProps} className={className}>
      <path d="M8.5 3.5H5a1.5 1.5 0 0 0-1.5 1.5v10A1.5 1.5 0 0 0 5 16.5h3.5" />
      <path d="M12.5 6.8 16.2 10l-3.7 3.2" />
      <path d="M8 10h8" />
    </svg>
  );
}

export function SlidersIcon({ className }: { className?: string } = {}) {
  return (
    <svg {...iconProps} className={className}>
      <path d="M3.5 6h13M3.5 14h13" />
      <circle cx={7.5} cy={6} r={1.8} fill="var(--bg-elevated)" />
      <circle cx={12.5} cy={14} r={1.8} fill="var(--bg-elevated)" />
    </svg>
  );
}

export function LockIcon({ className }: { className?: string } = {}) {
  return (
    <svg {...iconProps} className={className}>
      <rect x={4.2} y={8.8} width={11.6} height={8} rx={2} />
      <path d="M6.8 8.8V6.4a3.2 3.2 0 0 1 6.4 0v2.4" />
    </svg>
  );
}

const SPECIES_EMOJI: Record<string, string> = {
  GUPPY: '\u{1F41F}',
  CLOWNFISH: '\u{1F420}',
  ANGELFISH: '\u{1F421}',
  GOLDEN_WHALE: '\u{1F40B}',
};

const TIER_EMOJI: Record<string, string> = {
  COMMON: '\u{1F41F}',
  RARE: '\u{1F420}',
  EPIC: '\u2728',
  LEGENDARY: '\u{1F40B}',
};

const ACCESSORY_EMOJI: Record<string, string> = {
  TELU_CAP: '\u{1F9E2}',
  GRADUATION_HAT: '\u{1F393}',
  DIES_NATALIS_CROWN: '\u{1F451}',
};

export function speciesEmojiCode(code: string): string {
  return SPECIES_EMOJI[code] ?? '\u{1F41F}';
}

export function tierEmojiCode(code: string): string {
  return TIER_EMOJI[code] ?? '\u{1F41F}';
}

export function accessoryEmojiCode(code: string): string | null {
  return ACCESSORY_EMOJI[code] ?? null;
}

export function AppleEmoji({
  code,
  size = 16,
  className = '',
  label,
}: {
  code: string;
  size?: number;
  className?: string;
  label?: string;
}) {
  return (
    <span
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={className ? `apple-emoji ${className}` : 'apple-emoji'}
      style={{ fontSize: `${size}px` }}
    >
      {code}
    </span>
  );
}

export function useSlashFocus(ref: RefObject<HTMLInputElement | null>): void {
  useEffect(() => {
    const onSlash = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
      if (document.body.classList.contains('drawer-open')) return;
      const active = document.activeElement;
      const tag = active?.tagName;
      if (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        (active instanceof window.HTMLElement && active.isContentEditable)
      ) {
        return;
      }
      e.preventDefault();
      ref.current?.focus();
    };
    window.addEventListener('keydown', onSlash);
    return () => window.removeEventListener('keydown', onSlash);
  }, [ref]);
}

export function OverviewSkeleton() {
  return (
    <div role="status" aria-live="polite">
      <span className="sr-only">Loading overview…</span>
      <section aria-hidden="true">
        <div className="skeleton skeleton-line w-28" style={{ marginBottom: '10px' }} />
        <div className="grid health">
          {[0, 1, 2].map((i) => (
            <div key={i} className="card skeleton-card">
              <div className="skeleton skeleton-line w-24" />
              <div className="skeleton skeleton-line lg w-36" />
              <div className="skeleton skeleton-line w-48" />
            </div>
          ))}
        </div>
      </section>
      <section aria-hidden="true">
        <div className="skeleton skeleton-line w-28" style={{ marginBottom: '10px' }} />
        <div className="grid kpis">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="card skeleton-card">
              <div className="skeleton skeleton-line w-24" />
              <div className="skeleton skeleton-line xl w-32" />
              <div className="skeleton skeleton-line w-28" />
            </div>
          ))}
        </div>
      </section>
      <section className="grid two" aria-hidden="true">
        {[0, 1].map((i) => (
          <div key={i} className="card skeleton-card">
            <div className="skeleton skeleton-line w-36" />
            <div className="skeleton skeleton-line w-56" />
            <div className="skeleton skeleton-chart" />
          </div>
        ))}
      </section>
    </div>
  );
}

export function TableSkeleton({ columns, rows = 6 }: { columns: number; rows?: number }) {
  return (
    <div className="skeleton-table-wrap" role="status" aria-live="polite">
      <span className="sr-only">Loading table…</span>
      <div className="skeleton-table" aria-hidden="true">
        {Array.from({ length: rows }).map((_, rowIdx) => (
          <div key={rowIdx} className="skeleton-row">
            {Array.from({ length: columns }).map((__, colIdx) => (
              <div
                key={colIdx}
                className={`skeleton skeleton-line ${colIdx === 0 ? 'w-32' : 'w-20'}`}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

export function DrawerSkeleton() {
  return (
    <div className="stack" role="status" aria-live="polite">
      <span className="sr-only">Loading details…</span>
      <div className="skeleton-card" aria-hidden="true">
        <div className="skeleton skeleton-line lg w-40" />
        <div className="skeleton skeleton-line w-64" />
        <div className="skeleton skeleton-line w-52" />
        <div className="skeleton skeleton-block" />
        <div className="skeleton skeleton-block" />
      </div>
    </div>
  );
}

export function NavIcon({ tab, className }: { tab: TabId; className?: string }) {
  const props = {
    viewBox: '0 0 20 20',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.6,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    className: className ? `nav-icon ${className}` : 'nav-icon',
    'aria-hidden': true as const,
  };

  if (tab === 'overview') {
    return (
      <svg {...props}>
        <rect x={2.5} y={2.5} width={6} height={6} rx={1.6} />
        <rect x={11.5} y={2.5} width={6} height={6} rx={1.6} />
        <rect x={2.5} y={11.5} width={6} height={6} rx={1.6} />
        <rect x={11.5} y={11.5} width={6} height={6} rx={1.6} />
      </svg>
    );
  }
  if (tab === 'fish') {
    return (
      <svg {...props}>
        <path d="M16.5 10c-2-3.5-5.5-4.5-8.5-2.8L4.2 5l1.5 5-1.5 5 3.8-2.2c3 1.7 6.5.7 8.5-2.8Z" />
        <circle cx={12.8} cy={9.3} r={0.8} fill="currentColor" stroke="none" />
      </svg>
    );
  }
  if (tab === 'donors') {
    return (
      <svg {...props}>
        <circle cx={8} cy={7} r={3} />
        <path d="M2.8 16.2c.6-2.4 2.6-3.7 5.2-3.7s4.6 1.3 5.2 3.7" />
        <path d="M14.2 5.2a2.5 2.5 0 0 1 0 4.6" />
        <path d="M15.4 12.7c1.4.5 2.4 1.6 2.8 3.3" />
      </svg>
    );
  }
  if (tab === 'donations') {
    return (
      <svg {...props}>
        <rect x={3.2} y={4.5} width={13.6} height={11} rx={2} />
        <path d="M3.2 8.2h13.6" />
        <path d="M6.5 12h4.2" />
      </svg>
    );
  }
  if (tab === 'webhooks') {
    return (
      <svg {...props}>
        <path d="M10 3.5v4" />
        <path d="M6.2 13.5 9.5 10" />
        <path d="M13.8 13.5 10.5 10" />
        <circle cx={10} cy={3.5} r={1.8} />
        <circle cx={5.2} cy={14.5} r={1.8} />
        <circle cx={14.8} cy={14.5} r={1.8} />
      </svg>
    );
  }
  return (
    <svg {...props}>
      <path d="M4.5 5.5h11" />
      <path d="M4.5 10h11" />
      <path d="M4.5 14.5h7" />
    </svg>
  );
}

export function HealthIcon({ status }: { status: HealthStatus }) {
  const props = {
    width: 18,
    height: 18,
    viewBox: '0 0 20 20',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.8,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true as const,
  };

  if (status === 'good') {
    return (
      <svg {...props}>
        <path d="M5.5 10.5 8.5 13.5 14.5 6.8" />
      </svg>
    );
  }
  if (status === 'warning') {
    return (
      <svg {...props}>
        <path d="M10 6v5" />
        <circle cx={10} cy={14.2} r={0.9} fill="currentColor" stroke="none" />
      </svg>
    );
  }
  if (status === 'critical') {
    return (
      <svg {...props}>
        <path d="M6.5 6.5 13.5 13.5M13.5 6.5 6.5 13.5" />
      </svg>
    );
  }
  return (
    <svg {...props}>
      <circle cx={10} cy={10} r={3} />
    </svg>
  );
}

export function ColorDot({ colorCode }: { colorCode: string }) {
  const fill = colorCode.startsWith('#') ? colorCode : (NAMED_COLORS[colorCode] ?? '#8E8E93');
  return <span className="swatch" style={{ background: fill }} aria-hidden="true" />;
}

export function IosSwitch({
  checked,
  label,
  onChange,
}: {
  checked: boolean;
  label: string;
  onChange: (next: boolean) => void;
}) {
  return (
    <label className="ios-switch">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="switch-track" aria-hidden="true" />
      <span>{label}</span>
    </label>
  );
}

export function ActivePill({ active, t }: { active: boolean; t?: (key: string) => string }) {
  return (
    <span className={`pill-tag ${active ? 'is-good' : 'is-muted'}`}>
      <span className="dot" aria-hidden="true" />
      {active ? (t?.('active') ?? 'Active') : (t?.('inactive') ?? 'Inactive')}
    </span>
  );
}

export function WebhookStatusPill({ status, t }: { status: string; t?: (key: string) => string }) {
  const map: Record<string, [string, string]> = {
    processed: ['is-good', t?.('processed') ?? 'Processed'],
    duplicate: ['is-muted', t?.('duplicate') ?? 'Duplicate'],
    received: ['is-warning', t?.('pending') ?? 'Pending'],
    failed: ['is-critical', t?.('failed') ?? 'Failed'],
  };
  const [cls, label] = map[status] ?? ['is-muted', status];
  return (
    <span className={`pill-tag ${cls}`}>
      <span className="dot" aria-hidden="true" />
      {label}
    </span>
  );
}

export function TierTag({ code, t }: { code: string | null; t?: (key: string) => string }) {
  if (!code) return <span className="muted">{t?.('noTier') ?? 'No tier'}</span>;
  return <span className={`tier-tag tier-${code.toLowerCase()}`}>{TIER_LABELS[code] ?? code}</span>;
}

export function ColorSwatch({ code }: { code: string }) {
  const color = code.startsWith('#') ? code : (NAMED_COLORS[code] ?? 'var(--neutral)');
  return (
    <span className="pill">
      <span className="swatch" style={{ background: color }} aria-hidden="true" />
      <span className="mono">{code}</span>
    </span>
  );
}

export function HungerMeter({ value }: { value: number }) {
  const level = value >= 70 ? 'good' : value >= 30 ? 'warning' : 'critical';
  return (
    <span className="meter-wrap" title={`${value}% fed`}>
      <span
        className="meter"
        role="meter"
        aria-valuenow={value}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label="Hunger"
      >
        <span className={`meter-fill ${level}`} style={{ width: `${value}%` }} />
      </span>
      <span className="mono">{value}%</span>
    </span>
  );
}

export function Pagination({
  page,
  pageSize,
  total,
  pageCount,
  onChange,
  t,
}: {
  page: number;
  pageSize: number;
  total: number;
  pageCount: number;
  onChange: (next: number) => void;
  t?: (key: string) => string;
}) {
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, total);
  const ofWord = t?.('of') ?? 'of';
  return (
    <div className="pager">
      <span className="muted">
        {numberFormat.format(from)}–{numberFormat.format(to)} {ofWord} {numberFormat.format(total)}
      </span>
      <div className="pager-buttons">
        <button
          type="button"
          className="secondary small"
          disabled={page <= 1}
          onClick={() => onChange(page - 1)}
        >
          {t?.('previous') ?? 'Previous'}
        </button>
        <span className="muted">
          {t?.('page') ?? 'Page'} {page} {ofWord} {pageCount}
        </span>
        <button
          type="button"
          className="secondary small"
          disabled={page >= pageCount}
          onClick={() => onChange(page + 1)}
        >
          {t?.('next') ?? 'Next'}
        </button>
      </div>
    </div>
  );
}

export function ConfirmButton({
  label,
  confirmLabel,
  onConfirm,
  tone = 'danger',
  t,
}: {
  label: string;
  confirmLabel: string;
  onConfirm: () => Promise<void>;
  tone?: 'danger' | 'primary';
  t?: (key: string) => string;
}) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const confirmRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (confirming) confirmRef.current?.focus();
  }, [confirming]);

  if (!confirming) {
    return (
      <button type="button" className={`ghost ${tone}`} onClick={() => setConfirming(true)}>
        {label}
      </button>
    );
  }

  return (
    <span className="confirm-wrap">
      <button
        ref={confirmRef}
        type="button"
        className={tone}
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            await onConfirm();
          } finally {
            setBusy(false);
            setConfirming(false);
          }
        }}
      >
        {confirmLabel}
      </button>
      <button
        type="button"
        className="secondary"
        disabled={busy}
        onClick={() => setConfirming(false)}
      >
        {t?.('cancel') ?? 'Cancel'}
      </button>
    </span>
  );
}

export function ColorPickerControl({
  id,
  value,
  onChange,
}: {
  id?: string;
  value: string;
  onChange: (next: string) => void;
}) {
  const isHex = value.startsWith('#');
  const mode = isHex ? 'HEX' : value;
  const hexValue = isHex ? value : '#00E5FF';

  return (
    <div className="stack">
      <select
        id={id}
        value={mode}
        onChange={(e) => {
          const next = e.target.value;
          onChange(next === 'HEX' ? hexValue : next);
        }}
      >
        {Object.keys(NAMED_COLORS).map((code) => (
          <option key={code} value={code}>
            {code}
          </option>
        ))}
        <option value="HEX">Custom HEX…</option>
      </select>
      {isHex && (
        <span className="inline">
          <input
            type="color"
            aria-label="Pick a color"
            value={/^#[0-9A-Fa-f]{6}$/.test(hexValue) ? hexValue.toLowerCase() : '#00e5ff'}
            onChange={(e) => onChange(e.target.value.toUpperCase())}
          />
          <input
            type="text"
            aria-label="HEX color"
            className="mono"
            maxLength={7}
            value={hexValue}
            onChange={(e) => onChange(e.target.value.toUpperCase())}
          />
        </span>
      )}
    </div>
  );
}

export function AccessoryControl({
  id,
  value,
  presets,
  onChange,
}: {
  id?: string;
  value: string;
  presets: string[];
  onChange: (next: string) => void;
}) {
  const isCustom = !presets.includes(value);
  const [customMode, setCustomMode] = useState(isCustom);

  useEffect(() => {
    setCustomMode(!presets.includes(value));
  }, [value, presets]);

  return (
    <div className="stack">
      <select
        id={id}
        value={customMode ? '__CUSTOM__' : value}
        onChange={(e) => {
          const next = e.target.value;
          if (next === '__CUSTOM__') {
            setCustomMode(true);
            if (presets.includes(value)) onChange('');
          } else {
            setCustomMode(false);
            onChange(next);
          }
        }}
      >
        {presets.map((code) => (
          <option key={code} value={code}>
            {ACCESSORY_LABELS[code] ?? code}
          </option>
        ))}
        <option value="__CUSTOM__">Custom code…</option>
      </select>
      {customMode && (
        <input
          type="text"
          className="mono"
          maxLength={50}
          placeholder="e.g. PIRATE_HAT"
          aria-label="Custom accessory code"
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
    </div>
  );
}

export function CopyButton({
  value,
  label,
  copiedLabel,
  onCopied,
  onError,
  t,
}: {
  value: string;
  label?: string;
  copiedLabel?: string;
  onCopied?: (message: string) => void;
  onError?: (message: string) => void;
  t?: (key: string) => string;
}) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);
  const copyText = label ?? t?.('copy') ?? 'Copy';
  const copiedText = copiedLabel ?? t?.('copied') ?? 'Copied';

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  async function handleCopy() {
    if (!window.navigator.clipboard?.writeText) {
      onError?.('Clipboard unavailable');
      return;
    }
    try {
      await window.navigator.clipboard.writeText(value);
      setCopied(true);
      onCopied?.(`${copiedText}: ${value}`);
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => setCopied(false), 1500);
    } catch {
      onError?.('Clipboard permission denied');
    }
  }

  return (
    <button
      type="button"
      className="copy-btn"
      title={`${copyText} ${value}`}
      aria-label={`${copyText} ${value}`}
      onClick={(e) => {
        e.stopPropagation();
        void handleCopy();
      }}
    >
      {copied ? <CheckIcon /> : <CopyIcon />}
      <span>{copied ? copiedText : copyText}</span>
    </button>
  );
}

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

export function Drawer({
  open,
  title,
  closeLabel,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  closeLabel: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const drawerRef = useRef<HTMLElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const previousFocusRef = useRef<Element | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    previousFocusRef.current = document.activeElement;
    document.body.classList.add('drawer-open');
    const rafId = window.requestAnimationFrame(() => {
      closeBtnRef.current?.focus();
    });

    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key === 'Tab' && drawerRef.current) {
        const focusables = [...drawerRef.current.querySelectorAll(FOCUSABLE_SELECTOR)].filter(
          (el): el is InstanceType<typeof window.HTMLElement> =>
            el instanceof window.HTMLElement && el.offsetParent !== null,
        );
        if (focusables.length === 0) return;
        const first = focusables[0]!;
        const last = focusables[focusables.length - 1]!;
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', onKey);
    return () => {
      window.cancelAnimationFrame(rafId);
      document.body.classList.remove('drawer-open');
      window.removeEventListener('keydown', onKey);
      if (previousFocusRef.current instanceof window.HTMLElement) {
        previousFocusRef.current.focus();
      }
    };
  }, [open]);

  if (!open) return null;

  return (
    <>
      <div className="drawer-backdrop" aria-hidden="true" onClick={onClose} />
      <aside
        ref={drawerRef}
        className="drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="drawer-title"
      >
        <header className="drawer-head">
          <h2 id="drawer-title">{title}</h2>
          <button
            ref={closeBtnRef}
            type="button"
            className="secondary small"
            aria-label={closeLabel}
            onClick={onClose}
          >
            {closeLabel}
          </button>
        </header>
        <div className="drawer-body">{children}</div>
      </aside>
    </>
  );
}
