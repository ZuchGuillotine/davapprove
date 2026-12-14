import { beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import EstimateFlow from "./EstimateFlow";
import { fakeEstimator, summary } from "./test-fixtures";

beforeEach(() => cleanup());

async function pickParcel(user: ReturnType<typeof userEvent.setup>) {
  await user.type(await screen.findByRole("combobox"), "1 synth");
  await user.click(await screen.findByRole("option", { name: /1 SYNTHETIC RD/ }));
}

it("goes from address to a basic range without granular report content, then requests the full report", async () => {
  const user = userEvent.setup();
  const estimator = fakeEstimator();
  const onFullReport = vi.fn();
  render(<EstimateFlow audience="pro" loader={async () => estimator} onFullReport={onFullReport} onPricing={vi.fn()} />);

  await user.type(await screen.findByRole("combobox"), "1 synth");
  expect(await screen.findByText(/King County, Washington could not be searched/)).toBeInTheDocument();
  await user.click(screen.getByRole("option", { name: /1 SYNTHETIC RD/ }));

  // Friendly description: tiles, choices and chips, no spreadsheet.
  await user.click(screen.getByRole("radio", { name: /Accessory dwelling unit/ }));
  await user.click(within(screen.getByRole("radiogroup", { name: "Wastewater" })).getByRole("radio", { name: "Public sewer" }));
  await user.click(screen.getByRole("button", { name: /Solar panels/ }));
  await user.click(screen.getByRole("button", { name: /Get estimate/ }));

  expect(await screen.findByText("$12,345 – $23,457")).toBeInTheDocument();
  expect(screen.getByText(/2 items need quotes · not included/)).toBeInTheDocument();
  expect(screen.getByText(/Map checks incomplete for Flood hazard/)).toBeInTheDocument();
  expect(screen.getByText(/Not separately estimated yet: Solar panels/)).toBeInTheDocument();
  expect(screen.getByText(/Plus up to \$4,000 in possible allowances/)).toBeInTheDocument();
  // Agency names, roles and findings stay in the full report for professionals.
  expect(screen.queryByText("Synthetic County Permit Center")).not.toBeInTheDocument();

  const project = estimator.estimate.mock.calls[0][1];
  expect(project).toMatchObject({ type: "adu", new_sqft: 800, wastewater: "sewer", scope_items: ["solar"] });

  await user.click(screen.getByRole("button", { name: /Open the full report/ }));
  expect(onFullReport).toHaveBeenCalledWith(expect.objectContaining({ county: "wa-kitsap", parcel: "123", label: "1 SYNTHETIC RD", audience: "pro", project: expect.objectContaining({ type: "adu", scope_items: ["solar"] }) }));
});

it("will not open a report for a range that no longer matches the project", async () => {
  const user = userEvent.setup();
  render(<EstimateFlow audience="pro" loader={async () => fakeEstimator()} onFullReport={vi.fn()} onPricing={vi.fn()} />);
  await pickParcel(user);
  await user.click(screen.getByRole("button", { name: /Get estimate/ }));
  await screen.findByText("$12,345 – $23,457");
  await user.click(screen.getByRole("button", { name: /Change project details/ }));
  await user.click(screen.getByRole("button", { name: /Heat pump/ }));
  expect(screen.getByText(/Project details changed/)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /Open the full report/ })).toBeDisabled();
});

it("reports a clean map screen only when every layer was read", async () => {
  const user = userEvent.setup();
  render(<EstimateFlow audience="pro" loader={async () => fakeEstimator(summary({ coverage: { complete: true, unread_layers: [] }, quotes_needed: 0, possible: null }))} onFullReport={vi.fn()} onPricing={vi.fn()} />);
  await pickParcel(user);
  await user.click(screen.getByRole("button", { name: /Get estimate/ }));
  expect(await screen.findByText("All map layers read")).toBeInTheDocument();
  expect(screen.queryByText(/need quotes/)).not.toBeInTheDocument();
});

it("gives homeowners plain language, who is involved and the directory teaser", async () => {
  const user = userEvent.setup();
  const onFullReport = vi.fn();
  render(<EstimateFlow audience="homeowner" loader={async () => fakeEstimator()} onFullReport={onFullReport} onPricing={vi.fn()} />);
  await user.type(await screen.findByRole("combobox", { name: "Where is the property?" }), "1 synth");
  await user.click(await screen.findByRole("option", { name: /1 SYNTHETIC RD/ }));
  expect(screen.getByRole("radio", { name: /Add an ADU or backyard cottage/ })).toBeInTheDocument();
  expect(screen.queryByText("Adjust site numbers")).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: /See what it might cost/ }));

  expect(await screen.findByText("Who's involved")).toBeInTheDocument();
  expect(screen.getByText("Synthetic County Permit Center")).toBeInTheDocument();
  expect(screen.getByText("Will be involved")).toBeInTheDocument();
  expect(screen.getByText("May be involved")).toBeInTheDocument();
  expect(screen.getByText(/Map checks incomplete for Flood hazard/)).toBeInTheDocument();
  expect(screen.getByText(/This is not construction cost/)).toBeInTheDocument();
  expect(screen.getByRole("link", { name: /Join the founding directory/ })).toHaveAttribute("href", "/?listing=1");
  await user.click(screen.getByRole("button", { name: /Get the full report · \$39/ }));
  await waitFor(() => expect(onFullReport).toHaveBeenCalledWith(expect.objectContaining({ audience: "homeowner" })));
});

