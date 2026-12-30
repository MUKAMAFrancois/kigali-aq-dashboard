import { useSyncExternalStore } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Loader2, RotateCw } from "lucide-react";
import { pm25Aqi, pm25Category } from "../lib/aqi";
import { HORIZONS } from "../config";

export function Card({ title, subtitle, actions, children, className = "" }) {
  return (
    <section className={"card " + className}>
      {(title || actions) && (
        <header className="card-head">
          <div>
            {title && <h2>{title}</h2>}
            {subtitle && <p className="muted">{subtitle}</p>}
          </div>
          {actions && <div className="card-actions">{actions}</div>}
        </header>
      )}
      {children}
    </section>
  );
}

export function StatCard({ label, value, unit, sub, accent, children }) {
  return (
    <div className="stat" style={accent ? { borderTopColor: accent } : undefined}>
      <span className="stat-label">{label}</span>
      <span className="stat-value">
        {value}
        {unit && <small>{unit}</small>}
      </span>
      {sub && <span className="stat-sub">{sub}</span>}
      {children}
    </div>
  );
}

export function AqiBadge({ value, label, showIndex = false }) {
  const c = pm25Category(value);
  const aqi = pm25Aqi(value);
  const text = label ?? c.short;
  return (
    <span className="aqi-badge" style={{ background: c.color, color: c.text }}
      title={aqi == null ? c.label : `AQI ${aqi} · ${c.label}`}>
      {showIndex && aqi != null ? `AQI ${aqi} · ${text}` : text}
    </span>
  );
}

export function Select({ label, value, onChange, options, disabled }) {
  return (
    <label className="select">
      <span>{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)} disabled={disabled}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
      </select>
    </label>
  );
}

export function HorizonSelect({ value, onChange, disabled }) {
  return (
    <Select label="Horizon" value={value} disabled={disabled} onChange={(v) => onChange(Number(v))}
      options={HORIZONS.map((h) => ({ value: h, label: `${h} h ahead` }))} />
  );
}

function Skeleton() {
  return (
    <div className="skeleton" aria-hidden="true">
      <span /><span /><span />
    </div>
  );
}

export function Loading({ label = "Loading…" }) {
  return (
    <div className="loading" role="status" aria-live="polite">
      <div className="state"><Loader2 className="spin" size={18} /> {label}</div>
      <Skeleton />
    </div>
  );
}

/** Shown while a request keeps failing in a way that usually means the server is starting. */
export function Waking({ attempt }) {
  return (
    <div className="loading" role="status" aria-live="polite">
      <div className="state waking">
        <Loader2 className="spin" size={18} />
        <span>
          <strong>Waking up the server…</strong>
          <span className="muted"> It sleeps when idle and can take up to a minute to start.
            Retrying automatically{attempt > 1 ? ` (attempt ${attempt + 1})` : ""}.</span>
        </span>
      </div>
      <div className="progress" aria-hidden="true"><span /></div>
      <Skeleton />
    </div>
  );
}

export function ErrorBox({ error, onRetry }) {
  return (
    <div className="state state-error" role="alert">
      <AlertTriangle size={18} /> <span>Could not load data: {String(error?.message || error)}</span>
      {onRetry && <button type="button" className="btn-retry" onClick={() => onRetry()}><RotateCw size={14} /> Try again</button>}
    </div>
  );
}

export function Notice({ children }) {
  return (
    <div className="notice" role="note">
      <AlertTriangle size={16} /> <span>{children}</span>
    </div>
  );
}

/** Renders loading / error states, or the children with the loaded data. */
export function Query({ q, children, label }) {
  // Keep showing the last good data if a background refresh fails; the banner says we're retrying.
  if (q.data !== undefined) return children(q.data);
  if (q.isPending) return q.failureCount > 0 ? <Waking attempt={q.failureCount} /> : <Loading label={label} />;
  return <ErrorBox error={q.error} onRetry={q.refetch} />;
}

/** A thin banner over every page while any request is being retried. */
export function ConnectionBanner() {
  const qc = useQueryClient();
  const cache = qc.getQueryCache();
  const retrying = useSyncExternalStore(
    (cb) => cache.subscribe(cb),
    () => cache.getAll().some((x) => x.state.fetchStatus === "fetching" && x.state.fetchFailureCount > 0),
  );
  if (!retrying) return null;
  return (
    <div className="conn-banner" role="status" aria-live="polite">
      <div className="progress" aria-hidden="true"><span /></div>
      <span><Loader2 className="spin" size={14} /> Connecting to the server, please wait. The data will appear on its own.</span>
    </div>
  );
}
