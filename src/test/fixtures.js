// Small hand-written API responses in the shape the README documents, and a stub for `fetch`
// that serves them. They exist so the pages can be tested without a backend; they are not data
// and nothing outside src/test imports them. Every time is built from `now`, so the pages see
// a device that has just reported.
import { vi } from "vitest";
import { kigaliHour } from "../lib/time";

export const DEVICE = "MOBILE_001";
const CORRIDORS = {
  C1: "Nyabugogo – Gikomero", C2: "Kimironko – Remera", C3: "Downtown – Kicukiro",
  C4: "Nyamirambo – Nyarugenge", C5: "Kicukiro – Masaka",
};
export const SEGMENTS_PER_CORRIDOR = 4;
export const HORIZONS = [1, 6, 12, 24];
const MODELS = ["Persistence", "SARIMAX", "XGBoost", "SVR", "BSTS", "GPR"];
const H = 3_600_000;
const iso = (ms) => new Date(ms).toISOString();
const round1 = (v) => Math.round(v * 10) / 10;

const segment = (c, i, k) => ({
  segment_id: `${c}_${String(i + 1).padStart(2, "0")}`, corridor_id: c, corridor_name: CORRIDORS[c], seq: i + 1,
  coords: [[-1.95 - 0.01 * k - 0.002 * i, 30.04 + 0.01 * k], [-1.951 - 0.01 * k - 0.002 * i, 30.041 + 0.01 * k]],
  observed_mean: 20 + 6 * k + 3 * i, observed_n: 12 + i,
});

export const segments = () => ({
  segments: Object.keys(CORRIDORS).flatMap((c, k) => Array.from({ length: SEGMENTS_PER_CORRIDOR }, (_, i) => segment(c, i, k))),
});

export const location = () => ({
  lat: -1.9741, lon: 30.0436, segment_id: "C4_02", corridor_id: "C4", corridor_name: CORRIDORS.C4,
  location_name: null, dist_to_segment_m: 42,
});

export const deviceStatus = (now) => ({
  device_id: DEVICE, status: "online", last_seen: iso(now - 20_000), seconds_since: 20, position_source: "gps",
  ...location(),
});

export const readings = (now, minutes = 60) =>
  ({
    device_id: DEVICE,
    readings: Array.from({ length: minutes * 2 }, (_, i) => ({
      datetime: iso(now - 20_000 - (minutes * 2 - 1 - i) * 30_000), corridor: "C4",
      latitude: -1.9741, longitude: 30.0436, pm25: 24 + (i % 7), pm10: 33 + (i % 5),
      so2: 0.02, co2: 450, co: 0.5, no2: 0.02, temperature: 24.5, humidity: 55, pressure: 841,
    })),
  });

// Forecasts are made at the last 5-minute mark; a target outside 08:00-21:00 Kigali time is flagged.
const flag = (ms) => {
  const h = kigaliHour(ms);
  const inside = h >= 8 && h < 21;
  return { in_observed_hours: inside, note: inside ? "" : "Target time is outside the hours the device measures (08:00-21:00); low confidence." };
};
const generatedAt = (now) => now - (now % 300_000);

export const forecastAll = (now) => {
  const g = generatedAt(now);
  return {
    generated_at: iso(g), model_version: "test-model", input_age_min: 0.3, location: location(),
    forecasts: HORIZONS.map((h) => ({
      horizon_h: h, target_time: iso(g + h * H), predicted_pm25: 22 + h, lower: 12 + h, upper: 34 + h,
      aqi_category: "Moderate", model: h === 1 ? "SARIMAX" : "XGBoost", ...flag(g + h * H),
    })),
  };
};

export const forecastMap = (now, horizon) => {
  const g = generatedAt(now);
  return {
    horizon_h: horizon, generated_at: iso(g), target_time: iso(g + horizon * H), model_version: "test-model",
    ...flag(g + horizon * H),
    segments: segments().segments.map((s) => ({ segment_id: s.segment_id, predicted_pm25: 25, lower: 15, upper: 38 })),
  };
};

