import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';

import type { AdminClient } from '../api';
import {
  ACCESSORY_LABELS,
  dateTimeFormat,
  numberFormat,
  relativeTime,
  rupiahFormat,
} from '../i18n';
import type { AdminCatalog, AdminDonorDetail, Lang } from '../types';
import {
  ActivePill,
  ConfirmButton,
  CopyButton,
  DrawerSkeleton,
  HungerMeter,
  IosSwitch,
  TierTag,
} from './UiPrimitives';

export function SyncNikDrawer({
  client,
  t,
  onSynced,
  onToast,
}: {
  client: AdminClient;
  t?: (key: string) => string;
  onSynced: (donorId: string) => void;
  onToast: (message: string, kind?: 'good' | 'critical') => void;
}) {
  const [nik, setNik] = useState('');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const digitCount = nik.replace(/\D/g, '').length;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    const trimmed = nik.trim();
    if (!/^\d{16}$/.test(trimmed)) {
      setError('NIK must be exactly 16 digits.');
      return;
    }
    setSaving(true);
    try {
      const synced = await client.request<AdminDonorDetail>('POST', '/donors/sync-nik', {
        nik: trimmed,
        reason: reason.trim() || undefined,
      });
      onToast('Donor synced from Endowment');
      onSynced(synced.id);
    } catch (err) {
      if ((err as { code?: string }).code !== 'UNAUTHORIZED') {
        setError(err instanceof Error ? err.message : 'Sync failed');
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="form" onSubmit={(e) => void handleSubmit(e)}>
      <p className="muted">
        Queries the Endowment API for this NIK, caches or updates the donor, adjusts their tier fish
        and points, then opens their profile.
      </p>
      <div className="field">
        <label htmlFor="sync-nik-input">Donor NIK (16 digits)</label>
        <input
          id="sync-nik-input"
          type="text"
          inputMode="numeric"
          maxLength={16}
          className="mono"
          placeholder="3273011508720001"
          required
          value={nik}
          onChange={(e) => {
            setNik(e.target.value.replace(/\D/g, '').slice(0, 16));
            if (error) setError('');
          }}
        />
        <p className="hint mono">{digitCount}/16 digits</p>
      </div>
      <div className="field">
        <label htmlFor="sync-nik-reason">{t?.('drawerReason') ?? 'Reason'}</label>
        <input
          id="sync-nik-reason"
          type="text"
          maxLength={500}
          placeholder={t?.('bulkReasonPlaceholder') ?? 'Optional audit reason'}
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
          {saving
            ? (t?.('drawerSyncing') ?? 'Syncing…')
            : (t?.('drawerLookupSync') ?? 'Lookup & sync donor')}
        </button>
      </div>
    </form>
  );
}

export function DonorDetailDrawer({
  client,
  catalog,
  donorId,
  lang = 'en',
  t,
  onSaved,
  onOpenFish,
  onAddFish,
  onToast,
}: {
  client: AdminClient;
  catalog: AdminCatalog;
  donorId: string;
  lang?: Lang;
  t?: (key: string) => string;
  onSaved: () => void;
  onOpenFish: (fishId: string) => void;
  onAddFish: (donor: {
    id: string;
    name: string | null;
    nik: string | null;
    publicSlug: string | null;
  }) => void;
  onToast: (message: string, kind?: 'good' | 'critical') => void;
}) {
  const [donor, setDonor] = useState<AdminDonorDetail | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [resyncError, setResyncError] = useState('');

  // Profile form
  const [displayName, setDisplayName] = useState('');
  const [showPublicly, setShowPublicly] = useState(false);
  const [profileReason, setProfileReason] = useState('');
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileError, setProfileError] = useState('');

  // Inventory form
  const [deltaStr, setDeltaStr] = useState('0');
  const [checkedAccs, setCheckedAccs] = useState<string[]>([]);
  const [extraCodes, setExtraCodes] = useState<string[]>([]);
  const [customAccInput, setCustomAccInput] = useState('');
  const [invReason, setInvReason] = useState('');
  const [invSaving, setInvSaving] = useState(false);
  const [invError, setInvError] = useState('');
  const reqSeqRef = useRef(0);

  const loadDonor = useCallback(async () => {
    const seq = ++reqSeqRef.current;
    setLoadError(null);
    try {
      const detail = await client.request<AdminDonorDetail>('GET', `/donors/${donorId}`);
      if (seq !== reqSeqRef.current) return;
      setDonor(detail);
      setDisplayName(detail.name ?? '');
      setShowPublicly(detail.showNamePublicly);
      setDeltaStr('0');
      setCheckedAccs(detail.inventory.ownedAccessories);
      setExtraCodes([]);
    } catch (err) {
      if (seq !== reqSeqRef.current) return;
      setLoadError(err instanceof Error ? err.message : 'Failed to load donor');
    }
  }, [client, donorId]);

  useEffect(() => {
    setDonor(null);
    setProfileError('');
    setInvError('');
    setResyncError('');
    void loadDonor();
  }, [loadDonor]);

  if (loadError) {
    return (
      <div className="error-state" role="alert">
        <p className="error">{loadError}</p>
        <button type="button" className="secondary small" onClick={() => void loadDonor()}>
          Retry
        </button>
      </div>
    );
  }
  if (!donor) return <DrawerSkeleton />;

  const presetOwnable = catalog.accessoryCodes.filter((c) => c !== 'NONE');
  const allAccessories = [
    ...new Set([...presetOwnable, ...donor.inventory.ownedAccessories, ...extraCodes]),
  ];
  const deltaNum = Number(deltaStr) || 0;
  const previewPoints = donor.inventory.points + deltaNum;

  async function handleProfileSave(e: FormEvent) {
    e.preventDefault();
    if (!donor) return;
    setProfileError('');
    const changes: Record<string, unknown> = {};
    if (displayName.trim() !== (donor.name ?? '')) changes.displayName = displayName.trim();
    if (showPublicly !== donor.showNamePublicly) changes.showNamePublicly = showPublicly;
    if (Object.keys(changes).length === 0) {
      setProfileError('Nothing changed yet.');
      return;
    }
    if (profileReason.trim()) changes.reason = profileReason.trim();
    setProfileSaving(true);
    try {
      await client.request('PATCH', `/donors/${donor.id}`, changes);
      onToast('Donor updated');
      setProfileReason('');
      onSaved();
      await loadDonor();
    } catch (err) {
      if ((err as { code?: string }).code !== 'UNAUTHORIZED') {
        setProfileError(err instanceof Error ? err.message : 'Update failed');
      }
    } finally {
      setProfileSaving(false);
    }
  }

  function addCustomCode() {
    const code = customAccInput.trim();
    if (!code || code === 'NONE') return;
    setExtraCodes((prev) => (prev.includes(code) ? prev : [...prev, code]));
    setCheckedAccs((prev) => (prev.includes(code) ? prev : [...prev, code]));
    setCustomAccInput('');
  }

  async function handleInventorySave(e: FormEvent) {
    e.preventDefault();
    if (!donor) return;
    setInvError('');
    if (previewPoints < 0) {
      setInvError('Point balance cannot drop below zero.');
      return;
    }

    let nextChecked = checkedAccs;
    const pendingCustom = customAccInput.trim();
    if (pendingCustom && pendingCustom !== 'NONE') {
      if (!extraCodes.includes(pendingCustom)) setExtraCodes((prev) => [...prev, pendingCustom]);
      if (!nextChecked.includes(pendingCustom)) nextChecked = [...nextChecked, pendingCustom];
      setCheckedAccs(nextChecked);
      setCustomAccInput('');
    }

    const grant = nextChecked.filter((c) => !donor.inventory.ownedAccessories.includes(c));
    const revoke = donor.inventory.ownedAccessories.filter((c) => !nextChecked.includes(c));
    if (!deltaNum && grant.length === 0 && revoke.length === 0) {
      setInvError('Nothing changed yet.');
      return;
    }
    setInvSaving(true);
    try {
      await client.request('PATCH', `/donors/${donor.id}/inventory`, {
        pointsDelta: deltaNum || undefined,
        grantAccessories: grant.length ? grant : undefined,
        revokeAccessories: revoke.length ? revoke : undefined,
        reason: invReason.trim() || undefined,
      });
      onToast('Inventory updated');
      setInvReason('');
      onSaved();
      await loadDonor();
    } catch (err) {
      if ((err as { code?: string }).code !== 'UNAUTHORIZED') {
        setInvError(err instanceof Error ? err.message : 'Inventory update failed');
      }
    } finally {
      setInvSaving(false);
    }
  }

  return (
    <div>
      <section className="section">
        <div className="summary">
          <TierTag code={donor.tierCode} />
          <span className="mono">
            {donor.nik ?? 'No NIK (webhook donor)'}
            {donor.nik && <CopyButton value={donor.nik} onCopied={(m) => onToast(m)} />}
          </span>
          {donor.email && (
            <span className="mono muted">
              {donor.email}
              <CopyButton value={donor.email} onCopied={(m) => onToast(m)} />
            </span>
          )}
          {donor.externalId && <span className="mono muted">{donor.externalId}</span>}
          {donor.aquarium && (
            <span className="muted mono">
              {donor.aquarium.publicSlug}
              <CopyButton value={donor.aquarium.publicSlug} onCopied={(m) => onToast(m)} />
            </span>
          )}
        </div>

        <div className="mini-stats">
          <div>
            <span className="muted">{t?.('colTotalDonation') ?? 'Total donation'}</span>
            <strong>{rupiahFormat.format(donor.totalDonation)}</strong>
          </div>
          <div>
            <span className="muted">{t?.('colLastSynced') ?? 'Last synced'}</span>
            <strong>{relativeTime(donor.lastSyncedAt, lang)}</strong>
          </div>
          <div>
            <span className="muted">{t?.('colCreated') ?? 'Created'}</span>
            <strong>{relativeTime(donor.createdAt, lang)}</strong>
          </div>
        </div>

        {donor.canResync && (
          <div className="actions">
            <ConfirmButton
              label={t?.('drawerResync') ?? 'Re-sync from Endowment'}
              confirmLabel={t?.('drawerResyncConfirm') ?? 'Yes, fetch latest data'}
              t={t}
              tone="primary"
              onConfirm={async () => {
                setResyncError('');
                try {
                  await client.request('POST', `/donors/${donor.id}/resync`, {});
                  onToast('Donor re-synced from Endowment');
                  onSaved();
                  await loadDonor();
                } catch (err) {
                  setResyncError(err instanceof Error ? err.message : 'Re-sync failed');
                }
              }}
            />
            <span className="hint">
              {t?.('drawerResyncHint') ?? 'Refreshes name, total, tier, fish and points.'}
            </span>
          </div>
        )}
        {resyncError && (
          <p className="error" role="alert">
            {resyncError}
          </p>
        )}
      </section>

      <form className="form section" onSubmit={(e) => void handleProfileSave(e)}>
        <h3>{t?.('drawerProfile') ?? 'Profile'}</h3>
        <div className="field">
          <label htmlFor="donor-display-name">{t?.('drawerDisplayName') ?? 'Display name'}</label>
          <input
            id="donor-display-name"
            type="text"
            maxLength={150}
            required
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
          />
          {donor.source === 'nik' && (
            <p className="hint">A re-sync from Endowment overwrites this with the official name.</p>
          )}
        </div>
        <IosSwitch
          checked={showPublicly}
          label="Show name publicly in Big Aquarium"
          onChange={setShowPublicly}
        />
        <div className="field">
          <label htmlFor="donor-profile-reason">Reason</label>
          <input
            id="donor-profile-reason"
            type="text"
            maxLength={500}
            placeholder="Reason (optional)"
            value={profileReason}
            onChange={(e) => setProfileReason(e.target.value)}
          />
        </div>
        {profileError && (
          <p className="error" role="alert">
            {profileError}
          </p>
        )}
        <div className="actions">
          <button type="submit" disabled={profileSaving}>
            {profileSaving
              ? (t?.('drawerSaving') ?? 'Saving…')
              : (t?.('drawerSaveProfile') ?? 'Save profile')}
          </button>
        </div>
      </form>

      <form className="form section" onSubmit={(e) => void handleInventorySave(e)}>
        <h3>{t?.('drawerInventory') ?? 'Inventory'}</h3>
        <div className="mini-stats">
          <div>
            <span className="muted">{t?.('colPoints') ?? 'Points'}</span>
            <strong>{numberFormat.format(donor.inventory.points)}</strong>
          </div>
          <div>
            <span className="muted">Accessories owned</span>
            <strong>{donor.inventory.ownedAccessories.length}</strong>
          </div>
        </div>

        <div className="field">
          <label htmlFor="donor-points-delta">Adjust points by</label>
          <input
            id="donor-points-delta"
            type="number"
            step={1}
            inputMode="numeric"
            value={deltaStr}
            onChange={(e) => setDeltaStr(e.target.value)}
          />
          <p className="hint">Negative values deduct points. Balance cannot drop below zero.</p>
        </div>
        <output className={previewPoints < 0 ? 'error' : 'muted'}>
          New balance: {numberFormat.format(previewPoints)}
          {previewPoints < 0 ? ' (not allowed)' : ''}
        </output>

        <fieldset className="checks">
          <legend>Owned accessories</legend>
          {allAccessories.map((code) => (
            <IosSwitch
              key={code}
              checked={checkedAccs.includes(code)}
              label={ACCESSORY_LABELS[code] ?? code}
              onChange={(checked) =>
                setCheckedAccs((prev) =>
                  checked ? [...prev, code] : prev.filter((item) => item !== code),
                )
              }
            />
          ))}
        </fieldset>

        <div className="inline">
          <input
            type="text"
            className="mono"
            maxLength={50}
            aria-label="Custom accessory code"
            placeholder="Grant custom code, e.g. PIRATE_HAT"
            value={customAccInput}
            onChange={(e) => setCustomAccInput(e.target.value)}
          />
          <button type="button" className="ghost small" onClick={addCustomCode}>
            Add code
          </button>
        </div>

        <div className="field">
          <label htmlFor="donor-inv-reason">Reason</label>
          <input
            id="donor-inv-reason"
            type="text"
            maxLength={500}
            placeholder="Reason (optional)"
            value={invReason}
            onChange={(e) => setInvReason(e.target.value)}
          />
        </div>
        {invError && (
          <p className="error" role="alert">
            {invError}
          </p>
        )}
        <div className="actions">
          <button type="submit" disabled={invSaving || previewPoints < 0}>
            {invSaving
              ? (t?.('drawerSaving') ?? 'Saving…')
              : (t?.('drawerSaveInventory') ?? 'Save inventory')}
          </button>
        </div>
      </form>

      <section className="section">
        <header className="card-head">
          <h3>
            {t?.('tabFish') ?? 'Fish'} ({donor.fish.length})
          </h3>
          <button
            type="button"
            className="small"
            onClick={() =>
              onAddFish({
                id: donor.id,
                name: donor.name,
                nik: donor.nik,
                publicSlug: donor.aquarium?.publicSlug ?? null,
              })
            }
          >
            {t?.('drawerAddFish') ?? 'Add fish'}
          </button>
        </header>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">Fish</th>
                <th scope="col">Tier</th>
                <th scope="col">Hunger</th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              {donor.fish.length === 0 ? (
                <tr>
                  <td colSpan={4} className="empty">
                    This donor has no fish yet.
                  </td>
                </tr>
              ) : (
                donor.fish.map((fish) => (
                  <tr
                    key={fish.id}
                    className="clickable"
                    tabIndex={0}
                    onClick={() => {
                      if (window.getSelection()?.toString().trim()) return;
                      onOpenFish(fish.id);
                    }}
                    onKeyDown={(e) => {
                      if (e.target !== e.currentTarget) return;
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onOpenFish(fish.id);
                      }
                    }}
                  >
                    <td>{fish.displayName ?? fish.species.name}</td>
                    <td>
                      <TierTag code={fish.tierCode} />
                    </td>
                    <td>
                      <HungerMeter value={fish.hunger} />
                    </td>
                    <td>
                      <ActivePill active={fish.isActive} />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="section">
        <h3>Donations from webhooks</h3>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">Date</th>
                <th scope="col">Status</th>
                <th scope="col" className="num">
                  Amount
                </th>
              </tr>
            </thead>
            <tbody>
              {donor.donations.length === 0 ? (
                <tr>
                  <td colSpan={3} className="empty">
                    {donor.source === 'nik'
                      ? 'NIK donors get their total from Endowment lookup instead.'
                      : 'No donations recorded.'}
                  </td>
                </tr>
              ) : (
                donor.donations.map((d) => (
                  <tr key={d.id}>
                    <td>{dateTimeFormat.format(new Date(d.donatedAt))}</td>
                    <td>{d.status}</td>
                    <td className="num">{rupiahFormat.format(d.amount)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
