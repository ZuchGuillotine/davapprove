import { useState } from "react";
import { getAuth } from "./api";
import { betaApi } from "./betaApi";
import type { ReportRequest } from "./bidEngine";
import { Modal } from "./estimate/Dialogs";
import { savePendingReport } from "./reportAccess";

export function PurchaseDialog({request, authOrigin, onClose, onRetry}: {
  request: ReportRequest; authOrigin: string; onClose: () => void; onRetry: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [beta, setBeta] = useState(false);
  const [link, setLink] = useState("");
  async function buy(plan: string) {
    setBusy(true); setError("");
    try {
      const {url} = await betaApi<{url:string}>("checkout", {...request,plan});
      savePendingReport(request);
      window.location.assign(url);
    } catch (e) { setBusy(false); setError(e instanceof Error ? e.message : "Could not open checkout."); }
  }
  function useInvite() {
    try {
      const url = new URL(link);
      if (url.origin !== new URL(authOrigin).origin || url.pathname !== "/auth/v1/verify" ||
          url.searchParams.get("type") !== "magiclink" || !url.searchParams.has("token")) throw Error();
      url.searchParams.set("redirect_to", window.location.origin + "/");
      savePendingReport(request);
      window.location.assign(url.href);
    } catch { setError("Paste the private sign-in link from your Davapprove beta invitation."); }
  }
  return <Modal title="Get the full report" onClose={onClose}>
    <p>{request.label}</p>
    {new URLSearchParams(location.search).has("paid") && <p role="status">Your payment is being confirmed. <button onClick={onRetry}>Check report access</button></p>}
    <button disabled={busy} className="primary full" onClick={() => buy("report")}>Buy this report · $39</button>
    <button disabled={busy} className="secondary full" onClick={() => buy("monthly")}>Subscribe · $79 per month</button>
    <p>Monthly access includes unlimited reports. If you cancel, subscription access ends 30 days after your last subscription payment.</p>
    <button className="text-button" onClick={() => setBeta(true)}>Sign up with a free beta link</button>
    {beta && <form onSubmit={e => {e.preventDefault(); useInvite();}}><label>Private beta invitation link
      <input type="url" required value={link} onChange={e => setLink(e.target.value)} /></label>
      <button>Use invitation</button></form>}
    {error && <p role="alert">{error}</p>}
  </Modal>;
}

export function AccountBilling({onDeleted}: {onDeleted: () => Promise<void>}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [reports, setReports] = useState<{id:string;title:string}[] | null>(null);
  async function run(task: () => Promise<void>) {
    setBusy(true); setError("");
    try { await task(); } catch (e) {setError(e instanceof Error ? e.message : "Could not complete account request.");}
    finally { setBusy(false); }
  }
  async function list() {
    const {data,error} = await getAuth()!.rpc("own_report_titles");
    if (error) throw Error(error.message);
    setReports(data);
  }
  return <section aria-label="Billing and reports">
    <button disabled={busy} onClick={() => run(async () => {
      const {url} = await betaApi<{url:string}>("portal",{}); location.assign(url);
    })}>Manage subscription</button>
    <button disabled={busy} onClick={() => run(list)}>Manage saved reports</button>
    {reports && <ul>{reports.length === 0 && <li>No owned reports.</li>}{reports.map(report => <li key={report.id}>{report.title} <button disabled={busy}
      onClick={() => { if (confirm("Permanently delete this report for you and your collaborators?")) void run(async () => {
        const {error} = await getAuth()!.rpc("delete_own_bid",{target:report.id});
        if (error) throw Error(error.message);
        await list();
      }); }}>Delete report</button></li>)}</ul>}
    <button disabled={busy} onClick={() => { if (confirm("Permanently delete your account, owned projects, reports and uploaded files and cancel all Davapprove subscriptions?"))
      void run(async () => { await betaApi("delete-account",{confirm:"delete"}); await onDeleted(); }); }}>Delete account</button>
    {error && <p role="alert">{error}</p>}
  </section>;
}
