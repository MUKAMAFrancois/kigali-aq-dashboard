import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import App from "../App";
import { shouldRetry } from "../api/retry";
import { SEGMENTS_PER_CORRIDOR, installApi, readings } from "./fixtures";

const ALL_SEGMENTS = 5 * SEGMENTS_PER_CORRIDOR;

function renderAt(path, queries = { retry: false }) {
  const qc = new QueryClient({ defaultOptions: { queries } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[path]}><App /></MemoryRouter>
    </QueryClientProvider>,
  );
}

let api;
beforeEach(() => { api = installApi(); });
afterEach(() => { vi.unstubAllGlobals(); });

describe("dashboard pages", () => {
  it("redirects to Live and shows readings, gases and four forecasts", async () => {
    renderAt("/");
    expect(await screen.findByRole("heading", { level: 1, name: "Live monitoring" })).toBeInTheDocument();
    expect(await screen.findByText("Last hour")).toBeInTheDocument();
    expect(screen.getByText("Gases")).toBeInTheDocument();
    for (const h of [1, 6, 12, 24]) expect(await screen.findByTestId(`forecast-${h}`)).toBeInTheDocument();
    expect(await screen.findByTestId("device-status")).toHaveTextContent(/MOBILE_001 · online/);
    expect(await screen.findByText(/Device location \(-1\.97/)).toBeInTheDocument();
  });

  it("asks the API about the configured device, and only about it", async () => {
    renderAt("/live");
    await screen.findByTestId("forecast-1");
    const withDevice = api.calls.filter((c) => c.params.has("device_id"));
    expect(withDevice.length).toBeGreaterThan(0);
    expect(withDevice.every((c) => c.params.get("device_id") === "MOBILE_001")).toBe(true);
  });

  it("draws every road segment and the device on the map", async () => {
    renderAt("/map");
    expect(await screen.findByTestId("map")).toBeInTheDocument();
    expect(await screen.findAllByTestId("segment")).toHaveLength(ALL_SEGMENTS);
    expect(await screen.findByTestId("device-marker")).toHaveTextContent(/Live PM2\.5: [\d.]+ µg\/m³/);
  });

  it("filters the map by corridor; forecasts show only the device's route", async () => {
    const user = userEvent.setup();
    renderAt("/map");
    expect(await screen.findAllByTestId("segment")).toHaveLength(ALL_SEGMENTS);
    await user.selectOptions(screen.getByLabelText("Corridor"), "C2");
    expect(await screen.findAllByTestId("segment")).toHaveLength(SEGMENTS_PER_CORRIDOR);
    expect(screen.getByLabelText("Horizon")).toBeDisabled();
    await user.selectOptions(screen.getByLabelText("Show"), "forecast");
    expect(screen.getByLabelText("Horizon")).toBeEnabled();
    expect(screen.getByLabelText("Corridor")).toBeDisabled();
    expect(screen.getByLabelText("Corridor")).toHaveValue("C4");          // the device's corridor
    expect(await screen.findByRole("heading", { name: /Forecast 1 h ahead · C4/ })).toBeInTheDocument();
    expect(await screen.findAllByTestId("segment")).toHaveLength(SEGMENTS_PER_CORRIDOR);
  });

  it("shows the forecast path, the selected horizon's detail and all horizons", async () => {
    const user = userEvent.setup();
    renderAt("/forecasts");
    const table = await screen.findByTestId("forecast-table");
    expect(within(table).getAllByRole("row")).toHaveLength(5);     // header + 4 horizons
    expect(screen.getByTestId("forecast-path")).toBeInTheDocument();
    expect(await screen.findByTestId("forecast-detail")).toHaveTextContent("1 h ahead");
    await user.selectOptions(screen.getByLabelText("Horizon"), "24");
    expect(screen.getByTestId("forecast-detail")).toHaveTextContent("24 h ahead");
  });

  it("charts one forecast line across now, with no window picker", async () => {
    renderAt("/forecasts");
    expect(await screen.findByText("Forecast against what was measured")).toBeInTheDocument();
    expect(await screen.findByTestId("forecast-history")).toBeInTheDocument();
    // one fixed view: the window dropdown is gone, and the chart is a single line
    expect(screen.queryByLabelText("Window")).not.toBeInTheDocument();
    expect(await screen.findByTestId("forecast-history-track-scores")).toBeInTheDocument();
    const scores = await screen.findByTestId("forecast-history-scores");
    expect(within(scores).getAllByRole("row")).toHaveLength(5);     // header + 4 horizons
    expect(within(scores).getByText("24 h")).toBeInTheDocument();
  });

  it("shows model comparison and deployed models (no unseen-corridor table)", async () => {
    renderAt("/performance");
    expect(await screen.findByText("Test-period comparison")).toBeInTheDocument();
    expect(await screen.findByText("Deployed model per horizon")).toBeInTheDocument();
    expect(screen.queryByText("Roads never driven")).not.toBeInTheDocument();
  });

  it("lists the most polluted segments in History", async () => {
    renderAt("/history");
    const t = await screen.findByTestId("top-segments");
    expect(within(t).getAllByRole("row").length).toBe(11);       // header + 10
  });

  it("exports readings as CSV over the chosen range", async () => {
    const saved = [];
    // jsdom has no download: capture what the anchor would have saved instead
    const createObjectURL = vi.fn(() => "blob:test");
    const original = [URL.createObjectURL, URL.revokeObjectURL];
    URL.createObjectURL = createObjectURL;
    URL.revokeObjectURL = vi.fn();
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(function () { saved.push(this.download); });

    renderAt("/history");
    const panel = await screen.findByTestId("export-csv");
    const user = userEvent.setup();

    await user.selectOptions(screen.getByLabelText("Range"), "1w");
    await user.click(within(panel).getByRole("button", { name: /download csv/i }));

    await waitFor(() => expect(saved).toHaveLength(1));
    expect(saved[0]).toMatch(/1w.*\.csv$/);
    expect(createObjectURL).toHaveBeenCalled();
    expect(await within(panel).findByText(/Saved /)).toBeInTheDocument();
    expect(api.calls.at(-1).params.get("range")).toBe("1w");
    click.mockRestore();
    [URL.createObjectURL, URL.revokeObjectURL] = original;
  });

  it("shows completeness, gaps and model status in System health", async () => {
    renderAt("/health");
    expect(await screen.findByText("Data completeness")).toBeInTheDocument();
    expect(await screen.findByText("Gaps (last hour)")).toBeInTheDocument();
    expect(await screen.findByText(/forecasts outside these hours are flagged/)).toBeInTheDocument();
    // the device no longer reports any of this, so it must not be on the page
    expect(screen.queryByText("GSM signal")).not.toBeInTheDocument();
    expect(screen.queryByText("Upload queue")).not.toBeInTheDocument();
  });

  it("navigates with the left sidebar", async () => {
    const user = userEvent.setup();
    renderAt("/live");
    await user.click(screen.getByRole("link", { name: /System health/ }));
    expect(await screen.findByRole("heading", { level: 1, name: "System health" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /System health/ })).toHaveClass("active");
  });

  it("says so when the API fails, and shows no stand-in numbers", async () => {
    installApi({
      "/readings/latest": () => ({ ok: false, status: 503, statusText: "Service Unavailable", headers: { get: () => null }, json: async () => ({}) }),
    });
    renderAt("/live");
    expect(await screen.findByRole("alert")).toHaveTextContent(/Could not load data: 503 Service Unavailable/);
    expect(screen.queryByText("Last hour")).not.toBeInTheDocument();
  });

  it("says the server is waking up while it retries, then shows the data", async () => {
    let fails = 2;
    const down = () => ({ ok: false, status: 502, statusText: "Bad Gateway", headers: { get: () => null }, json: async () => ({}) });
    installApi({ "/readings/latest": () => (fails-- > 0 ? down() : api.json(readings(Date.now()))) });
    renderAt("/live", { retry: shouldRetry, retryDelay: 20 });
    expect((await screen.findAllByText(/Waking up the server/)).length).toBeGreaterThan(0);
    expect(screen.getByText(/Connecting to the server/)).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText(/Waking up the server/)).not.toBeInTheDocument());
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("offers to try again once it gives up", async () => {
    const user = userEvent.setup();
    let fail = true;
    installApi({ "/readings/latest": () => (fail ? { ok: false, status: 500, statusText: "Internal Server Error", headers: { get: () => null }, json: async () => ({}) } : api.json(readings(Date.now()))) });
    renderAt("/live");
    const alert = await screen.findByRole("alert");
    fail = false;
    await user.click(within(alert).getByRole("button", { name: /Try again/ }));
    await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
  });
});