// Measured line every 5 minutes for `hours`; each horizon's forecast runs to now + min(ahead, h);
// the track keeps, for each moment, the forecast with the shortest lead (the rule the API applies).
export const forecastHistory = (now, hours = 12, ahead = 24) => {
  const t0 = Math.floor(now / 300_000) * 300_000;
  const measured = (ms) => round1(24 + 4 * Math.sin(ms / 2e6));
  const observed = [];
  for (let t = t0 - hours * H; t <= t0; t += 300_000) observed.push({ time: iso(t), pm25: measured(t) });
  const series = HORIZONS.map((h) => {
    const points = [];
    for (let t = t0 - hours * H; t <= t0 + Math.min(ahead, h) * H; t += 1_800_000) {
      const predicted = round1(measured(t) + 0.5 * h);
      const obs = t <= t0 ? measured(t) : null;
      points.push({
        target_time: iso(t), generated_at: iso(t - h * H), predicted, horizon_h: h, lead_h: h,
        lower: round1(predicted - 4 - h), upper: round1(predicted + 4 + h),
        observed: obs, error: obs === null ? null : round1(predicted - obs),
      });
    }
    return { horizon_h: h, points };
  });
  const best = new Map();
  for (const p of series.flatMap((s) => s.points)) {
    const cur = best.get(p.target_time);
    if (!cur || p.lead_h < cur.lead_h) best.set(p.target_time, p);
  }
  const track = [...best.values()].sort((a, b) => a.target_time.localeCompare(b.target_time));
  const score = (pts) => {
    const e = pts.filter((p) => p.error !== null).map((p) => p.error);
    const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;
    return {
      n: e.length, pending: pts.filter((p) => p.observed === null).length, MAE: round1(mean(e.map(Math.abs))),
      RMSE: round1(Math.sqrt(mean(e.map((v) => v * v)))), bias: round1(mean(e)), PI_coverage: 0.95,
    };
  };
  return {
    device_id: DEVICE, generated_at: iso(t0), hours, ahead_h: ahead, bin: "5min", observed, series, track,
    track_scores: score(track), summary: series.map((s) => ({ horizon_h: s.horizon_h, ...score(s.points) })),
  };
};

export const modelCard = () => ({
  model_version: "test-model", trained_at_utc: "2026-12-01T00:00:00Z", horizons_h: HORIZONS, observed_hours_local: [8, 21],
  chosen: Object.fromEntries(HORIZONS.map((h) => [String(h), {
    model: "XGBoost", params: {}, test: { RMSE: 6 + h / 4, MAE: 4 + h / 4, PI_coverage: 0.93 },
  }])),
  splits: {}, notes: [],
});

export const metricsModels = () => ({
  models: HORIZONS.flatMap((h) => MODELS.map((model, i) => ({
    split: "test", horizon_h: h, model, chosen: model === "XGBoost",
    RMSE: 5 + h / 4 + i * 0.3, MAE: 4 + h / 4 + i * 0.2, R2: 0.6 - h / 100, MBE: 0.1, sMAPE: 20 + i,
    skill_vs_persistence: i ? 0.05 * i : 0, AQI_accuracy: 0.8, PI_coverage: 0.93,
  }))),
  leave_one_corridor_out: [],
});

export const metricsLive = (now) => {
  const pairs = Array.from({ length: 6 }, (_, i) => ({
    target_time: iso(now - (6 - i) * H), horizon_h: 1, predicted: 24 + i, observed: 25 + i,
  }));
  return { device_id: DEVICE, pairs, summary: { n: pairs.length, MAE: 1 } };
};

