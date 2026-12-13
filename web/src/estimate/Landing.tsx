import { useCallback, useState } from "react";
import { Layers, LogIn, ShieldCheck } from "lucide-react";
import AuthPanel from "../AuthPanel";
import type { ReportRequest } from "../bidEngine";
import type { Audience } from "../pricing";
import { savePendingReport } from "../reportAccess";
import EstimateFlow from "./EstimateFlow";
import { EmailCapture, Modal, PricingDialog } from "./Dialogs";

export function BrandMark({ suffix }: { suffix?: string }) {
  return <a className="brand landing-brand" href="/">
    <span className="brand-mark"><Layers size={21} /></span>
    davapprove<span className="brand-period">.</span>
    {suffix && <span className="brand-suffix">{suffix}</span>}
  </a>;
}

type LandingConfig = { authAvailable?: boolean; email_delivery_enabled?: boolean } | null;

/*
 * Signed-out landing: the address box is the product. The basic estimate is open; the full
 * report asks for a confirmed account. Used for professionals at "/" and homeowners at "/homeowner".
 */
export default function Landing({ audience, config, error, notice }: { audience: Audience; config: LandingConfig; error?: string; notice?: string }) {
  const [capture, setCapture] = useState<{ request: ReportRequest | null } | null>(() =>
    audience === "pro" && new URLSearchParams(window.location.search).has("listing") ? { request: null } : null);
  const [signInReason, setSignInReason] = useState<"account" | "report" | "limit" | null>(null);
  const [pricingOpen, setPricingOpen] = useState(false);
  const pro = audience === "pro";
  const closeCapture = useCallback(() => setCapture(null), []);
  const closeSignIn = useCallback(() => setSignInReason(null), []);
  function requireAccount(request: ReportRequest, reason: "report" | "limit") {
    savePendingReport(request);
    if (reason === "report") setCapture({ request });
    else setSignInReason(reason);
  }
  const closePricing = useCallback(() => setPricingOpen(false), []);

  return <div className={`landing ${pro ? "pro" : "plain"}`}>
    <div className="landing-terrain" aria-hidden="true"><i /><i /></div>
    <header className="landing-header">
      <BrandMark suffix={pro ? undefined : "for homeowners"} />
      <nav aria-label="Public navigation">
        <a className="text-link research-link" href="https://research.davapprove.com/research/">Research &amp; Updates</a>
        <button className="text-link" onClick={() => setPricingOpen(true)}>Pricing</button>
        {!pro && <a className="text-link" href="/">For builders and architects</a>}
        <button className="secondary" onClick={() => setSignInReason("account")}><LogIn size={16} /> Sign in</button>
      </nav>
    </header>
    <main className="landing-main">
      <section className="landing-hero">
        <h1>{pro ? "Know the permits before you price the job." : "See what permits your project needs, and roughly what they cost."}</h1>
        <p>{pro
          ? "Enter an address and project details to estimate permits, fees and studies."
          : "Enter your address and project details to see a preliminary cost range."}</p>
      </section>
      {error && <p role="alert" className="error landing-alert">{error}</p>}
      {notice && <p className="notice landing-alert">{notice}</p>}
      <EstimateFlow audience={audience} onFullReport={request => requireAccount(request, "report")}
        onEstimateLimit={request => requireAccount(request, "limit")} onPricing={() => setPricingOpen(true)} />
      <footer className="landing-footer">
        <nav aria-label="Screening resources" className="screening-resources">
          {pro && <a className="text-link" href="/homeowner">Start a homeowner estimate</a>}
          <a className="text-link" href="/coverage/">County and project coverage</a>
          <a className="text-link" href="/docs/mcp/">Connect your AI assistant</a>
        </nav>
        <ShieldCheck size={16} />
        <span>Screening estimates from public maps and published fee schedules. Not an approval or a quote. We never ask for or show property owner names.</span>
        {pro && <button className="text-link" onClick={() => setCapture({ request: null })}>Join the founding pro directory</button>}
      </footer>
    </main>
    {capture && <EmailCapture audience={audience} request={capture.request} emailEnabled={!!config?.email_delivery_enabled} listingDefault={!capture.request}
      onClose={closeCapture} onPasswordSignIn={() => { setCapture(null); setSignInReason("account"); }} />}
    {signInReason && <Modal title="Sign in or create an account" onClose={closeSignIn}>
      {signInReason === "report" && <p>Sign in to open the full report for this property.</p>}
      {signInReason === "limit" && <p>You’ve used five guest estimates in the past hour. Sign in to continue, or wait and try again.</p>}
      <AuthPanel available={!!config?.authAvailable} emailEnabled={!!config?.email_delivery_enabled} />
      {!pro && <p className="hint">After signing in, your estimate history and reports open in the Davapprove workspace.</p>}
    </Modal>}
    {pricingOpen && <PricingDialog audience={audience} mode="info" signedIn={false} onClose={closePricing} />}
  </div>;
}
