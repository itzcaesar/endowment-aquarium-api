import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';

import { buildQuery, type AdminClient } from '../api';
import { TIER_LABELS, dateTimeFormat, describeChanges, relativeTime } from '../i18n';
import type {
  AdminCatalog,
  AdminDonor,
  AdminFish,
  FishHistoryItem,
  Lang,
  Paginated,
} from '../types';
import {
  AccessoryControl,
  ActivePill,
  ColorPickerControl,
  ConfirmButton,
  CopyButton,
  DrawerSkeleton,
  TierTag,
} from './UiPrimitives';

export function FishEditorDrawer({
  client,
  catalog,
  fishId,
  lang = 'en',
  t,
  onSaved,
  onOpenDonor,
  onToast,
}: {
  client: AdminClient;
  catalog: AdminCatalog;
  fishId: string;
  lang?: Lang;
  t?: (key: string) => string;
  onSaved: () => void;
  onOpenDonor: (donorId: string) => void;
  onToast: (message: string, kind?: 'good' | 'critical') => void;
}) {
  const [fish, setFish] = useState<AdminFish | null>(null);
  const [history, setHistory] = useState<FishHistoryItem[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [displayName, setDisplayName] = useState('');
  const [speciesCode, setSpeciesCode] = useState('');
  const [tierCode, setTierCode] = useState('');
  const [colorCode, setColorCode] = useState('DEFAULT');
  const [accessoryCode, setAccessoryCode] = useState('NONE');
  const [hunger, setHunger] = useState(100);
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const reqSeqRef = useRef(0);

  const loadFish = useCallback(async () => {
    const seq = ++reqSeqRef.current;
    setLoadError(null);
    try {
      const [detail, hist] = await Promise.all([
        client.request<AdminFish>('GET', `/fish/${fishId}`),
        client.request<{ items: FishHistoryItem[] }>('GET', `/fish/${fishId}/history`),
      ]);
      if (seq !== reqSeqRef.current) return;
      setFish(detail);
      setHistory(hist.items);
      setDisplayName(detail.displayName ?? '');
      setSpeciesCode(detail.species.code);
      setTierCode(detail.tierCode);
      setColorCode(detail.colorCode);
      setAccessoryCode(detail.accessoryCode);
      setHunger(detail.hunger);
    } catch (err) {
      if (seq !== reqSeqRef.current) return;
      setLoadError(err instanceof Error ? err.message : 'Failed to load fish');
    }
  }, [client, fishId]);

  useEffect(() => {
    setFish(null);
    setHistory(null);
    setFormError('');
    void loadFish();
  }, [loadFish]);

  if (loadError) {
    return (
      <div className="error-state" role="alert">
        <p className="error">{loadError}</p>
        <button type="button" className="secondary small" onClick={() => void loadFish()}>
          {t?.('retry') ?? 'Retry'}
        </button>
      </div>
    );
  }
  if (!fish) return <DrawerSkeleton />;

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    if (!fish) return;
    setFormError('');
    const trimmedAcc = accessoryCode.trim();
    if (!trimmedAcc) {
      setFormError('Accessory code cannot be empty.');
      return;
    }
    const changes: Record<string, unknown> = {};
    const nextName = displayName.trim() || null;
    if (nextName !== (fish.displayName ?? null)) changes.displayName = nextName;
    if (speciesCode !== fish.species.code) changes.speciesCode = speciesCode;
    if (tierCode !== fish.tierCode) changes.tierCode = tierCode;
    if (colorCode !== fish.colorCode) changes.colorCode = colorCode;
    if (trimmedAcc !== fish.accessoryCode) changes.accessoryCode = trimmedAcc;
    if (hunger !== fish.hunger) changes.hunger = hunger;
    if (Object.keys(changes).length === 0) {
      setFormError('Nothing changed yet.');
      return;
    }
    if (reason.trim()) changes.reason = reason.trim();

    setSaving(true);
    try {
      await client.request('PATCH', `/fish/${fish.id}`, changes);
      onToast('Fish updated');
      setReason('');
      onSaved();
      await loadFish();
    } catch (err) {
      if ((err as { code?: string }).code !== 'UNAUTHORIZED') {
        setFormError(err instanceof Error ? err.message : 'Save failed');
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleQuickFeed() {
    if (!fish) return;
    setFormError('');
    setSaving(true);
    try {
      await client.request('PATCH', `/fish/${fish.id}`, {
        hunger: 100,
        reason: reason.trim() || 'Quick feed from ops dashboard',
      });
      onToast('Fish fed to 100%');
      onSaved();
      await loadFish();
    } catch (err) {
      if ((err as { code?: string }).code !== 'UNAUTHORIZED') {
        setFormError(err instanceof Error ? err.message : 'Feed failed');
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <form className="form" onSubmit={(e) => void handleSave(e)}>
        <div className="summary">
          <ActivePill active={fish.isActive} t={t} />
          <TierTag code={fish.tierCode} t={t} />
          <span className="muted mono">{fish.assetCode}</span>
        </div>

        <p className="muted">
          {t?.('drawerOwner') ?? 'Owner'}:{' '}
          {fish.donor.name ?? t?.('anonymousDonor') ?? 'Anonymous donor'}
          {fish.donor.nik ? (
            <>
              {' · '}
              <span className="mono">NIK {fish.donor.nik}</span>
              <CopyButton value={fish.donor.nik} t={t} onCopied={(m) => onToast(m)} />
            </>
          ) : (
            ''
          )}
          {fish.donor.email ? (
            <>
              {' · '}
              <span className="mono">{fish.donor.email}</span>
              <CopyButton value={fish.donor.email} t={t} onCopied={(m) => onToast(m)} />
            </>
          ) : (
            ''
          )}{' '}
          ·{' '}
          <button type="button" className="link" onClick={() => onOpenDonor(fish.donor.id)}>
            {t?.('drawerOpenDonor') ?? 'Open donor'}
          </button>{' '}
          · Slug <span className="mono">{fish.publicSlug}</span>
          <CopyButton value={fish.publicSlug} t={t} onCopied={(m) => onToast(m)} /> ·{' '}
          {t?.('colCreated') ?? 'Created'} {relativeTime(fish.createdAt, lang)} · {fish.source}
        </p>

        <div className="field">
          <label htmlFor="edit-fish-name">{t?.('drawerDisplayName') ?? 'Display name'}</label>
          <input
            id="edit-fish-name"
            type="text"
            maxLength={100}
            placeholder={fish.species.name}
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
          />
          <p className="hint">
            {t?.('drawerDisplayNameHint') ??
              'Shown as the fish label in Unity. Leave empty to use species name.'}
          </p>
        </div>

        <div className="two-col">
          <div className="field">
            <label htmlFor="edit-fish-species">{t?.('drawerSpecies') ?? 'Species'}</label>
            <select
              id="edit-fish-species"
              value={speciesCode}
              onChange={(e) => setSpeciesCode(e.target.value)}
            >
              {catalog.species.map((s) => (
                <option key={s.code} value={s.code}>
                  {s.name} ({TIER_LABELS[s.defaultTierCode] ?? s.defaultTierCode})
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="edit-fish-tier">{t?.('drawerTier') ?? 'Tier'}</label>
            <select
              id="edit-fish-tier"
              value={tierCode}
              onChange={(e) => setTierCode(e.target.value)}
            >
              {catalog.tiers.map((tier) => (
                <option key={tier.code} value={tier.code}>
                  {tier.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="two-col">
          <div className="field">
            <label htmlFor="edit-fish-color">{t?.('drawerColor') ?? 'Color'}</label>
            <ColorPickerControl id="edit-fish-color" value={colorCode} onChange={setColorCode} />
          </div>
          <div className="field">
            <label htmlFor="edit-fish-accessory">{t?.('drawerAccessory') ?? 'Accessory'}</label>
            <AccessoryControl
              id="edit-fish-accessory"
              value={accessoryCode}
              presets={catalog.accessoryCodes}
              onChange={setAccessoryCode}
            />
            <p className="hint">
              {t?.('drawerAccessoryHint') ?? 'Supports presets or any custom Unity accessory code.'}
            </p>
          </div>
        </div>

        <div className="field">
          <label htmlFor="edit-fish-hunger">
            {t?.('drawerHunger') ?? 'Hunger'} <output>{hunger}%</output>
          </label>
          <input
            id="edit-fish-hunger"
            type="range"
            min={0}
            max={100}
            step={5}
            value={hunger}
            onChange={(e) => setHunger(Number(e.target.value))}
          />
          <p className="hint">
            {t?.('drawerHungerHint') ??
              'Changing hunger restarts decay now and starts the 4-hour feed cooldown.'}
          </p>
        </div>

        <div className="field">
          <label htmlFor="edit-fish-reason">{t?.('drawerReason') ?? 'Reason'}</label>
          <textarea
            id="edit-fish-reason"
            rows={2}
            maxLength={500}
            placeholder={
              t?.('drawerReasonHint') ?? 'Why are you making this change? (saved in the audit log)'
            }
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </div>

        {formError && (
          <p className="error" role="alert">
            {formError}
          </p>
        )}

        <div className="actions">
          <button type="submit" disabled={saving}>
            {saving
              ? (t?.('drawerSaving') ?? 'Saving…')
              : (t?.('drawerSaveChanges') ?? 'Save changes')}
          </button>
          <button
            type="button"
            className="ghost primary"
            disabled={saving || !fish.isActive || fish.hunger === 100}
            onClick={() => void handleQuickFeed()}
          >
            {t?.('drawerFeedNow') ?? 'Feed now (100%)'}
          </button>
          <ConfirmButton
            label={
              fish.isActive
                ? (t?.('drawerDeactivateFish') ?? 'Deactivate fish')
                : (t?.('drawerReactivateFish') ?? 'Reactivate fish')
            }
            confirmLabel={
              fish.isActive
                ? (t?.('drawerConfirmDeactivateFish') ?? 'Yes, deactivate')
                : (t?.('drawerConfirmReactivateFish') ?? 'Yes, reactivate')
            }
            t={t}
            tone={fish.isActive ? 'danger' : 'primary'}
            onConfirm={async () => {
              try {
                await client.request('PATCH', `/fish/${fish.id}`, {
                  isActive: !fish.isActive,
                  reason: reason.trim() || undefined,
                });
                onToast(fish.isActive ? 'Fish deactivated' : 'Fish reactivated');
                onSaved();
                await loadFish();
              } catch (err) {
                setFormError(err instanceof Error ? err.message : 'Action failed');
              }
            }}
          />
        </div>
      </form>

      <section className="section history">
        <h3>{t?.('drawerHistory') ?? 'History'}</h3>
        {!history ? (
          <p className="muted">{t?.('drawerLoadingHistory') ?? 'Loading history…'}</p>
        ) : history.length === 0 ? (
          <p className="muted">{t?.('drawerNoHistory') ?? 'No history yet.'}</p>
        ) : (
          <ol className="timeline">
            {history.map((item, idx) => (
              <li key={`${item.at}-${idx}`} className={item.kind === 'admin' ? 'is-admin' : ''}>
                <div className="timeline-head">
                  <strong className="mono">{item.type}</strong>
                  <span className="muted" title={dateTimeFormat.format(new Date(item.at))}>
                    {relativeTime(item.at, lang)}
                  </span>
                </div>
                <div className="muted">
                  {item.kind === 'admin'
                    ? `Admin · ${describeChanges(item.details)}`
                    : describeChanges(item.details)}
                </div>
                {item.reason && (
                  <div className="muted">
                    {t?.('drawerReason') ?? 'Reason'}: {item.reason}
                  </div>
                )}
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}

export function FishCreatorDrawer({
  client,
  catalog,
  presetDonor,
  t,
  onCreated,
  onToast,
}: {
  client: AdminClient;
  catalog: AdminCatalog;
  presetDonor: {
    id: string;
    name: string | null;
    nik: string | null;
    publicSlug?: string | null;
  } | null;
  t?: (key: string) => string;
  onCreated: (fishId: string) => void;
  onToast: (message: string, kind?: 'good' | 'critical') => void;
}) {
  const activeSpecies = catalog.species.filter((s) => s.active);
  const [donor, setDonor] = useState(presetDonor);
  const [donorQuery, setDonorQuery] = useState('');
  const [donorResults, setDonorResults] = useState<AdminDonor[]>([]);
  const [speciesCode, setSpeciesCode] = useState(activeSpecies[0]?.code ?? '');
  const [tierCode, setTierCode] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [colorCode, setColorCode] = useState('DEFAULT');
  const [accessoryCode, setAccessoryCode] = useState('NONE');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const term = donorQuery.trim();
    if (term.length < 2) {
      setDonorResults([]);
      return;
    }
    let cancelled = false;
    const handle = setTimeout(async () => {
      try {
        const res = await client.request<Paginated<AdminDonor>>(
          'GET',
          `/donors${buildQuery({ search: term, pageSize: 8 })}`,
        );
        if (!cancelled) setDonorResults(res.items);
      } catch {
        if (!cancelled) setDonorResults([]);
      }
    }, 240);
    return () => {
      cancelled = true;
      clearTimeout(handle);
    };
  }, [client, donorQuery]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (!donor) {
      setError('Choose a donor first.');
      return;
    }
    const trimmedAcc = accessoryCode.trim();
    if (!trimmedAcc) {
      setError('Accessory code cannot be empty.');
      return;
    }
    setSaving(true);
    try {
      const created = await client.request<AdminFish>('POST', '/fish', {
        donorId: donor.id,
        speciesCode,
        tierCode: tierCode || undefined,
        displayName: displayName.trim() || undefined,
        colorCode,
        accessoryCode: trimmedAcc,
        reason: reason.trim() || undefined,
      });
      onToast('Fish created');
      onCreated(created.id);
    } catch (err) {
      if ((err as { code?: string }).code !== 'UNAUTHORIZED') {
        setError(err instanceof Error ? err.message : 'Create failed');
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="form" onSubmit={(e) => void handleSubmit(e)}>
      {!presetDonor && (
        <>
          <div className="field">
            <label htmlFor="new-fish-donor">Donor</label>
            <input
              id="new-fish-donor"
              type="search"
              placeholder="Search donor by name, slug or NIK"
              autoComplete="off"
              value={donorQuery}
              onChange={(e) => setDonorQuery(e.target.value)}
            />
          </div>
          {donorResults.length > 0 && (
            <ul className="picker" role="listbox" aria-label="Donors">
              {donorResults.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    className="ghost picker-item"
                    role="option"
                    aria-selected={donor?.id === item.id}
                    onClick={() => {
                      setDonor(item);
                      setDonorQuery('');
                      setDonorResults([]);
                    }}
                  >
                    <strong>{item.name ?? 'Anonymous donor'}</strong>
                    <span className="muted mono"> {item.nik ?? item.publicSlug ?? ''}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      <div className="chosen">
        {donor ? (
          <span className="pill-tag is-good">
            <span className="dot" aria-hidden="true" />
            {donor.name ?? 'Anonymous donor'} ·{' '}
            {donor.nik ?? donor.publicSlug ?? donor.id.slice(0, 8)}
          </span>
        ) : (
          <span className="muted">No donor selected yet.</span>
        )}
      </div>

      <div className="two-col">
        <div className="field">
          <label htmlFor="new-fish-species">{t?.('drawerSpecies') ?? 'Species'}</label>
          <select
            id="new-fish-species"
            value={speciesCode}
            onChange={(e) => setSpeciesCode(e.target.value)}
          >
            {activeSpecies.map((s) => (
              <option key={s.code} value={s.code}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="new-fish-tier">{t?.('drawerTier') ?? 'Tier'}</label>
          <select id="new-fish-tier" value={tierCode} onChange={(e) => setTierCode(e.target.value)}>
            <option value="">Species default</option>
            {catalog.tiers.map((tier) => (
              <option key={tier.code} value={tier.code}>
                {tier.name}
              </option>
            ))}
          </select>
          <p className="hint">Defaults to the species tier.</p>
        </div>
      </div>

      <div className="field">
        <label htmlFor="new-fish-name">{t?.('drawerDisplayName') ?? 'Display name'}</label>
        <input
          id="new-fish-name"
          type="text"
          maxLength={100}
          placeholder="Optional label"
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
        />
      </div>

      <div className="two-col">
        <div className="field">
          <label htmlFor="new-fish-color">{t?.('drawerColor') ?? 'Color'}</label>
          <ColorPickerControl id="new-fish-color" value={colorCode} onChange={setColorCode} />
        </div>
        <div className="field">
          <label htmlFor="new-fish-accessory">{t?.('drawerAccessory') ?? 'Accessory'}</label>
          <AccessoryControl
            id="new-fish-accessory"
            value={accessoryCode}
            presets={catalog.accessoryCodes}
            onChange={setAccessoryCode}
          />
        </div>
      </div>

      <div className="field">
        <label htmlFor="new-fish-reason">{t?.('drawerReason') ?? 'Reason'}</label>
        <textarea
          id="new-fish-reason"
          rows={2}
          maxLength={500}
          placeholder="e.g. event reward, manual correction"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
      </div>

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      <div className="actions">
        <button type="submit" disabled={saving}>
          {saving ? (t?.('drawerSaving') ?? 'Saving…') : (t?.('drawerCreateFish') ?? 'Create fish')}
        </button>
      </div>
    </form>
  );
}
