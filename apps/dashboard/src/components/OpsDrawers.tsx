import { useState, type FormEvent } from 'react';

import type { AdminClient } from '../api';
import {
  ACCESSORY_LABELS,
  dateTimeFormat,
  numberFormat,
  relativeTime,
  rupiahFormat,
} from '../i18n';
import type { AdminCatalog, DashboardStatsResponse, Lang, LiveEventEntry } from '../types';
import {
  ActivePill,
  AppleEmoji,
  ColorDot,
  TierTag,
  accessoryEmojiCode,
  speciesEmojiCode,
} from './UiPrimitives';

export function CatalogDrawer({ catalog }: { catalog: AdminCatalog }) {
  const prices = catalog.accessoryPrices ?? { TELU_CAP: 100, GRADUATION_HAT: 250 };
  const minCustomCost = catalog.minCustomAccessoryCost ?? 1;

  return (
    <div>
      <section className="section">
        <h3>Endowment tier thresholds</h3>
        <p className="muted" style={{ marginBottom: '10px' }}>
          Tier assignment is calculated from cumulative confirmed IDR donations.
        </p>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">Tier</th>
                <th scope="col" className="num">
                  Minimum (IDR)
                </th>
                <th scope="col" className="num">
                  Maximum (IDR)
                </th>
              </tr>
            </thead>
            <tbody>
              {catalog.tiers.map((tier) => (
                <tr key={tier.code}>
                  <td>
                    <TierTag code={tier.code} />
                  </td>
                  <td className="num">{rupiahFormat.format(tier.minAmount)}</td>
                  <td className="num">
                    {tier.maxAmount !== null ? rupiahFormat.format(tier.maxAmount) : 'No limit'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="section">
        <h3>Fish species &amp; Unity assets</h3>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">Species</th>
                <th scope="col">Default tier</th>
                <th scope="col">Asset code</th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              {catalog.species.map((sp) => (
                <tr key={sp.code}>
                  <td>
                    <span className="pill">
                      <AppleEmoji code={speciesEmojiCode(sp.code)} size={16} />
                      <strong>{sp.name}</strong>
                    </span>
                    <div className="muted mono">{sp.code}</div>
                  </td>
                  <td>
                    <TierTag code={sp.defaultTierCode} />
                  </td>
                  <td className="mono">{sp.assetCode}</td>
                  <td>
                    <ActivePill active={sp.active} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="section">
        <h3>Named colors &amp; accessory pricing</h3>
        <div className="summary" style={{ marginBottom: '12px' }}>
          {catalog.colorCodes.map((color) => (
            <span key={color} className="pill mono">
              <ColorDot colorCode={color} />
              <span>{color}</span>
            </span>
          ))}
        </div>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">Accessory code</th>
                <th scope="col" className="num">
                  Point price
                </th>
              </tr>
            </thead>
            <tbody>
              {catalog.accessoryCodes
                .filter((code) => code !== 'NONE')
                .map((code) => (
                  <tr key={code}>
                    <td className="mono">
                      <span className="pill">
                        {accessoryEmojiCode(code) && (
                          <AppleEmoji code={accessoryEmojiCode(code)!} size={15} />
                        )}
                        <span>{ACCESSORY_LABELS[code] ?? code}</span>
                      </span>
                    </td>
                    <td className="num">
                      {prices[code] !== undefined
                        ? `${numberFormat.format(prices[code])} pts`
                        : `${minCustomCost}+ pts`}
                    </td>
                  </tr>
                ))}
              <tr>
                <td className="muted">Custom Unity accessories</td>
                <td className="num">{minCustomCost}+ pts minimum</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

export function LiveFeedDrawer({
  liveEvents,
  recentEvents,
  lang,
  onClear,
  onNavigateToSlug,
}: {
  liveEvents: LiveEventEntry[];
  recentEvents: NonNullable<DashboardStatsResponse['stats']>['recentEvents'];
  lang: Lang;
  onClear: () => void;
  onNavigateToSlug: (publicSlug: string) => void;
}) {
  return (
    <div>
      <section className="section">
        <header className="card-head" style={{ marginBottom: '10px' }}>
          <div>
            <h3>Real-time SSE stream</h3>
            <p className="muted">Events pushed live while this tab is open.</p>
          </div>
          {liveEvents.length > 0 && (
            <button type="button" className="ghost small" onClick={onClear}>
              Clear
            </button>
          )}
        </header>
        {liveEvents.length === 0 ? (
          <p className="empty">
            Connected to SSE stream. Waiting for live events (feeds, customizations, NIK logins,
            webhooks)…
          </p>
        ) : (
          <ul className="live-feed-list">
            {liveEvents.map((ev) => (
              <li key={ev.id} className={`live-feed-item is-${ev.kind}`}>
                <div className="live-feed-head">
                  <strong className="mono">{ev.type}</strong>
                  <span className="muted" title={dateTimeFormat.format(new Date(ev.at))}>
                    {relativeTime(ev.at, lang)}
                  </span>
                </div>
                {ev.reason && <span className="muted">{ev.reason}</span>}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="section">
        <h3>Latest persisted game events</h3>
        {recentEvents.length === 0 ? (
          <p className="empty">No game events recorded yet.</p>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th scope="col">When</th>
                  <th scope="col">Event</th>
                  <th scope="col">Tier</th>
                  <th scope="col">Aquarium</th>
                </tr>
              </thead>
              <tbody>
                {recentEvents.map((ev) => (
                  <tr key={ev.id}>
                    <td>{relativeTime(ev.createdAt, lang)}</td>
                    <td className="mono">{ev.eventType}</td>
                    <td>{ev.tierCode ? <TierTag code={ev.tierCode} /> : '—'}</td>
                    <td>
                      <button
                        type="button"
                        className="link mono"
                        onClick={() => onNavigateToSlug(ev.publicSlug)}
                      >
                        {ev.publicSlug}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

type ScenarioType =
  | 'donation_confirmed'
  | 'tier_upgrade'
  | 'donation_refunded'
  | 'below_min_tier'
  | 'invalid_signature';

export function MockSimulatorDrawer({
  client,
  onSimulated,
  onToast,
}: {
  client: AdminClient;
  onSimulated: () => void;
  onToast: (message: string, kind?: 'good' | 'critical') => void;
}) {
  const [scenario, setScenario] = useState<ScenarioType>('donation_confirmed');
  const [donorName, setDonorName] = useState('Simulasi Donatur Tel-U');
  const [donorExternalId, setDonorExternalId] = useState('');
  const [donationId, setDonationId] = useState('');
  const [amount, setAmount] = useState('1000000');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<unknown>(null);

  function handleScenarioChange(next: ScenarioType) {
    setScenario(next);
    if (next === 'donation_confirmed') setAmount('1000000');
    else if (next === 'tier_upgrade') setAmount('6000000');
    else if (next === 'below_min_tier') setAmount('10000');
    else if (next === 'donation_refunded') setAmount('1000000');
    else if (next === 'invalid_signature') setAmount('1000000');
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const parsedAmount = Number(amount);
      const body: Record<string, unknown> = {
        scenario,
        ...(donorName.trim() ? { donorName: donorName.trim() } : {}),
        ...(donorExternalId.trim() ? { donorExternalId: donorExternalId.trim() } : {}),
        ...(donationId.trim() ? { donationId: donationId.trim() } : {}),
        ...(Number.isInteger(parsedAmount) && parsedAmount >= 1_000
          ? { amount: parsedAmount }
          : {}),
      };
      const res = await client.request<Record<string, unknown>>('POST', '/mock/simulate', body);
      setResult(res);
      onToast(
        scenario === 'invalid_signature' || scenario === 'below_min_tier'
          ? `Simulated failure scenario: ${scenario}`
          : `Simulated ${scenario}`,
        scenario === 'invalid_signature' || scenario === 'below_min_tier' ? 'critical' : 'good',
      );
      onSimulated();
    } catch (err) {
      if ((err as { code?: string }).code !== 'UNAUTHORIZED') {
        setError(err instanceof Error ? err.message : 'Simulation failed');
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <form className="form" onSubmit={(e) => void handleSubmit(e)}>
        <p className="muted">
          Dispatches signed events through the internal Mock Endowment service to test live
          webhooks, SSE alerts, tier upgrades, and failure handling.
        </p>

        <div className="field">
          <label htmlFor="sim-scenario">Scenario</label>
          <select
            id="sim-scenario"
            value={scenario}
            onChange={(e) => handleScenarioChange(e.target.value as ScenarioType)}
          >
            <option value="donation_confirmed">Confirmed donation webhook (202)</option>
            <option value="tier_upgrade">Repeat donation tier upgrade (Rp 6M+)</option>
            <option value="donation_refunded">Refund donation webhook</option>
            <option value="below_min_tier">Below-min tier failure (422 replayable row)</option>
            <option value="invalid_signature">Invalid HMAC signature alert (401 SSE alert)</option>
          </select>
        </div>

        <div className="two-col">
          <div className="field">
            <label htmlFor="sim-amount">Amount (IDR)</label>
            <input
              id="sim-amount"
              type="number"
              min={1000}
              step={1000}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="sim-donor-name">Donor name</label>
            <input
              id="sim-donor-name"
              type="text"
              maxLength={150}
              value={donorName}
              onChange={(e) => setDonorName(e.target.value)}
            />
          </div>
        </div>

        <div className="two-col">
          <div className="field">
            <label htmlFor="sim-ext-id">Donor external ID (optional)</label>
            <input
              id="sim-ext-id"
              type="text"
              className="mono"
              placeholder="Auto-generated if blank"
              value={donorExternalId}
              onChange={(e) => setDonorExternalId(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="sim-don-id">Donation ID (optional)</label>
            <input
              id="sim-don-id"
              type="text"
              className="mono"
              placeholder="For refunding an existing ref"
              value={donationId}
              onChange={(e) => setDonationId(e.target.value)}
            />
          </div>
        </div>

        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}

        <div className="actions">
          <button type="submit" disabled={busy}>
            {busy ? 'Dispatching…' : 'Send simulated event'}
          </button>
        </div>
      </form>

      {result !== null && (
        <section className="section" style={{ marginTop: '18px' }}>
          <h3>Simulation delivery response</h3>
          <pre className="json-pre">{JSON.stringify(result, null, 2)}</pre>
        </section>
      )}
    </div>
  );
}
