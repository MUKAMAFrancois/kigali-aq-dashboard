// One function per FastAPI endpoint (contract in README.md). There is no fallback data: if the
// API cannot be reached the page says so, rather than showing numbers that were never measured.
import { API_URL, DEVICE_ID } from "../config";
import { ApiError } from "./retry";

function urlFor(path, params) {
  // Without this, `new URL("/health")` throws "Invalid URL", which reads like a bug in the page.
  if (!API_URL) throw new Error("VITE_API_URL is not set, so the dashboard has no API to read from");
  const url = new URL(API_URL + path);
  Object.entries(params).forEach(([k, v]) => v !== undefined && v !== null && url.searchParams.set(k, v));
  return url;
}

async function get(path, params = {}) {
  const res = await fetch(urlFor(path, params));
  if (!res.ok) throw new ApiError(`${res.status} ${res.statusText} – ${path}`, res.status);
  return res.json();
}

/** A download rather than JSON. The server names the file in Content-Disposition, and
 *  the API exposes that header through CORS so it survives the trip to another origin;
 *  if anything strips it we fall back to a name built here rather than letting the
 *  browser save "readings.csv" over and over. */
async function getFile(path, params = {}) {
  const res = await fetch(urlFor(path, params));
  if (!res.ok) throw new ApiError(`${res.status} ${res.statusText} – ${path}`, res.status);
  const named = /filename="?([^"]+)"?/.exec(res.headers.get("content-disposition") || "");
  return { blob: await res.blob(), filename: named?.[1] || `readings_${params.range}.csv` };
}

export const api = {
  health: () => get("/health"),
  model: () => get("/model"),
  deviceStatus: () => get("/device/status", { device_id: DEVICE_ID }),
  latestReadings: (minutes = 60) => get("/readings/latest", { device_id: DEVICE_ID, minutes }),
  segments: () => get("/segments"),
  forecastAll: () => get("/forecast/all", { device_id: DEVICE_ID }),
  forecastMap: (horizon) => get("/forecast/map", { horizon }),
  forecastHistory: (hours = 24, ahead = 24) => get("/forecast/history", { device_id: DEVICE_ID, hours, ahead }),
  metricsModels: () => get("/metrics/models"),
  metricsLive: () => get("/metrics/live", { device_id: DEVICE_ID }),
  diurnal: () => get("/profiles/diurnal"),
  dailyHistory: () => get("/history/daily"),
  topSegments: (limit = 10) => get("/history/top-segments", { limit }),
  systemHealth: () => get("/health/system", { device_id: DEVICE_ID }),
  exportReadings: (range = "1d") => getFile("/export/readings.csv", { device_id: DEVICE_ID, range }),
};
