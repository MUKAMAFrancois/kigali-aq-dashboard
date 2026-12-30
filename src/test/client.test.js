import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../api/client";
import { installApi } from "./fixtures";

afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); vi.doUnmock("../config"); });

describe("API client", () => {
  let net;
  beforeEach(() => { net = installApi(); });

  it("sends the device id and window with each device endpoint", async () => {
    await api.latestReadings(15);
    await api.forecastHistory(12, 24);
    const [r, h] = net.calls;
    expect(r.path).toBe("/readings/latest");
    expect(r.params.get("device_id")).toBe("MOBILE_001");
    expect(r.params.get("minutes")).toBe("15");
    expect(h.params.get("hours")).toBe("12");
    expect(h.params.get("ahead")).toBe("24");
  });

  it("does not send device_id to the endpoints that are about the whole city", async () => {
    await api.segments();
    await api.forecastMap(6);
    await api.topSegments(10);
    expect(net.calls.every((c) => !c.params.has("device_id"))).toBe(true);
  });

  it("raises the status and path when the API answers with an error", async () => {
    installApi({ "/model": () => net.json({}, 500) });
    await expect(api.model()).rejects.toThrow(/500 .* – \/model/);
  });

  it("takes the download's file name from Content-Disposition", async () => {
    const { filename, blob } = await api.exportReadings("1w");
    expect(filename).toBe("readings_1w.csv");
    expect(blob.type).toBe("text/csv");
    expect(blob.size).toBeGreaterThan(0);
  });

  it("falls back to a name of its own when the header is stripped", async () => {
    installApi({
      "/export/readings.csv": () => ({ ...net.json(null), headers: { get: () => null }, blob: async () => new Blob(["x"]) }),
    });
    expect((await api.exportReadings("1m")).filename).toBe("readings_1m.csv");
  });

  it("refuses to run without VITE_API_URL, instead of inventing data", async () => {
    vi.resetModules();
    vi.doMock("../config", () => ({ API_URL: "", DEVICE_ID: "MOBILE_001" }));
    const { api: bare } = await import("../api/client");
    await expect(bare.health()).rejects.toThrow(/VITE_API_URL is not set/);
    expect(net.calls).toHaveLength(0);
  });
});
