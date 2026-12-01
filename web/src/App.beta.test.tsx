import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { fakeEstimator, summary } from "./estimate/test-fixtures";
import { BetaApiError } from "./betaApi";

/* Beta build: project management hidden, the estimate is the product. */
const mocks = vi.hoisted(() => ({
  onChange: null as null | ((event: string, session: any) => void),
  getSession: vi.fn(),
  signOut: vi.fn(),
  updateUser: vi.fn(),
  signInWithOtp: vi.fn(),
  request: vi.fn(),
  privateBeta: false,
  betaApi: vi.fn(),
  estimator: null as any,
}));
vi.mock("./api", () => ({
  configure: async () => ({ mode: "supabase", authAvailable: true, email_delivery_enabled: true, private_beta: mocks.privateBeta }),
  getAuth: () => ({
    auth: {
      getSession: mocks.getSession,
      signOut: mocks.signOut,
      updateUser: mocks.updateUser,
      signInWithOtp: mocks.signInWithOtp,
      onAuthStateChange: (cb: typeof mocks.onChange) => {
        mocks.onChange = cb;
        return { data: { subscription: { unsubscribe() {} } } };
      },
    },
  }),
  request: mocks.request,
  setSampleMode: vi.fn(),
  invalidateRequests: vi.fn(),
  safeUrl: (value: string) => value,
  documentUrl: vi.fn(),
}));
vi.mock("./betaApi", async original => ({ ...(await original<typeof import("./betaApi")>()), betaApi: mocks.betaApi }));
vi.mock("./bidEngine", async original => ({ ...(await original<typeof import("./bidEngine")>()), loadEstimator: async () => mocks.estimator }));

const estimateRef = "719c610a-7708-489f-970a-a762840fb001";
const bidId = "719c610a-7708-489f-970a-a762840fb002";
const issued = { status: "issued", id: bidId };
const user1 = { id: "beta-user", email: "beta@example.com", user_metadata: { business_name: "Synthetic Builders" } };
const pending = { county: "wa-kitsap", parcel: "123", label: "1 SYNTHETIC RD", audience: "pro", project: { type: "adu", new_sqft: 800, scope_items: ["solar"] }, at: Date.now() };

beforeEach(() => {
  cleanup();
  vi.resetAllMocks();
  vi.stubEnv("VITE_FEATURE_PROJECTS", "false");
  window.localStorage.clear();
  window.history.replaceState(null, "", "/");
  mocks.onChange = null;
  mocks.privateBeta = false;
  mocks.estimator = fakeEstimator(summary({ estimate_ref: estimateRef }));
  mocks.betaApi.mockResolvedValue(issued);
  mocks.getSession.mockResolvedValue({ data: { session: null }, error: null });
  mocks.signInWithOtp.mockResolvedValue({ error: null });
  mocks.updateUser.mockResolvedValue({ error: null });
  mocks.request.mockResolvedValue({ projects: [] });
});
afterEach(() => vi.unstubAllEnvs());

async function renderApp() {
  const { default: App } = await import("./App");
  render(<App />);
}
async function signIn(session: any = { user: user1 }) {
  await waitFor(() => expect(mocks.onChange).toBeTypeOf("function"));
  mocks.getSession.mockResolvedValue({ data: { session }, error: null });
  await act(async () => { mocks.onChange!("SIGNED_IN", session); });
}
async function estimate(user: ReturnType<typeof userEvent.setup>) {
  await user.type(await screen.findByRole("combobox", { name: /Property address or parcel number/ }), "1 synth");
  await user.click(await screen.findByRole("option", { name: /1 SYNTHETIC RD/ }));
  await user.click(screen.getByRole("button", { name: /Get estimate/ }));
  await screen.findByText("$12,345 – $23,457");
}

it("shows public estimates with the project fields immediately and keeps private projects invitation-only", async () => {
  mocks.privateBeta = true;
  window.history.replaceState(null, "", "/?features=projects");
  mocks.betaApi.mockResolvedValue({ allowed: true, invited: false });
  await renderApp();
  expect(await screen.findByRole("combobox", { name: /Property address or parcel number/ })).toBeInTheDocument();
  expect(await screen.findByLabelText("Project type")).toBeInTheDocument();
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  await signIn({ user: user1, access_token: "confirmed-session" });
  expect(await screen.findByRole("heading", { name: "New estimate" })).toBeInTheDocument();
  expect(mocks.request).not.toHaveBeenCalledWith("/projects");
});

it("opens on the address box, with no project workspace or sample project", async () => {
  await renderApp();
  expect(await screen.findByRole("heading", { name: "Know the permits before you price the job." })).toBeInTheDocument();
  expect(screen.getByRole("combobox", { name: "Property address or parcel number" })).toBeInTheDocument();
  expect(screen.queryByText(/Explore the sample project/)).not.toBeInTheDocument();
  expect(screen.queryByText(/Start a bid assessment/)).not.toBeInTheDocument();
  expect(mocks.request).not.toHaveBeenCalled();
});