export const diurnal = () => ({
  corridors: Object.fromEntries(Object.keys(CORRIDORS).map((c, k) => [c,
    Array.from({ length: 14 }, (_, i) => ({ hour: 8 + i, median: 20 + k * 3 + (i % 5), n: 30 }))])),
});

export const daily = (now) => ({
  rows: Array.from({ length: 5 }, (_, d) => Object.keys(CORRIDORS).map((c, k) => ({
    date: new Date(now - (4 - d) * 24 * H).toISOString().slice(0, 10), corridor_id: c, mean: 20 + 3 * k + d, n: 40,
  }))).flat(),
});

export const topSegments = (limit) => ({
  segments: Array.from({ length: 30 }, (_, i) => ({
    segment_id: `C${(i % 5) + 1}_${String(i + 1).padStart(2, "0")}`, corridor_id: `C${(i % 5) + 1}`,
    corridor_name: CORRIDORS[`C${(i % 5) + 1}`], mean: 60 - i, n: 20,
  })).slice(0, limit),
});

export const systemHealth = (now) => ({
  device_id: DEVICE, freshness_s: 20, completeness_pct: 92.5, expected_rows: 120, observed_rows: 111, gap_count: 2,
  missing_rows: 9, longest_gap_s: 150,
  completeness_series: Array.from({ length: 12 }, (_, i) => ({ time: iso(now - (11 - i) * 300_000), completeness: 90 + (i % 3) * 5 })),
  gps_valid_rate: 1, position_fix_rate: 1, flags_last_hour: { pm_invalid: 0, gps_invalid: 0, weather_invalid: 0 },
  api_version: "1.0.0", model_version: "test-model",
});

export const CSV = "device_id,datetime,datetime_kigali,corridor,pm25\nMOBILE_001,2026-09-01T06:00:00Z,2026-09-01 08:00:00,C4,24\n";

const json = (body, status = 200) => ({
  ok: status < 400, status, statusText: status < 400 ? "OK" : "Error",
  headers: { get: () => null }, json: async () => body,
});

/** Replaces `fetch` with a stub for the endpoints above. `overrides` maps a path to a
 *  function (params -> response); an endpoint with no route is a 404, so a page that
 *  asks for something the contract lacks fails the test instead of passing quietly. */
export function installApi(overrides = {}) {
  const routes = {
    "/health": () => json({ status: "ok", model_version: "test-model", supabase: "ok" }),
    "/model": () => json(modelCard()),
    "/device/status": () => json(deviceStatus(Date.now())),
    "/readings/latest": (p) => json(readings(Date.now(), Number(p.get("minutes")) || 60)),
    "/segments": () => json(segments()),
    "/forecast/all": () => json(forecastAll(Date.now())),
    "/forecast/map": (p) => json(forecastMap(Date.now(), Number(p.get("horizon")) || 1)),
    "/forecast/history": (p) => json(forecastHistory(Date.now(), Number(p.get("hours")), Number(p.get("ahead")))),
    "/metrics/models": () => json(metricsModels()),
    "/metrics/live": () => json(metricsLive(Date.now())),
    "/profiles/diurnal": () => json(diurnal()),
    "/history/daily": () => json(daily(Date.now())),
    "/history/top-segments": (p) => json(topSegments(Number(p.get("limit")) || 10)),
    "/health/system": () => json(systemHealth(Date.now())),
    "/export/readings.csv": () => ({
      ...json(null), headers: { get: (h) => (/content-disposition/i.test(h) ? `attachment; filename="readings_1w.csv"` : null) },
      blob: async () => new Blob([CSV], { type: "text/csv" }),
    }),
    ...overrides,
  };
  const calls = [];
  vi.stubGlobal("fetch", vi.fn(async (input) => {
    const url = new URL(String(input));
    calls.push({ path: url.pathname, params: url.searchParams });
    const route = routes[url.pathname];
    return route ? route(url.searchParams) : json({ detail: "no such endpoint" }, 404);
  }));
  return { calls, json };
}