it("prefills an MCP link and requests a report using the new estimate reference", async () => {
  const payload = btoa(JSON.stringify({
    county: "wa-kitsap", parcel: "123", label: "Synthetic linked parcel", project: { type: "adu", new_sqft: 480, scope_items: ["solar"] },
  })).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  window.history.replaceState(null, "", "/#estimate=" + payload);
  try {
    const user = userEvent.setup();
    const onFullReport = vi.fn();
    const estimator = fakeEstimator(summary({ estimate_ref: "synthetic-opaque-reference" }));
    render(<EstimateFlow audience="pro" loader={async () => estimator} onFullReport={onFullReport} onPricing={vi.fn()} />);
    expect(await screen.findByText("Synthetic linked parcel")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("combobox")).toHaveValue("Synthetic linked parcel"));
    expect(window.location.hash).toBe("");
    await user.click(screen.getByRole("button", { name: /Get estimate/ }));
    expect(await screen.findByText("$12,345 – $23,457")).toBeInTheDocument();
    expect(estimator.estimate.mock.calls[0][1]).toMatchObject({ type: "adu", new_sqft: 480, scope_items: ["solar"] });
    await user.click(screen.getByRole("button", { name: /Open the full report/ }));
    expect(onFullReport).toHaveBeenCalledWith(expect.objectContaining({ estimateRef: "synthetic-opaque-reference" }));
  } finally {
    window.history.replaceState(null, "", "/");
  }
});


it("searches an address entered while the public estimate form is loading", async () => {
  const user = userEvent.setup();
  const estimator = fakeEstimator();
  let finish!: (value: typeof estimator) => void;
  const loader = () => new Promise<typeof estimator>(resolve => { finish = resolve; });
  render(<EstimateFlow audience="pro" loader={loader} onFullReport={vi.fn()} onPricing={vi.fn()} />);
  await user.type(screen.getByRole("combobox"), "1 synth");
  expect(screen.getByRole("status")).toHaveTextContent("Loading county records");
  await act(async () => finish(estimator));
  expect(await screen.findByRole("option", { name: /1 SYNTHETIC RD/ })).toBeInTheDocument();
  expect(estimator.search).toHaveBeenCalledTimes(1);
});

it.each([
  ["wa-pierce", "Pierce County, WA"],
  ["wa-snohomish", "Snohomish County, WA"],
])("shows live coverage and opens a selected %s estimate", async (county, countyName) => {
  const user = userEvent.setup();
  const estimator = fakeEstimator();
  estimator.counties.push({ id: "wa-pierce", name: "Pierce County, WA" }, { id: "wa-snohomish", name: "Snohomish County, WA" });
  const hit = { county, countyName, label: "1 SYNTHETIC AVE", sublabel: "SYNTHETIC CITY", parcel_key: "123456" };
  estimator.search.mockResolvedValue({ hits: [hit], failed: [], truncated: false });
  const onFullReport = vi.fn();
  render(<EstimateFlow audience="pro" loader={async () => estimator} onFullReport={onFullReport} onPricing={vi.fn()} />);
  expect(await screen.findByText(/Pierce,? and Snohomish counties/)).toBeInTheDocument();
  await user.type(screen.getByRole("combobox"), "1 Sythetic Ave");
  await user.click(await screen.findByRole("option", { name: new RegExp(countyName) }));
  await user.click(screen.getByRole("button", { name: /Get estimate/ }));
  await screen.findByText("$12,345 – $23,457");
  expect(estimator.estimate.mock.calls[0][0]).toMatchObject({ county });
  await user.click(screen.getByRole("button", { name: /Open the full report/ }));
  expect(onFullReport).toHaveBeenCalledWith(expect.objectContaining({ county }));
});

it("requires a deliberate keyboard selection and clears a previous range when the address changes", async () => {
  const user = userEvent.setup();
  const estimator = fakeEstimator();
  render(<EstimateFlow audience="pro" loader={async () => estimator} onFullReport={vi.fn()} onPricing={vi.fn()} />);
  const input = await screen.findByRole("combobox");
  await user.type(input, "1 synth");
  await screen.findByRole("option");
  await user.click(screen.getByRole("button", { name: "Search properties" }));
  expect(screen.getByRole("button", { name: /Get estimate/ })).toBeDisabled();
  await user.keyboard("{Enter}");
  await user.click(screen.getByRole("button", { name: /Get estimate/ }));
  await screen.findByText("$12,345 – $23,457");
  await user.clear(input);
  expect(screen.queryByText("$12,345 – $23,457")).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /Open the full report/ })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: /Get estimate/ })).toBeDisabled();
});