it("asks for sign-in or signup when a guest requests the full report and remembers its inputs", async () => {
  const user = userEvent.setup();
  mocks.estimator = fakeEstimator(summary());
  await renderApp();
  await estimate(user);
  await user.click(screen.getByRole("button", { name: /Open the full report/ }));
  const dialog = screen.getByRole("dialog", { name: "Get the full report" });
  expect(within(dialog).getByLabelText("Email")).toBeInTheDocument();
  expect(mocks.signInWithOtp).not.toHaveBeenCalled();
  const saved = JSON.parse(window.localStorage.getItem("davapprove.pending-report")!);
  expect(saved).toMatchObject({ county: "wa-kitsap", parcel: "123", project: { type: "new_sfr" }, audience: "pro" });
});

it("carries a public MCP fragment through confirmation and keeps the itemized report gated at checkout", async () => {
  const user = userEvent.setup();
  const { county, parcel, label, project } = pending;
  const linked = { county, parcel, label, project };
  const encoded = btoa(JSON.stringify(linked)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
  window.history.replaceState(null, "", "/#estimate=" + encoded);
  mocks.estimator = fakeEstimator(summary());
  await renderApp();
  const address = await screen.findByRole("combobox", { name: "Property address or parcel number" });
  await waitFor(() => expect(address).toHaveValue(label));
  await user.click(screen.getByRole("button", { name: /Get estimate/ }));
  await user.click(await screen.findByRole("button", { name: /Open the full report/ }));
  expect(JSON.parse(window.localStorage.getItem("davapprove.pending-report")!)).toMatchObject(linked);
  cleanup();
  window.history.replaceState(null, "", "/?report=pending");
  mocks.betaApi.mockRejectedValue(new BetaApiError("Choose report access", 402));
  await renderApp();
  await signIn();
  const purchase = await screen.findByRole("dialog", { name: "Get the full report" });
  expect(mocks.betaApi).toHaveBeenCalledWith("open-report", expect.objectContaining({
    ...linked, project: expect.objectContaining(project),
  }));
  expect(within(purchase).getByRole("button", { name: /Buy this report/ })).toBeInTheDocument();
  expect(screen.queryByTitle("Early bid assessment workspace")).not.toBeInTheDocument();
});

it("prompts a guest on the hourly estimate limit and keeps the attempted inputs", async () => {
  const user = userEvent.setup();
  mocks.estimator.estimate = async () => { throw new BetaApiError("Guest estimate limit reached", 429, "estimate_limit"); };
  await renderApp();
  await user.type(await screen.findByRole("combobox", { name: /Property address or parcel number/ }), "1 synth");
  await user.click(await screen.findByRole("option", { name: /1 SYNTHETIC RD/ }));
  await user.click(screen.getByRole("button", { name: /Get estimate/ }));
  expect(await screen.findByRole("dialog")).toHaveTextContent("five guest estimates in the past hour");
  expect(JSON.parse(window.localStorage.getItem("davapprove.pending-report")!)).toMatchObject({ parcel: "123", project: { type: "new_sfr" } });
});

it("opens the pending report after the email link, in a workspace without projects", async () => {
  window.localStorage.setItem("davapprove.pending-report", JSON.stringify(pending));
  window.history.replaceState(null, "", "/?report=pending");
  await renderApp();
  await signIn();
  const frame = await screen.findByTitle("Early bid assessment workspace");
  const src = decodeURIComponent(frame.getAttribute("src")!);
  expect(src).toContain("#draft=" + bidId);
  expect(mocks.betaApi).toHaveBeenCalledWith("open-report", expect.objectContaining({parcel:"123",publisher:"Synthetic Builders"}));
  expect(window.location.search).toBe("?workspace=bids");
  expect(window.localStorage.getItem("davapprove.pending-report")).toBeNull();
  expect(screen.getAllByRole("button", { name: /Saved reports/ }).length).toBeGreaterThan(0);
  expect(screen.queryByRole("button", { name: /^Projects/ })).not.toBeInTheDocument();
  expect(screen.queryByText("YOUR PROJECTS")).not.toBeInTheDocument();
  expect(mocks.request).not.toHaveBeenCalled();
});

it("shows both purchase choices and the private beta option after email confirmation", async () => {
  const user = userEvent.setup();
  mocks.estimator = fakeEstimator(summary());
  mocks.betaApi.mockRejectedValue(new BetaApiError("Choose report access",402));
  await renderApp();
  await signIn();
  await estimate(user);
  await user.click(screen.getByRole("button", {name:/Open the full report/}));
  const dialog = await screen.findByRole("dialog",{name:"Get the full report"});
  expect(within(dialog).getByRole("button",{name:/Buy this report · \$39/})).toBeInTheDocument();
  expect(within(dialog).getByRole("button",{name:/Subscribe · \$79/})).toBeInTheDocument();
  await user.click(within(dialog).getByRole("button",{name:/free beta link/}));
  expect(within(dialog).getByLabelText("Private beta invitation link")).toBeInTheDocument();
});

it("keeps the first report free", async () => {
  const user = userEvent.setup();
  await renderApp();
  await signIn();
  await estimate(user);
  await user.click(screen.getByRole("button", { name: /Open the full report/ }));
  const frame = await screen.findByTitle("Early bid assessment workspace");
  expect(frame.getAttribute("src")).toContain("#draft=" + bidId);
  expect(mocks.betaApi).toHaveBeenCalledWith("issue-report", { estimate_ref: estimateRef, publisher: "Synthetic Builders", confirmed: false });
  expect(window.location.hash).toBe("#draft=" + bidId);
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});
