import "@testing-library/jest-dom/vitest";
import { vi } from "vitest";

// config.js reads this when it first loads. A local .env may hold the deployed API's address, or
// nothing, so it is pinned here: no test ever reaches a real server (fetch is stubbed per test in
// fixtures.js), and none depends on what is in a developer's .env.
vi.stubEnv("VITE_API_URL", "http://api.test");
vi.stubEnv("VITE_DEVICE_ID", "MOBILE_001");

// jsdom has no layout engine: give charts a size and stub the Leaflet map
class ResizeObserver { observe() {} unobserve() {} disconnect() {} }
globalThis.ResizeObserver = ResizeObserver;

vi.mock("react-leaflet", () => {
  const Pass = ({ children }) => <div>{children}</div>;
  return {
    MapContainer: ({ children }) => <div data-testid="map">{children}</div>,
    TileLayer: () => null,
    Polyline: ({ children }) => <div data-testid="segment">{children}</div>,
    CircleMarker: ({ children }) => <div data-testid="device-marker">{children}</div>,
    Tooltip: Pass,
  };
});
