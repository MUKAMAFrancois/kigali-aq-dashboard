// Runtime settings (from .env / Vercel environment variables). Vite inlines VITE_* at build time.
export const API_URL = (import.meta.env.VITE_API_URL || "").replace(/\/$/, "");
export const DEVICE_ID = import.meta.env.VITE_DEVICE_ID || "MOBILE_001";
export const TIMEZONE = "Africa/Kigali";
export const HORIZONS = [1, 6, 12, 24];
export const REFRESH = { readings: 30_000, forecasts: 5 * 60_000, slow: 10 * 60_000 };
export const CORRIDOR_NAMES = {
  C1: "Nyabugogo – Gikomero",
  C2: "Kimironko – Remera",
  C3: "Downtown – Kicukiro",
  C4: "Nyamirambo – Nyarugenge",
  C5: "Kicukiro – Masaka",
};
