import { useEffect, useRef, useState, type ReactNode } from 'react';

import { ACCESSORY_LABELS, NAMED_COLORS, TIER_LABELS, numberFormat } from '../i18n';
import type { HealthStatus, TabId } from '../types';

export function NavIcon({ tab }: { tab: TabId }) {
  const props = {
    viewBox: '0 0 20 20',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.6,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    className: 'nav-icon',
    'aria-hidden': true,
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
    'aria-hidden': true,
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

export function FishGlyph({ colorCode }: { colorCode: string }) {
  const fill = colorCode.startsWith('#') ? colorCode : (NAMED_COLORS[colorCode] ?? '#8E8E93');
  return (
    <svg width={18} height={14} viewBox="0 0 22 16" fill="none" aria-hidden="true">
      <path
        d="M19.5 8C17 4.2 12.6 3 9 4.8L3.5 1.8L5.4 8L3.5 14.2L9 11.2C12.6 13 17 11.8 19.5 8Z"
        fill={fill}
      />
      <circle cx={14.5} cy={7} r={1.2} fill="#FFFFFF" />
    </svg>
  );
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

export function ActivePill({ active }: { active: boolean }) {
  return (
    <span className={`pill-tag ${active ? 'is-good' : 'is-muted'}`}>
      <span className="dot" aria-hidden="true" />
      {active ? 'Active' : 'Inactive'}
    </span>
  );
}

export function WebhookStatusPill({ status }: { status: string }) {
  const map: Record<string, [string, string]> = {
    processed: ['is-good', 'Processed'],
    duplicate: ['is-muted', 'Duplicate'],
    received: ['is-warning', 'Pending'],
    failed: ['is-critical', 'Failed'],
  };
  const [cls, label] = map[status] ?? ['is-muted', status];
  return (
    <span className={`pill-tag ${cls}`}>
      <span className="dot" aria-hidden="true" />
      {label}
    </span>
  );
}

export function TierTag({ code }: { code: string | null }) {
  if (!code) return <span className="muted">No tier</span>;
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
}: {
  page: number;
  pageSize: number;
  total: number;
  pageCount: number;
  onChange: (next: number) => void;
}) {
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, total);
  return (
    <div className="pager">
      <span className="muted">
        {numberFormat.format(from)}–{numberFormat.format(to)} of {numberFormat.format(total)}
      </span>
      <div className="pager-buttons">
        <button
          type="button"
          className="secondary small"
          disabled={page <= 1}
          onClick={() => onChange(page - 1)}
        >
          Previous
        </button>
        <span className="muted">
          Page {page} of {pageCount}
        </span>
        <button
          type="button"
          className="secondary small"
          disabled={page >= pageCount}
          onClick={() => onChange(page + 1)}
        >
          Next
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
}: {
  label: string;
  confirmLabel: string;
  onConfirm: () => Promise<void>;
  tone?: 'danger' | 'primary';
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
        Cancel
      </button>
    </span>
  );
}

export function ColorPickerControl({
  value,
  onChange,
}: {
  value: string;
  onChange: (next: string) => void;
}) {
  const isHex = value.startsWith('#');
  const mode = isHex ? 'HEX' : value;
  const hexValue = isHex ? value : '#00E5FF';

  return (
    <div className="stack">
      <select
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
  value,
  presets,
  onChange,
}: {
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
  label = 'Copy',
  onCopied,
}: {
  value: string;
  label?: string;
  onCopied?: (message: string) => void;
}) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="copy-btn"
      title={`Copy ${value}`}
      onClick={(e) => {
        e.stopPropagation();
        void navigator.clipboard?.writeText(value).then(() => {
          setCopied(true);
          onCopied?.(`Copied ${value}`);
          window.setTimeout(() => setCopied(false), 1500);
        });
      }}
    >
      {copied ? 'Copied' : label}
    </button>
  );
}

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
  const closeBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    document.body.classList.add('drawer-open');
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.classList.remove('drawer-open');
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <>
      <div className="drawer-backdrop" onClick={onClose} />
      <aside className="drawer" role="dialog" aria-modal="true" aria-labelledby="drawer-title">
        <header className="drawer-head">
          <h2 id="drawer-title">{title}</h2>
          <button
            ref={closeBtnRef}
            type="button"
            className="secondary small"
            aria-label="Close panel"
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
