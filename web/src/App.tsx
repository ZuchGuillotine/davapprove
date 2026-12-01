import ParcelSearch from "./ParcelSearch";
import { useCallback, useEffect, useState, useRef, lazy, Suspense, type FormEvent } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronRight,
  Compass,
  FileText,
  FolderOpen,
  GitBranch,
  Layers,
  Leaf,
  LoaderCircle,
  LogOut,
  MapPin,
  MessageSquare,
  Plus,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Upload,
  X,
  Printer,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  Clock,
  ExternalLink,
} from "lucide-react";
import {
  configure,
  getAuth,
  request,
  safeUrl,
  setSampleMode,
  invalidateRequests,
  documentUrl,
} from "./api";
import { Upload as TusUpload } from "tus-js-client";
import WorkflowEvidence, { statusTone } from "./WorkflowEvidence";
import DocumentCoverage from "./DocumentCoverage";
import FactEvidence from "./FactEvidence";
import BidWorkspace from "./BidWorkspace";
import WorkspaceSharing from "./WorkspaceSharing";
import AuthPanel, { PasswordForm } from "./AuthPanel";
import { projectsEnabled } from "./features";
import EstimateFlow from "./estimate/EstimateFlow";
import Landing from "./estimate/Landing";
import HomeownerPage from "./HomeownerPage";
import { AccountBilling, PurchaseDialog } from "./ReportBilling";
import { BetaApiError, betaApi } from "./betaApi";
import type { Session } from "@supabase/supabase-js";
import { PricingDialog } from "./estimate/Dialogs";
import type { Audience } from "./pricing";
import { issueReport, takePendingReport } from "./reportAccess";
import type { ReportRequest } from "./bidEngine";
import type {
  Assessment,
  Candidate,
  DocumentRecord,
  Fact,
  Job,
  Json,
  Project,
} from "./types";
const SheetAlignment = lazy(() => import("./SheetAlignment"));
const ParcelMap = lazy(() => import("./ParcelMap"));
const WorkflowGraph = lazy(() => import("./WorkflowGraph"));
const tabs = [
  "Overview",
  "Records",
  "Site envelope",
  "Workflow",
  "Activity",
] as const;
type Tab = (typeof tabs)[number];
function human(v: any) {
  return typeof v === "string"
    ? v.replaceAll("_", " ")
    : v == null
      ? "Unknown"
      : JSON.stringify(v);
}
function labelJurisdiction(s: string) {
  return /poulsbo/i.test(s)
    ? "City of Poulsbo"
    : /kitsap|county|unincorporated/i.test(s)
      ? "Unincorporated Kitsap"
      : "Jurisdiction to confirm";
}
function Badge({
  children,
  tone = "neutral",
}: {
  children: React.ReactNode;
  tone?: string;
}) {
  return <span className={`badge ${tone}`}>{children}</span>;
}
function Empty({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="empty">
      <FolderOpen size={28} />
      <h3>{title}</h3>
      <p>{children}</p>
    </div>
  );
}
export default function App() {
  const [accountOpen, setAccountOpen] = useState(false);
  const [accountEmail, setAccountEmail] = useState("");
  const [accountAgencyName, setAccountAgencyName] = useState("");
  const [passwordRecovery, setPasswordRecovery] = useState(false);
  const authLinkError = useRef(new URLSearchParams(window.location.hash.slice(1)).has("error"));
  const recoveryGate = useRef(new URLSearchParams(window.location.hash.slice(1)).get("type") === "recovery" || new URLSearchParams(window.location.search).get("auth") === "recovery");
  const workspaceGeneration = useRef(0);
  const [bidsOpen, setBidsOpen] = useState(() => new URLSearchParams(window.location.search).get("workspace") === "bids");
  const [bidWorkspaceVisited, setBidWorkspaceVisited] = useState(false);
  // Project management is hidden for the bid-assessment beta (docs/PRODUCT_STRATEGY.md).
  const [projectsOn, setProjectsOn] = useState(projectsEnabled);
  const showProjects = useRef(projectsOn);
  const [report, setReport] = useState<{ hash: string; nonce: number } | null>(null);
  const [pricing, setPricing] = useState<{ mode: "limit" | "info"; audience: Audience; request?: ReportRequest; agency?: string } | null>(null);
  const issuingReport = useRef<object | null>(null);
  function showReport(hash: string) {
    setReport({ hash, nonce: Date.now() });
    navigateWorkspace("bids");
    if (hash.startsWith("#draft=")) {
      window.history.replaceState(null, "", window.location.pathname + window.location.search + hash);
    }
  }
  const [purchase, setPurchase] = useState<ReportRequest | null>(null);
  const closePurchase = useCallback(() => setPurchase(null), []);
  const closePricing = useCallback(() => setPricing(null), []);
  async function openReport(request: ReportRequest, agency = accountAgencyName, confirmed = false) {
    if (issuingReport.current) return;
    const attempt = {};
    issuingReport.current = attempt;
    const generation = workspaceGeneration.current;
    setError("");
    try {
      if (!request.estimateRef) {
        const returnedFromCheckout = new URLSearchParams(location.search).get("paid") === "1";
        const retrieve = () => betaApi<{id:string}>("open-report", {...request, publisher:agency});
        let receipt;
        for (let attempt = 0; ; attempt++) {
          try { receipt = await retrieve(); break; }
          catch (err) {
            if (!returnedFromCheckout || attempt >= 5 || !(err instanceof BetaApiError) || err.status !== 402) throw err;
            await new Promise(resolve => setTimeout(resolve, 1500));
            if (generation !== workspaceGeneration.current) return;
          }
        }
        if (generation === workspaceGeneration.current) { setPurchase(null); showReport("#draft="+receipt.id); }
        return;
      }
      const receipt = await issueReport(request.estimateRef, agency, confirmed);
      if (generation !== workspaceGeneration.current) return;
      if (receipt.status === "confirm") setPricing({ mode: "limit", audience: request.audience, request, agency });
      else showReport("#draft=" + encodeURIComponent(receipt.id));
    } catch (cause) {
      if (generation === workspaceGeneration.current && cause instanceof BetaApiError && cause.status === 402) {
        setPurchase(request);
        return;
      }
      if (generation === workspaceGeneration.current)
        setError(cause instanceof Error ? cause.message : "Could not open the report. Please retry.");
    } finally {
      if (issuingReport.current === attempt) issuingReport.current = null;
    }
  }
  function navigateWorkspace(destination: "projects" | "bids") {
    const url = new URL(window.location.href);
    if (url.searchParams.get("workspace") !== destination) {
      url.searchParams.set("workspace", destination);
      window.history.pushState(null, "", url.pathname + url.search + url.hash);
    }
    if (destination === "bids") setBidWorkspaceVisited(true);
    setBidsOpen(destination === "bids");
  }
  useEffect(() => {
    if (bidsOpen) setBidWorkspaceVisited(true);
  }, [bidsOpen]);
  useEffect(() => {
    const restoreWorkspace = () => setBidsOpen(new URLSearchParams(window.location.search).get("workspace") === "bids");
    window.addEventListener("popstate", restoreWorkspace);
    return () => window.removeEventListener("popstate", restoreWorkspace);
  }, []);
  const [config, setConfig] = useState<Json | null>(null),
    [entered, setEntered] = useState(false),
    [sample, setSample] = useState(false),
    [notice, setNotice] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState("");
  const [projects, setProjects] = useState<Project[]>([]),
    [project, setProject] = useState<Project | null>(null),
    [tab, setTab] = useState<Tab>("Overview"),
    [newOpen, setNewOpen] = useState(false),
    [projectLoading, setProjectLoading] = useState(false),
    [loadingProjectName, setLoadingProjectName] = useState("your workspace");
  const [candidates, setCandidates] = useState<Candidate[]>([]),
    [coverage, setCoverage] = useState<Json[]>([]),
    [documents, setDocuments] = useState<DocumentRecord[]>([]),
    [facts, setFacts] = useState<Fact[]>([]),
    [assessment, setAssessment] = useState<Assessment | null>(null),
    [comments, setComments] = useState<Json[]>([]),
    [jobs, setJobs] = useState<Job[]>([]),
    [selected, setSelected] = useState<Set<string>>(new Set()),
    [comment, setComment] = useState("");
  const [editingName, setEditingName] = useState(false);
  const [projectName, setProjectName] = useState("");
  const [editIntent, setEditIntent] = useState(false),
    [bedrooms, setBedrooms] = useState(3),
    [viewDoc, setViewDoc] = useState<{ title: string; url: string } | null>(
      null,
    ),
    [geometryOpen, setGeometryOpen] = useState(false),
    [editingFact, setEditingFact] = useState<Fact | null>(null);
  const privateBeta = import.meta.env.PROD || config?.private_beta === true;
  function clearWorkspace() {
    workspaceGeneration.current++;
    invalidateRequests();
    setEntered(false); setSample(false); setSampleMode(false);
    issuingReport.current = null;
    setReport(null); setPricing(null);
    setProjects([]); setProject(null); setCandidates([]); setCoverage([]);
    setDocuments([]); setFacts([]); setAssessment(null); setComments([]); setJobs([]);
    setSelected(new Set()); setComment(""); setBidsOpen(false); setBidWorkspaceVisited(false); setProjectLoading(false);
    setNewOpen(false); setEditIntent(false); setViewDoc(null); setGeometryOpen(false); setEditingFact(null);
    setPurchase(null); setAccountOpen(false); setAccountEmail(""); setAccountAgencyName(""); setNotice(""); setError(""); setBusy("");
  }
  function finishRecovery() {
    recoveryGate.current = false;
    setPasswordRecovery(false);
    const url = new URL(window.location.href);
    url.searchParams.delete("auth");
    window.history.replaceState(null, "", url.pathname + url.search);
  }
  async function leaveWorkspace() {
    const auth = getAuth();
    if (!sample && auth) {
      const { error } = await auth.auth.signOut({ scope: "local" });
      if (error) throw error;
    }
    if (privateBeta) await betaApi("sign-out", {});
    finishRecovery();
    clearWorkspace();
  }
  useEffect(() => {
    let active = true;
    let cleanup = () => {};
    configure().then(async (c) => {
      if (!active) return;
      setConfig(c);
      const auth = getAuth();
      if (auth) {
        let openedUser: string | null = null;
        const openSession = (session: Session | null, invited = true) => {
          if (!active || !session || authLinkError.current) return;
          if (recoveryGate.current) {
            openedUser = session.user.id;
            setAccountEmail(session.user.email || "");
            setPasswordRecovery(true);
            return;
          }
          if (openedUser === session.user.id) return;
          openedUser = session.user.id;
          clearWorkspace();
          setAccountEmail(session.user.email || "");
          const metadata = session.user.user_metadata || {};
          const agency = [metadata.business_name, metadata.company_name, metadata.organization_name, metadata.agency_name].find(value => typeof value === "string" && value.trim());
          const agencyName = typeof agency === "string" ? agency.trim().slice(0, 160) : "";
          setAccountAgencyName(agencyName);
          setBidsOpen(new URLSearchParams(window.location.search).get("workspace") === "bids");
          setEntered(true);
          // A report requested before sign-in (email link) opens once the account is ready.
          const pending = takePendingReport();
          if (new URLSearchParams(window.location.search).has("report")) {
            const url = new URL(window.location.href);
            url.searchParams.delete("report");
            window.history.replaceState(null, "", url.pathname + url.search);
          }
          if (pending) void openReport(pending, agencyName);
          setProjectsOn(showProjects.current && invited);
          if (!showProjects.current || !invited) return;
          setProjectLoading(true);
          const generation = workspaceGeneration.current;
          setTimeout(() => {
            if (active && generation === workspaceGeneration.current) void run("Opening workspace", loadProjects);
          }, 0);
        };
        const useInvitations = import.meta.env.PROD || c.private_beta === true;
        let sessionQueue = Promise.resolve();
        let currentToken: string | null = null;
        function activate(session: Session | null) {
          if (!useInvitations) { openSession(session); return; }
          const token = session?.access_token || null;
          if (currentToken === token) return;
          currentToken = token;
          sessionQueue = sessionQueue.then(async () => {
            if (!active || currentToken !== token) return;
            if (!token) {
              await betaApi("sign-out", {}, "");
              return;
            }
            const verified = await betaApi<{ invited?: boolean }>("session", {}, token);
            if (active && currentToken === token) openSession(session, verified.invited === true);
          }).catch(error => {
            if (!active || currentToken !== token) return;
            currentToken = null;
            openedUser = null;
            clearWorkspace();
            setError(error instanceof Error ? error.message : "Beta access is unavailable.");
          });
        }
        const { data } = auth.auth.onAuthStateChange((event, session) => {
          if (event === "SIGNED_OUT") {
            openedUser = null;
            finishRecovery();
            clearWorkspace();
            activate(null);
            return;
          }
          if (event === "PASSWORD_RECOVERY") {
            openedUser = null;
            recoveryGate.current = true;
            clearWorkspace();
          }
          activate(session);
        });
        cleanup = () => data.subscription.unsubscribe();
        const session = await auth.auth.getSession();
        if (session.error || authLinkError.current || (recoveryGate.current && !session.data.session)) {
          authLinkError.current = false;
          finishRecovery();
          setError("This sign-in or recovery link is invalid or expired. Sign in with your password or request a new link.");
          return;
        }
        activate(session.data.session);
      }
    });
    return () => {
      active = false;
      cleanup();
    };
  }, []);
  useEffect(() => {
    if (!newOpen && !editIntent && !viewDoc && !geometryOpen && !editingFact && !accountOpen)
      return;
    const previous = document.activeElement as HTMLElement | null;
    const dialog = document.querySelector<HTMLElement>('[role="dialog"]');
    const focusable = () =>
      Array.from(
        dialog?.querySelectorAll<HTMLElement>(
          'button:not(:disabled), input:not(:disabled), textarea, select, a[href], [tabindex="0"]',
        ) || [],
      );
    focusable()[0]?.focus();
    const handle = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setNewOpen(false);
        setEditIntent(false);
        setGeometryOpen(false);
        setEditingFact(null);
        setViewDoc(null);
        setAccountOpen(false);
      }
      if (event.key === "Tab") {
        const controls = focusable(),
          first = controls[0],
          last = controls.at(-1);
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }
    };
    document.addEventListener("keydown", handle);
    return () => {
      document.removeEventListener("keydown", handle);
      previous?.focus();
    };
  }, [newOpen, editIntent, viewDoc, geometryOpen, editingFact, accountOpen]);
  async function run(label: string, fn: () => Promise<void>) {
    const generation = workspaceGeneration.current;
    setBusy(label);
    setError("");
    try {
      await fn();
    } catch (e) {
      if (generation === workspaceGeneration.current) setError(e instanceof Error ? e.message : String(e));
    } finally {
      if (generation === workspaceGeneration.current) setBusy("");
    }
  }
  async function loadProjects() {
    const generation = workspaceGeneration.current;
    setProjectLoading(true);
    setLoadingProjectName("your workspace");
    try {
      const r = await request<{ projects: Project[] }>("/projects");
      if (generation !== workspaceGeneration.current) return;
      setProjects(r.projects);
      if (r.projects.length) await loadProject(r.projects[0]);
    } finally {
      if (generation === workspaceGeneration.current) setProjectLoading(false);
    }
  }
  const [selectedWorkflowNode, setSelectedWorkflowNode] = useState<string>();
  async function loadProject(p: Project) {
    const generation = workspaceGeneration.current;
    if (p.id !== project?.id) { setSelectedWorkflowNode(undefined); setEditingName(false); }
    setProjectLoading(true);
    setLoadingProjectName(p.name);
    setSelected(new Set());
    try {
      const base = `/projects/${p.id}`;
      const [c, d, f, a, m] = await Promise.all([
        request(base + "/candidates"),
        request(base + "/documents"),
        request(base + "/review"),
        request(base + "/assessment"),
        request(base + "/comments"),
      ]);
      if (generation !== workspaceGeneration.current) return;
      setCandidates(c.candidates || []);
      setCoverage(c.coverage || []);
      setDocuments(d.documents || []);
      setFacts(f.facts || []);
      setAssessment(a);
      setComments(m.comments || []);
      setProject(p);
    } finally {
      if (generation === workspaceGeneration.current) setProjectLoading(false);
    }
  }
  function enterDemo() {
    setSampleMode(true);
    setSample(true);
    setEntered(true);
    run("Opening sample", loadProjects);
  }
  function enterLocal() {
    setSampleMode(false);
    setSample(false);
    setEntered(true);
    run("Opening workspace", loadProjects);
  }
  async function poll(p: Project, queued: Job[]) {
    const generation = workspaceGeneration.current;
    setJobs(queued);
    for (let attempt = 0; attempt < 180; attempt++) {
      if (generation !== workspaceGeneration.current) return;
      const current = await Promise.all(
        queued.map((j) => request<Job>("/jobs/" + j.id)),
      );
      if (generation !== workspaceGeneration.current) return;
      setJobs(current);
      if (
        current.every((j) =>
          ["completed", "failed", "cancelled", "manual_access"].includes(
            j.status,
          ),
        )
      ) {
        await loadProject(await request("/projects/" + p.id));
        return;
      }
      if (attempt % 5 === 0) {
        try {
          const progress = await request<{ documents: DocumentRecord[] }>(
            `/projects/${p.id}/documents`,
          );
          if (generation === workspaceGeneration.current) setDocuments(progress.documents || []);
        } catch {
          // Retain the last known coverage if this optional refresh fails.
          // Job polling remains authoritative and continues independently.
        }
      }
      await new Promise((r) => setTimeout(r, 2000));
    }
    if (generation !== workspaceGeneration.current) return;
    setNotice(
      "Processing continues in the background. Refresh this project to see the latest results.",
    );
  }
  async function discover() {
    if (!project) return;
    await run("Searching public records", async () => {
      const j = await request<Job>(
        `/projects/${project.id}/discover`,
        "POST",
        {},
      );
      setTab("Records");
      await poll(project, [j]);
    });
  }
  async function importSelected() {
    if (!project || !selected.size) return;
    await run("Importing selected records", async () => {
      const r = await request(
        ` /projects/${project.id}/imports`.trim(),
        "POST",
        { candidate_ids: [...selected], idempotency_key: crypto.randomUUID() },
      );
      setSelected(new Set());
      await poll(project, r.jobs || []);
    });
  }
  async function reclassifyFacts() {
    if (!project || sample) return;
    await run("Classifying existing facts", async () => {
      const result = await request(`/projects/${project.id}/review`);
      const updated: Fact[] = result.facts || [];
      setFacts(updated);
      setNotice(`Reclassified ${updated.length} retained facts using current rules. No documents reprocessed and no review decisions changed.`);
    });
  }
  async function reviewFact(f: Fact, status: string) {
    if (!project) return;
    await run("Saving evidence review", async () => {
      const p = await request(`/projects/${project.id}/revisions`, "POST", {
        expected_revision: project.current_revision,
        facts: [{ id: f.id, value: f.value, review_status: status }],
        notes: `${status}: ${f.key || f.name}`,
      });
      // Keep the workspace mounted while refreshing only affected evidence.
      setProject(p);
      setProjects(items => items.map(item => item.id === p.id ? p : item));
      setFacts(items => items.map(item => item.id === f.id ? { ...item, review_status: status } : item));
      setAssessment(null);
      const [review, nextAssessment] = await Promise.all([
        request(`/projects/${p.id}/review`),
        request(`/projects/${p.id}/assessment`),
      ]);
      setFacts(review.facts || []);
      setAssessment(nextAssessment);
    });
  }
  async function saveProjectName(e: FormEvent) {
    e.preventDefault();
    if (!project || !projectName.trim()) return;
    await run("Saving project name", async () => {
      const updated = await request<Project>(`/projects/${project.id}`, "PATCH", { name: projectName.trim() });
      setProject(updated);
      setProjects(items => items.map(item => item.id === updated.id ? updated : item));
      setEditingName(false);
    });
  }
  async function upload(file: File) {
    if (!project) return;
    await run("Uploading document", async () => {
      if (sample)
        throw Error(
          "Sample mode does not store real files. Connect the workspace to upload.",
        );
      const maxBytes = Number(config?.max_pdf_bytes) || 250 * 1024 * 1024;
      if (file.size > maxBytes)
        throw Error(
          `This workspace supports PDFs up to ${Math.floor(maxBytes / (1024 * 1024))} MiB.`,
        );
      if (!file.name.toLowerCase().endsWith(".pdf"))
        throw Error("Choose a PDF document.");
      if (config?.mode === "supabase") {
        const session = await getAuth()?.auth.getSession();
        const token = session?.data.session?.access_token;
        if (!token) throw Error("Sign in again to upload.");
        const uploadKey = `davapprove-upload:${session!.data.session!.user.id}:${project.id}:${file.name}:${file.size}:${file.lastModified}`;
        const saved = localStorage.getItem(uploadKey);
        const init = saved
          ? JSON.parse(saved)
          : await request(`/projects/${project.id}/upload-init`, "POST", {
              filename: file.name,
              size: file.size,
            });
        localStorage.setItem(uploadKey, JSON.stringify(init));
        await new Promise<void>((resolve, reject) => {
          const task = new TusUpload(file, {
            endpoint: init.resumable_endpoint,
            fingerprint: async () => uploadKey,
            headers: { Authorization: `Bearer ${token}` },
            metadata: {
              bucketName: init.bucket,
              objectName: init.path,
              contentType: "application/pdf",
              cacheControl: "3600",
            },
            chunkSize: 6 * 1024 * 1024,
            retryDelays: [0, 3000, 5000, 10000],
            uploadDataDuringCreation: true,
            removeFingerprintOnSuccess: true,
            onProgress: (sent, total) =>
              setBusy(`Uploading PDF · ${Math.round((sent / total) * 100)}%`),
            onError: reject,
            onSuccess: () => resolve(),
          });
          task
            .findPreviousUploads()
            .then((prior) => {
              if (prior.length) task.resumeFromPreviousUpload(prior[0]);
              task.start();
            })
            .catch(reject);
        });
        await request(`/projects/${project.id}/upload-complete`, "POST", {
          id: init.id,
          filename: file.name,
        });
        localStorage.removeItem(uploadKey);
      } else {
        const form = new FormData();
        form.append("file", file);
        await request(`/projects/${project.id}/uploads`, "POST", form);
      }
      await loadProject(project);
      setNotice(
        "Document uploaded. Processing status will appear in your records.",
      );
    });
  }
  async function openDocument(d: DocumentRecord, page?: number) {
    await run("Opening private document", async () => {
      if (sample)
        throw Error(
          "This is a synthetic sample record; no real PDF is attached.",
        );
      const url = await documentUrl(project!.id, d.id);
      setViewDoc({
        title: d.title || d.filename || "Document",
        url: page ? `${url.split("#")[0]}#page=${page}` : url,
      });
    });
  }
  const loading = (
    <div className="loading">
      <LoaderCircle className="spin" /> Loading view…
    </div>
  );
  const activeJobs = jobs.filter(
    (j) =>
      !["completed", "failed", "cancelled", "manual_access"].includes(j.status),
  );
  const importable = candidates.filter(
    (c) =>
      (c.document_url || c.access === "automated") &&
      c.access_method !== "manual",
  );
  const knownBytes = candidates
    .filter((c) => selected.has(c.id))
    .reduce((n, c) => n + (c.size_bytes || 0), 0);
  const [reviewView, setReviewView] = useState("review_now");
  const reviewBucket = (f: Fact) => f.classification?.bucket || (!["accepted", "rejected"].includes(f.review_status || "") ? "review_now" : "resolved");
  const visibleFacts = facts.filter(f => reviewView === "all" ||
    (["direct", "unknown"].includes(reviewView)
      ? reviewBucket(f) === "review_now" && (f.classification?.relevance || "unknown") === reviewView
      : reviewBucket(f) === reviewView));
  const reviewCount = (bucket: string) => facts.filter(f => reviewBucket(f) === bucket).length;
  const directCount = facts.filter(f => reviewBucket(f) === "review_now" && f.classification?.relevance === "direct").length;
  const unknownCount = facts.filter(f => reviewBucket(f) === "review_now" && (!f.classification || f.classification.relevance === "unknown")).length;
  const unreviewed = facts.filter(
    (f) => f.review_status !== "accepted" && f.review_status !== "rejected" && (!f.classification || f.classification.bucket === "review_now"),
  );
  const homeownerRoute = /^\/homeowner\/?$/.test(window.location.pathname);
  if (!entered && !passwordRecovery && (homeownerRoute || privateBeta || !projectsOn))
    return <Landing audience={homeownerRoute ? "homeowner" : "pro"} config={config} error={error} notice={notice} />;
  if (!entered || passwordRecovery)
    return (
      <div className="welcome">
        <div className="welcome-art">
          <Brand />
          <div className="contours" />
          <div className="welcome-copy">
            <span className="eyebrow">
              A clearer path from parcel to project
            </span>
            <h1>
              Understand your site.
              <br />
              Plan your next move.
            </h1>
            <p>
              Bring property records, site constraints and permitting
              dependencies into one considered workspace.
            </p>
            <div className="welcome-features">
              <span>
                <Layers size={18} /> Evidence, in context
              </span>
              <span>
                <GitBranch size={18} /> A connected workflow
              </span>
            </div>
          </div>
          <div className="welcome-bottom">
            KITSAP COUNTY + POULSBO <span>RESIDENTIAL PILOT</span>
          </div>
        </div>
        <div className="welcome-form">
          <Badge tone="green">Private beta</Badge>
          <h2>
            Welcome to your
            <br />
            project workspace.
          </h2>
          {passwordRecovery ? <>
            <p>Choose a new password for {accountEmail || "your account"}.</p>
            <PasswordForm onSaved={() => { finishRecovery(); enterLocal(); setNotice("Password updated."); }} />
            <button className="text-button" onClick={() => run("Signing out", leaveWorkspace)}>Cancel and sign out</button>
          </> : <>
            <p>Sign in with your email and password, or create a beta account.</p>
            <AuthPanel available={!!config?.authAvailable} emailEnabled={!!config?.email_delivery_enabled} />
          </>}
          {notice && <p className="notice">{notice}</p>}
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          {config && !config.authAvailable && (
            <p className="small muted">
              Live sign-in is awaiting the connected deployment.
            </p>
          )}
          {!passwordRecovery && <><div className="or">
            <span />
            or explore first
            <span />
          </div>
          <a className="primary full bid-entry" href="/bid-assistant/index.html?public=1">Start a bid assessment <ArrowUpRight size={17} /></a>
          <p className="small muted">Public parcel screening. Sign in to save bids and share them with collaborators.</p>
          <button className="secondary full" onClick={enterDemo}>
            Explore the sample project
            <ArrowUpRight size={17} />
          </button>
          <p className="small muted">
            A clearly labeled, interactive example. No real property assessment.
          </p>
          {config?.mode === "demo" && (
            <button className="text-button" onClick={enterLocal}>
              Open local development workspace →
            </button>
          )}
          </>}
          <div className="privacy">
            <ShieldCheck size={17} /> Project documents stay private to your
            team.
          </div>
        </div>
      </div>
    );
  return (
    <div className="app">
      <aside className="sidebar">
        <Brand />
        <div className="workspace-name">
          <span className="avatar">D</span>
          <div>
            Project workspace
            <small>{sample ? "Sample studio" : "Your studio"}</small>
          </div>
          <ChevronDown size={14} />
        </div>
        <div className="sidebar-label">WORKSPACE</div>
        {!projectsOn ? <>
          <button className={`nav-item ${!bidsOpen ? "active" : ""}`} aria-current={!bidsOpen ? "page" : undefined} onClick={() => navigateWorkspace("projects")}>
            <Search size={18} /> New estimate
          </button>
          <button className={`nav-item ${bidsOpen ? "active" : ""}`} aria-current={bidsOpen ? "page" : undefined} onClick={() => navigateWorkspace("bids")}>
            <FileText size={18} /> Saved reports
          </button>
          <button className="nav-item" onClick={() => setPricing({ mode: "info", audience: "pro" })}>
            <Compass size={18} /> Pricing
          </button>
        </> : <>
        <button className={`nav-item ${!bidsOpen ? "active" : ""}`} aria-current={!bidsOpen ? "page" : undefined} onClick={() => navigateWorkspace("projects")}>
          <FolderOpen size={18} />
          Projects<span>{projects.length}</span>
        </button>
        <button className={`nav-item ${bidsOpen ? "active" : ""}`} aria-current={bidsOpen ? "page" : undefined} onClick={() => navigateWorkspace("bids")}>
          <Compass size={18} /> Bids &amp; assessments
        </button>
        <button className="nav-item" onClick={() => { navigateWorkspace("projects"); setNewOpen(true); }}>
          <Plus size={18} />
          New project
        </button>
        <div className="sidebar-label project-label">YOUR PROJECTS</div>
        {projects.map((p) => (
          <button
            key={p.id}
            className={`project-nav ${!bidsOpen && project?.id === p.id ? "selected" : ""}`}
            aria-current={!bidsOpen && project?.id === p.id ? "page" : undefined}
            disabled={!!busy}
            onClick={() => { navigateWorkspace("projects"); setTab("Overview"); run("Loading project", () => loadProject(p)); }}
          >
            <span className="project-dot" />
            <span>
              {p.name}
              <small>{labelJurisdiction(p.jurisdiction)}</small>
            </span>
          </button>
        ))}
        </>}
        <div className="sidebar-footer">
          <a className="nav-item" href="https://research.davapprove.com/research/">Research &amp; Updates</a>
          <a className="nav-item" href="https://research.davapprove.com/permit-statistics/">Washington statistics</a>
          <div className="pilot-label">
            <Leaf size={16} />
            <span>
              Built for a better
              <br />
              starting point.
            </span>
          </div>
          {!sample && config?.authAvailable && <button className="nav-item" onClick={() => setAccountOpen(true)}><ShieldCheck size={16} />Account & password</button>}
          <button
            className="nav-item"
            disabled={!!busy}
            onClick={() => run("Signing out", leaveWorkspace)}
          >
            <LogOut size={16} />
            Leave workspace
          </button>
        </div>
      </aside>
      <div className="main">
        <header className="topbar">
          <div>
            {projectsOn ? <>
            <button className="workspace-breadcrumb" aria-label="Return to projects" onClick={() => navigateWorkspace("projects")}>Projects</button>
            <ChevronRight size={14} />
            <span>{bidsOpen ? "Bids & assessments" : project?.name || "Projects"}</span>
            </> : <span>{bidsOpen ? "Saved reports" : "New estimate"}</span>}
          </div>
          <div>
            <Badge tone={sample ? "amber" : "green"}>
              {bidsOpen || !projectsOn ? "EARLY BID · PUBLIC MAPS" : sample
                ? "SAMPLE · SYNTHETIC DATA"
                : config?.mode === "demo"
                  ? "LOCAL DEVELOPMENT"
                  : "PRIVATE BETA"}
            </Badge>
            <span className="user-avatar">{sample ? "DS" : "You"}</span>
          </div>
        </header>
        <nav className="mobile-workspace-nav" aria-label="Workspace navigation">
          {projectsOn ? <>
          <button aria-current={!bidsOpen ? "page" : undefined} onClick={() => navigateWorkspace("projects")}><FolderOpen size={16} />Project dashboard</button>
          <button aria-current={bidsOpen ? "page" : undefined} onClick={() => navigateWorkspace("bids")}><Compass size={16} />Bid workspace</button>
          <button onClick={() => { navigateWorkspace("projects"); setNewOpen(true); }}><Plus size={16} />Create project</button>
          </> : <>
          <button aria-current={!bidsOpen ? "page" : undefined} onClick={() => navigateWorkspace("projects")}><Search size={16} />New estimate</button>
          <button aria-current={bidsOpen ? "page" : undefined} onClick={() => navigateWorkspace("bids")}><FileText size={16} />Saved reports</button>
          </>}
          {!sample && config?.authAvailable && <button onClick={() => setAccountOpen(true)}><ShieldCheck size={16} />Account</button>}
          <button disabled={!!busy} onClick={() => run("Signing out", leaveWorkspace)}><LogOut size={16} />{sample ? "Leave sample" : "Sign out"}</button>
          {projectsOn && projects.length > 1 && <label className="mobile-project-picker">Project
            <select aria-label="Switch project" value={project?.id || ""} disabled={!!busy} onChange={event => {
              const nextProject = projects.find(item => item.id === event.target.value);
              if (nextProject) { navigateWorkspace("projects"); setTab("Overview"); run("Loading project", () => loadProject(nextProject)); }
            }}>
              {!project && <option value="">Choose a project</option>}
              {projects.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </label>}
        </nav>
        {sample && !bidsOpen && (
          <div className="sample-strip">
            You’re exploring an illustrative project. Records, geometry and
            results are synthetic; changes stay in this browser.
          </div>
        )}
        <main className={`content ${bidsOpen ? "bid-content" : ""}`}>
          {error && (
            <div role="alert" className="alert error">
              <AlertCircle size={18} />
              {error}
              <button aria-label="Dismiss error" onClick={() => setError("")}>
                <X size={16} />
              </button>
            </div>
          )}
          {notice && (
            <div className="alert notice">
              <CheckCircle2 size={18} />
              {notice}
              <button
                aria-label="Dismiss notification"
                onClick={() => setNotice("")}
              >
                <X size={16} />
              </button>
            </div>
          )}
          {(bidsOpen || bidWorkspaceVisited) && <div hidden={!bidsOpen}><BidWorkspace agencyName={accountAgencyName} accountKey={accountEmail} enabled={!sample && !!accountEmail} report={report} /></div>}
          {bidsOpen ? null : homeownerRoute ? (
            <HomeownerPage onFullReport={request => void openReport(request)} onPricing={() => setPricing({ mode: "info", audience: "homeowner" })} />
          ) : !projectsOn ? (
            <section className="estimate-workspace" aria-label="New estimate">
              <div className="estimate-workspace-heading"><span className="eyebrow">BEFORE YOU BID</span><h1>New estimate</h1>
                <p>Address and project in, permitting range out. Open the full report to get every agency, study and fee with its source.</p></div>
              <EstimateFlow audience="pro" onFullReport={request => void openReport(request)} onPricing={() => setPricing({ mode: "info", audience: "pro" })} />
            </section>
          ) : projectLoading ? (
            <section
              className="project-loading panel"
              role="status"
              aria-live="polite"
              aria-busy="true"
            >
              <span className="loading-symbol">
                <LoaderCircle className="spin" size={24} />
              </span>
              <span className="eyebrow">OPENING PROJECT WORKSPACE</span>
              <h2>Loading {loadingProjectName}.</h2>
              <p>
                Gathering your records, evidence reviews and current assessment.
                Counts and results will appear together when ready.
              </p>
              <div className="loading-skeleton" aria-hidden="true">
                <i />
                <i />
                <i />
              </div>
            </section>
          ) : project ? (
            <>
              {!sample && <WorkspaceSharing key={project.id} id={project.id} />}
              <div className="project-heading">
                <div>
                  <div className="eyebrow">
                    <MapPin size={14} />
                    {labelJurisdiction(project.jurisdiction)}
                  </div>
                  {editingName ? (
                    <form onSubmit={saveProjectName} className="project-name-editor">
                      <label>Project name
                        <input autoFocus required maxLength={160} value={projectName} onChange={e => setProjectName(e.target.value)} onKeyDown={e => { if (e.key === "Escape") setEditingName(false); }} placeholder="Address, client or builder name" />
                      </label>
                      <button className="primary" disabled={!!busy || !projectName.trim()}>Save name</button>
                      <button type="button" className="secondary" disabled={!!busy} onClick={() => setEditingName(false)}>Cancel</button>
                    </form>
                  ) : (
                    <>
                      <h1>{project.name}</h1>
                      <button className="text-button" disabled={!!busy} onClick={() => { setProjectName(project.name); setEditingName(true); }}>Edit project name</button>
                    </>
                  )}
                  <div className="project-meta">
                    <span>Parcel {project.parcel_number}</span>
                    <i />{" "}
                    <span>
                      {human(project.intent?.project_type || "Residential")}
                    </span>
                    <i />
                    <span>Revision {project.current_revision}</span>
                  </div>
                </div>
                <div className="heading-actions">
                  <button className="secondary" onClick={() => window.print()}>
                    <Printer size={16} />
                    Briefing
                  </button>
                  <button
                    className="primary"
                    disabled={!!busy}
                    onClick={discover}
                  >
                    {busy ? (
                      <LoaderCircle className="spin" size={16} />
                    ) : (
                      <Search size={16} />
                    )}
                    Find records
                  </button>
                </div>
              </div>
              <div className="tabs" role="tablist" aria-label="Project views">
                {tabs.map((t) => (
                  <button
                    role="tab"
                    aria-selected={tab === t}
                    className={tab === t ? "active" : ""}
                    onClick={() => setTab(t)}
                    key={t}
                  >
                    {t}
                    {t === "Records" && documents.length > 0 && (
                      <span>{documents.length}</span>
                    )}
                  </button>
                ))}
                <button
                  className="refresh"
                  aria-label="Refresh project"
                  disabled={!!busy}
                  onClick={() => run("Refreshing", () => loadProject(project))}
                >
                  <RefreshCw size={15} />
                </button>
              </div>
              {activeJobs.length > 0 && (
                <div className="job-progress">
                  <LoaderCircle className="spin" size={16} />
                  {busy || "Processing"}
                  <span>
                    {activeJobs
                      .map((j) => human(j.stage || j.status))
                      .join(" · ")}
                  </span>
                  {!sample && (
                    <button
                      className="text-button"
                      onClick={() =>
                        Promise.all(
                          activeJobs.map((j) =>
                            request("/jobs/" + j.id + "/cancel", "POST", {}),
                          ),
                        ).catch((e) => setError(e.message))
                      }
                    >
                      Cancel
                    </button>
                  )}
                </div>
              )}
              {jobs
                .filter((j) => ["failed", "manual_access"].includes(j.status))
                .map((j) => (
                  <div className="alert error" key={j.id}>
                    <AlertCircle size={17} />
                    <span>{human(j.error || j.stage || j.status)}</span>
                    {!sample && (
                      <button
                        className="text-button"
                        disabled={!!busy}
                        onClick={() =>
                          run("Retrying", async () => {
                            const next = await request(
                              "/jobs/" + j.id + "/retry",
                              "POST",
                              {},
                            );
                            await poll(project, [next]);
                          })
                        }
                      >
                        Retry
                      </button>
                    )}
                  </div>
                ))}
              {tab === "Overview" && (
                <>
                  <div className="summary-cards">
                    <div>
                      <span className="stat-icon">
                        <FileText size={19} />
                      </span>
                      <p>
                        Project evidence
                        <strong>
                          {documents.length}
                          <small>documents imported</small>
                        </strong>
                      </p>
                    </div>
                    <div>
                      <span className="stat-icon amber-icon">
                        <Clock size={19} />
                      </span>
                      <p>
                        Needs your attention
                        <strong>
                          {unreviewed.length}
                          <small>facts to review</small>
                        </strong>
                      </p>
                    </div>
                    <div>
                      <span className="stat-icon">
                        <GitBranch size={19} />
                      </span>
                      <p>
                        Next steps
                        <strong>
                          {assessment?.actions?.length || 0}
                          <small>coordination actions</small>
                        </strong>
                      </p>
                    </div>
                  </div>
                  <div className="overview-grid">
                    <section className="panel site-panel">
                      <div className="panel-heading">
                        <div>
                          <span className="eyebrow">YOUR SITE AT A GLANCE</span>
                          <h2>A place to start designing.</h2>
                        </div>
                        <button
                          className="text-button"
                          onClick={() => setTab("Site envelope")}
                        >
                          Explore site
                          <ArrowUpRight size={16} />
                        </button>
                      </div>
                      <Suspense fallback={loading}>
                        <ParcelMap
                          projectId={project.id}
                          parcel={project.parcel}
                          envelope={assessment?.envelope}
                          sample={sample}
                        />
                      </Suspense>
                      <div className="site-status">
                        <span className="status-dot amber-dot" />
                        <div>
                          <strong>
                            {human(
                              assessment?.envelope?.status ||
                                "Cannot determine",
                            )}
                          </strong>
                          <p>
                            {assessment?.envelope?.reason ||
                              "Gather and review site evidence before relying on an envelope."}
                          </p>
                        </div>
                      </div>
                    </section>
                    <section className="panel next-panel">
                      <div className="panel-heading">
                        <div>
                          <span className="eyebrow">THE PATH AHEAD</span>
                          <h2>What to resolve next</h2>
                        </div>
                        <Compass size={22} />
                      </div>
                      <Actions
                        items={(assessment?.actions || []).slice(0, 3)}
                      />
                      <button
                        className="text-button bottom-link"
                        onClick={() => setTab("Workflow")}
                      >
                        See the connected workflow
                        <ArrowRight size={16} />
                      </button>
                    </section>
                  </div>
                  <div className="bottom-grid">
                    <section className="panel">
                      <div className="panel-heading">
                        <h2>Project intent</h2>
                        <button
                          className="text-button"
                          onClick={() => {
                            setBedrooms(project.intent.bedrooms || 3);
                            setEditIntent(true);
                          }}
                        >
                          <SlidersHorizontal size={15} />
                          Edit
                        </button>
                      </div>
                      <dl className="intent-grid">
                        <div>
                          <dt>Project type</dt>
                          <dd>{human(project.intent.project_type)}</dd>
                        </div>
                        <div>
                          <dt>Bedrooms</dt>
                          <dd>{project.intent.bedrooms ?? "Unknown"}</dd>
                        </div>
                        <div>
                          <dt>Dwelling units</dt>
                          <dd>{project.intent.units ?? "Unknown"}</dd>
                        </div>
                        <div>
                          <dt>Wastewater</dt>
                          <dd>
                            {human(project.intent.wastewater || "unknown")}
                          </dd>
                        </div>
                      </dl>
                      <p className="small muted">
                        Changes create a new revision and identify work that
                        needs another look.
                      </p>
                    </section>
                    <section className="panel research-prompt">
                      <div className="round-icon">
                        <Search size={22} />
                      </div>
                      <div>
                        <h2>Your records. Your scope.</h2>
                        <p>
                          Discover what’s available, then choose which documents
                          to bring into the project.
                        </p>
                        <button
                          className="text-button"
                          onClick={discover}
                          disabled={!!busy}
                        >
                          Discover existing records
                          <ArrowRight size={16} />
                        </button>
                      </div>
                    </section>
                  </div>
                </>
              )}
              {tab === "Records" && (
                <>
                  <div className="section-heading">
                    <div>
                      <h2>Build your project’s evidence.</h2>
                      <p>
                        Find the records that matter. Import only what you
                        choose.
                      </p>
                    </div>
                    <label className="secondary upload">
                      <Upload size={16} />
                      Upload PDF ·{" "}
                      {Math.floor(
                        (Number(config?.max_pdf_bytes) || 250 * 1024 * 1024) /
                          (1024 * 1024),
                      )}{" "}
                      MiB max
                      <input
                        type="file"
                        accept="application/pdf"
                        onChange={(e) =>
                          e.target.files?.[0] && upload(e.target.files[0])
                        }
                      />
                    </label>
                  </div>
                  <div className="record-layout">
                    <div>
                      <section className="panel">
                        <div className="panel-heading">
                          <h2>
                            Discovered records{" "}
                            <span className="count">{candidates.length}</span>
                          </h2>
                          <button
                            className="text-button"
                            disabled={!importable.length}
                            onClick={() =>
                              setSelected(
                                selected.size === importable.length
                                  ? new Set()
                                  : new Set(importable.map((c) => c.id)),
                              )
                            }
                          >
                            {selected.size === importable.length &&
                            importable.length
                              ? "Clear selection"
                              : "Select all available"}
                          </button>
                        </div>
                        {!candidates.length ? (
                          <Empty title="Start with a record search">
                            Find existing information across public sources. No
                            documents are imported until you select them.
                            <button
                              className="primary"
                              onClick={discover}
                              disabled={!!busy}
                            >
                              <Search size={16} />
                              Find records
                            </button>
                          </Empty>
                        ) : (
                          candidates.map((c) => (
                            <div
                              className={`record-row ${selected.has(c.id) ? "checked" : ""}`}
                              key={c.id}
                            >
                              <input
                                type="checkbox"
                                aria-label={`Select ${c.title}`}
                                disabled={
                                  (!c.document_url &&
                                    c.access !== "automated") ||
                                  c.access_method === "manual"
                                }
                                checked={selected.has(c.id)}
                                onChange={(e) =>
                                  setSelected((prev) => {
                                    const next = new Set(prev);
                                    if (e.target.checked) next.add(c.id);
                                    else next.delete(c.id);
                                    return next;
                                  })
                                }
                              />
                              <span className="file-icon">
                                <FileText size={21} />
                              </span>
                              <div className="record-info">
                                <strong>{c.title}</strong>
                                <div>
                                  {c.source} · {c.record_date || "Date unknown"}
                                </div>
                                <p>
                                  {c.match_reason ||
                                    "Parcel association needs review"}
                                </p>
                                <Badge
                                  tone={
                                    c.access_method === "manual"
                                      ? "amber"
                                      : "neutral"
                                  }
                                >
                                  {human(
                                    c.status || c.access_method || "candidate",
                                  )}
                                </Badge>
                              </div>
                              {safeUrl(c.url) && (
                                <a
                                  className="icon-button"
                                  href={safeUrl(c.url)}
                                  target="_blank"
                                  rel="noreferrer"
                                  aria-label={`Open source for ${c.title}`}
                                >
                                  <ExternalLink size={16} />
                                </a>
                              )}
                            </div>
                          ))
                        )}
                        {candidates.length > 0 && (
                          <div className="import-bar">
                            <div>
                              <strong>{selected.size} selected</strong>
                              <small>
                                {(knownBytes / 1000000).toFixed(1)} MB known ·{" "}
                                {
                                  candidates.filter(
                                    (c) => selected.has(c.id) && !c.size_bytes,
                                  ).length
                                }{" "}
                                size unknown
                              </small>
                            </div>
                            <button
                              className="primary"
                              disabled={!selected.size || !!busy}
                              onClick={importSelected}
                            >
                              Import selected
                              <ArrowRight size={16} />
                            </button>
                          </div>
                        )}
                      </section>
                      <section className="panel imported-panel">
                        <div className="panel-heading">
                          <h2>Project documents</h2>
                          <Badge>{documents.length} imported</Badge>
                        </div>
                        {!documents.length ? (
                          <p className="muted pad">
                            Selected imports and uploaded PDFs will appear here.
                          </p>
                        ) : (
                          documents.map((d) => (
                            <div className="document-entry" key={d.id}>
                              <button
                                className="document-row"
                                onClick={() => openDocument(d)}
                              >
                                <FileText size={19} />
                                <span>
                                  <strong>{d.title || d.filename}</strong>
                                  <small>
                                    {human(d.status || "imported")} ·{" "}
                                    {d.page_count || "?"} pages
                                  </small>
                                </span>
                                <ArrowUpRight size={16} />
                              </button>
                              <DocumentCoverage
                                processing={d.ai_processing}
                                resuming={!!busy}
                                onResume={
                                  sample
                                    ? undefined
                                    : () =>
                                        run(
                                          "Resuming document processing",
                                          async () => {
                                            const job = await request<Job>(
                                              `/projects/${project.id}/documents/${d.id}/process`,
                                              "POST",
                                              {},
                                            );
                                            await poll(project, [job]);
                                          },
                                        )
                                }
                              />
                            </div>
                          ))
                        )}
                      </section>
                    </div>
                    <aside className="records-aside">
                      <section className="panel">
                        <div className="panel-heading">
                          <h2>Source coverage</h2>
                          <Layers size={18} />
                        </div>
                        {coverage.length ? (
                          coverage.map((c, i) => (
                            <div className="coverage-item" key={i}>
                              <span className="status-dot amber-dot" />
                              <div>
                                <strong>{human(c.source || c.name)}</strong>
                                <small>{human(c.status)}</small>
                                <p>
                                  {c.detail ||
                                    c.message ||
                                    c.reason ||
                                    "Results reflect this source and query only."}
                                </p>
                              </div>
                            </div>
                          ))
                        ) : (
                          <p className="muted pad">
                            Run discovery to see which sources were searched and
                            where assisted research is needed.
                          </p>
                        )}
                        <p className="coverage-note">
                          No results does not mean no requirements. Unselected
                          records remain gaps in your project evidence.
                        </p>
                      </section>
                      <section className="panel">
                        <div className="panel-heading">
                          <h2>Evidence exceptions</h2>
                          <Badge tone="amber">
                            {unreviewed.length} pending
                          </Badge>
                        </div>
                        <button className="secondary" disabled={!!busy || sample || !facts.length} onClick={reclassifyFacts}>Reclassify existing facts</button>
                        <p className="muted">Classification runs automatically on all stored facts when this project loads. Rerun it here without reimporting files or using AI processing allowance.</p>
                        <p className="muted">{facts.length} retained · {directCount} direct envelope · {unknownCount} uncertain relevance · {reviewCount("later")} later-stage · {reviewCount("history")} historical · {reviewCount("resolved")} resolved · {reviewCount("processing_pending")} awaiting automated verification. Conflicts stay in Resolve now.</p>
                        <label>Review focus <select aria-label="Review focus" value={reviewView} onChange={e => setReviewView(e.target.value)}><option value="review_now">Resolve now · site envelope</option><option value="direct">Direct envelope evidence</option><option value="unknown">Uncertain relevance</option><option value="later">Later stages</option><option value="history">Earlier evidence</option><option value="resolved">Resolved evidence</option><option value="processing_pending">Awaiting automated verification</option><option value="all">All retained facts</option></select></label>
                        <p className="muted">{visibleFacts.length} shown. Source-supported extractions can be resolved automatically. Geometry, applicability and agency decisions remain separate.</p>
                        {!facts.length ? (
                          <p className="muted pad">
                            Extracted facts appear after documents are imported
                            and processed.
                          </p>
                        ) : (
                          visibleFacts.map((f) => (
                            <div className="fact" key={f.id}>
                              <strong>
                                {human(f.key || f.name || "Extracted fact")}
                              </strong>
                              <div className="fact-value">{human(f.value)}</div>
                              {f.classification && <p className="muted">{f.classification.reason} {f.classification.authority === "agency_approved_scope" && "Agency approval recorded for a specific scope; extraction and current applicability still require review."}</p>}
                              {f.machine_validation?.verdict?.reason && <p className="muted">Source check: {f.machine_validation.verdict.reason}</p>}
                              {f.verification_exception?.reason && <p className="muted">Processing exception: {f.verification_exception.reason}</p>}
                              <FactEvidence
                                fact={f}
                                document={documents.find(
                                  (d) => d.id === f.document_id,
                                )}
                                onOpen={
                                  documents.some((d) => d.id === f.document_id)
                                    ? () =>
                                        openDocument(
                                          documents.find(
                                            (d) => d.id === f.document_id,
                                          )!,
                                          f.page ??
                                            f.page_number ??
                                            f.source_region?.page,
                                        )
                                    : undefined
                                }
                              />

                              {!["accepted", "rejected"].includes(
                                f.review_status || "",
                              ) && (
                                <div className="fact-actions">
                                  <button
                                    className="secondary"
                                    disabled={!!busy}
                                    onClick={() => reviewFact(f, "accepted")}
                                  >
                                    <Check size={14} />
                                    Accept
                                  </button>
                                  <button
                                    className="text-button"
                                    disabled={!!busy}
                                    onClick={() => setEditingFact(f)}
                                  >
                                    Correct
                                  </button>
                                  <button
                                    className="text-button"
                                    disabled={!!busy}
                                    onClick={() => reviewFact(f, "rejected")}
                                  >
                                    Reject
                                  </button>
                                </div>
                              )}
                            </div>
                          ))
                        )}
                      </section>
                    </aside>
                  </div>
                </>
              )}
              {tab === "Site envelope" && (
                <>
                  <div className="section-heading">
                    <div>
                      <h2>Understand the opportunity. See the unknowns.</h2>
                      <p>
                        Preliminary screening for the current revision—not a
                        determination of buildability.
                      </p>
                    </div>
                    <Badge tone="amber">
                      {human(
                        assessment?.envelope?.status || "Cannot determine",
                      )}
                    </Badge>
                  </div>
                  <div className="envelope-layout">
                    <section className="panel large-map">
                      <Suspense fallback={loading}>
                        <ParcelMap
                          projectId={project.id}
                          parcel={project.parcel}
                          envelope={assessment?.envelope}
                          sample={sample}
                        />
                      </Suspense>
                    </section>
                    <section className="panel">
                      <div className="panel-heading">
                        <h2>What the map can tell you</h2>
                      </div>
                      <p className="pad">
                        {assessment?.envelope?.reason ||
                          "A reliable envelope requires reviewed boundaries, setbacks and constraint geometry."}
                      </p>
                      <button
                        className="secondary geometry-button"
                        onClick={() => setGeometryOpen(true)}
                      >
                        <Plus size={15} />
                        Add reviewed geometry
                      </button>
                      <div className="legend">
                        <span>
                          <i className="boundary" />
                          Parcel boundary · GIS screening
                        </span>
                        <span>
                          <i className="envelope-key" />
                          Reviewed exclusions / preliminary remainder
                        </span>
                      </div>
                      <h3 className="pad">Unresolved evidence</h3>
                      {[
                        ...(assessment?.envelope?.gaps || []),
                        ...(assessment?.coverage_gaps || []),
                      ].map((g, i) => (
                        <div className="gap" key={i}>
                          <AlertCircle size={16} />
                          <span>
                            {typeof g === "string" ? g : g.reason || g.title}
                          </span>
                        </div>
                      ))}
                      <div className="coverage-note">
                        Missing geometry is not assumed clear. Front, rear and
                        side lot lines require confirmation before applying
                        setbacks.
                      </div>
                    </section>
                  </div>
                  {!sample && <Suspense fallback={loading}><SheetAlignment key={project.id} project={project} documents={documents} onSaved={async p=>{await loadProject(p);setNotice("Sheet alignment saved in a new revision.");}} /></Suspense>}
                </>
              )}
              {tab === "Workflow" && (
                <>
                  <div className="section-heading">
                    <div>
                      <h2>A connected plan of action.</h2>
                      <p>
                        Evidence informs design. Legal prerequisites and
                        coordination recommendations remain distinct.
                      </p>
                    </div>
                    <Badge>Revision {project.current_revision}</Badge>
                  </div>
                  <div className="workflow-layout">
                    <section className="panel">
                      {assessment && (
                        <Suspense fallback={loading}>
                          <WorkflowGraph assessment={assessment} selectedId={selectedWorkflowNode} onSelect={setSelectedWorkflowNode} />
                        </Suspense>
                      )}
                      <div className="coverage-note">
                        This graph supports feasibility and coordination. It
                        does not authorize construction.
                      </div>
                    </section>
                    <section className="panel">
                      <div className="panel-heading">
                        <h2>Next actions</h2>
                      </div>
                      <Actions items={assessment?.actions || []} />
                    </section>
                  </div>
                  <div className="workflow-legend"><span className="status-red">Red: blocked / conflict</span><span className="status-yellow">Yellow: unknown / pending / review</span><span className="status-green">Green: identified / complete / not applicable</span></div>
                  <WorkflowEvidence node={assessment?.nodes.find(n => n.id === selectedWorkflowNode)} facts={facts} documents={documents} candidates={candidates} revision={assessment?.revision || project.current_revision} onOpen={openDocument} onRecords={() => setTab("Records")} />
                  <section className="panel node-list">
                    {assessment?.nodes.map((n) => (
                      <div key={n.id} className={`status-${statusTone(n.state || n.status || "unknown")}`}>
                        <span className="node-id">{n.id}</span>
                        <div>
                          <button className="text-button" onClick={() => setSelectedWorkflowNode(n.id)}>{n.title || n.label}</button>
                          <p>{n.reason || n.description}</p>
                        </div>
                        <Badge
                          tone={
                            /unknown|blocked|review/.test(n.state || n.status)
                              ? "amber"
                              : "neutral"
                          }
                        >
                          {human(n.state || n.status || "unknown")}
                        </Badge>
                      </div>
                    ))}
                  </section>
                </>
              )}
              {tab === "Activity" && (
                <div className="activity-layout">
                  <section className="panel">
                    <div className="panel-heading">
                      <h2>Project conversation</h2>
                      <MessageSquare size={19} />
                    </div>
                    <form
                      className="comment-form"
                      onSubmit={(e) => {
                        e.preventDefault();
                        run("Posting comment", async () => {
                          await request(
                            `/projects/${project.id}/comments`,
                            "POST",
                            {
                              body: comment,
                              revision: project.current_revision,
                            },
                          );
                          setComment("");
                          await loadProject(project);
                        });
                      }}
                    >
                      <label htmlFor="comment">Add context for your team</label>
                      <textarea
                        id="comment"
                        value={comment}
                        onChange={(e) => setComment(e.target.value)}
                        placeholder="A question, a design decision, or something to verify…"
                        required
                      />
                      <div>
                        <small>
                          Attached to revision {project.current_revision}
                        </small>
                        <button
                          className="primary"
                          disabled={!comment.trim() || !!busy}
                        >
                          Post comment
                          <ArrowRight size={16} />
                        </button>
                      </div>
                    </form>
                    {comments.length ? (
                      comments.map((c) => (
                        <div className="comment" key={c.id}>
                          <span className="user-avatar">
                            {sample ? "DS" : "•"}
                          </span>
                          <div>
                            <strong>
                              {c.author || "Project member"}{" "}
                              <small>· Revision {c.revision || 1}</small>
                            </strong>
                            <p>{c.body}</p>
                            <small>
                              {new Date(c.created_at).toLocaleString()}
                            </small>
                          </div>
                        </div>
                      ))
                    ) : (
                      <Empty title="Make the work easier to follow">
                        Keep questions and decisions alongside the revision they
                        refer to.
                      </Empty>
                    )}
                  </section>
                  <section className="panel">
                    <div className="panel-heading">
                      <h2>Current revision</h2>
                      <GitBranch size={18} />
                    </div>
                    <div className="revision-card">
                      <span>R{project.current_revision}</span>
                      <h3>A shared starting point.</h3>
                      <p>
                        Accepted inputs and design changes are recorded as
                        revisions. Historical documents and agency decisions
                        stay intact.
                      </p>
                    </div>
                  </section>
                </div>
              )}
            </>
          ) : (
            <div className="no-project">
              <Compass size={44} />
              <h1>
                Every good project starts
                <br />
                with understanding the site.
              </h1>
              <p>
                Create a project to begin researching a parcel in Kitsap County
                or Poulsbo.
              </p>
              <button className="primary" onClick={() => setNewOpen(true)}>
                <Plus size={16} />
                Start a project
              </button>
            </div>
          )}
          <footer className="content-footer">
            <span>DAVAPPROVE · RESEARCH & COORDINATION</span>
            <span>Evidence first. Decisions with context.</span>
          </footer>
        </main>
      </div>
      {newOpen && (
        <NewProject
          onClose={() => setNewOpen(false)}
          sample={sample}
          onCreated={async (p) => {
            setNewOpen(false);
            setProjects((prev) => [p, ...prev]);
            await loadProject(p);
            setTab("Overview");
          }}
        />
      )}
      {purchase && <PurchaseDialog request={purchase} authOrigin={String(config?.supabase_url || "")} onClose={closePurchase}
        onRetry={() => void openReport(purchase)} />}
      {pricing && <PricingDialog audience={pricing.audience} mode={pricing.mode} signedIn={!sample && !!accountEmail} onClose={closePricing}
        onContinue={pricing.request ? () => { const { request, agency } = pricing; setPricing(null); void openReport(request!, agency ?? accountAgencyName, true); } : undefined} />}
      {accountOpen && <div className="modal-backdrop">
        <section className="modal" role="dialog" aria-modal="true" aria-labelledby="account-title">
          <button className="close" aria-label="Close account settings" onClick={() => setAccountOpen(false)}><X /></button>
          <span className="eyebrow">YOUR ACCOUNT</span>
          <h2 id="account-title">Set or change your password.</h2>
          <p>{accountEmail}</p>
          <AccountBilling onDeleted={async () => { try { await leaveWorkspace(); } finally { clearWorkspace(); } }} />
          <PasswordForm onSaved={() => { setAccountOpen(false); setNotice("Password updated. Use your email and password next time you sign in."); }} />
        </section>
      </div>}
      {editIntent && project && (
        <div className="modal-backdrop">
          <section
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-title"
          >
            <button
              className="close"
              aria-label="Close"
              onClick={() => setEditIntent(false)}
            >
              <X />
            </button>
            <span className="eyebrow">DESIGN REVISION</span>
            <h2 id="edit-title">Adjust the project intent.</h2>
            <p>
              A bedroom change can affect wastewater capacity and related design
              work. Prior approvals are preserved.
            </p>
            <label>
              Proposed bedrooms
              <input
                type="number"
                min="0"
                max="30"
                value={bedrooms}
                onChange={(e) => setBedrooms(Number(e.target.value))}
              />
            </label>
            <button
              className="primary full"
              disabled={!!busy}
              onClick={() =>
                run("Saving revision", async () => {
                  const p = await request(
                    `/projects/${project.id}/revisions`,
                    "POST",
                    {
                      expected_revision: project.current_revision,
                      intent: { ...project.intent, bedrooms },
                      notes: "Updated proposed bedroom count",
                    },
                  );
                  await loadProject(p);
                  setEditIntent(false);
                  setNotice(
                    "New revision saved. Review the workflow for affected work.",
                  );
                })
              }
            >
              Save new revision
              <ArrowRight size={16} />
            </button>
          </section>
        </div>
      )}
      {editingFact && (
        <FactEditor
          fact={editingFact}
          onClose={() => setEditingFact(null)}
          onSave={async (f) => {
            await reviewFact(f, "accepted");
            setEditingFact(null);
          }}
        />
      )}
      {geometryOpen && project && (
        <GeometryEditor
          project={project}
          onClose={() => setGeometryOpen(false)}
          onSaved={async (p) => {
            await loadProject(p);
            setGeometryOpen(false);
            setNotice(
              "Reviewed geometry saved in a new revision. The envelope remains preliminary.",
            );
          }}
        />
      )}
      {viewDoc && (
        <div className="modal-backdrop">
          <section
            className="modal document-modal"
            role="dialog"
            aria-modal="true"
            aria-label={viewDoc.title}
          >
            <button
              className="close"
              aria-label="Close document"
              onClick={() => {
                if (viewDoc.url.startsWith("blob:"))
                  URL.revokeObjectURL(viewDoc.url);
                setViewDoc(null);
              }}
            >
              <X />
            </button>
            <h2>{viewDoc.title}</h2>
            <a href={viewDoc.url} target="_blank" rel="noreferrer">
              Open original PDF ↗
            </a>
            <iframe
              title={viewDoc.title}
              src={viewDoc.url}
              sandbox="allow-same-origin"
            />
          </section>
        </div>
      )}
    </div>
  );
}
function Brand() {
  return (
    <div className="brand">
      <span className="brand-mark">
        <Layers size={21} />
      </span>
      davapprove<span className="brand-period">.</span>
    </div>
  );
}
function Actions({ items }: { items: Json[] }) {
  return items.length ? (
    <div className="actions-list">
      {items.map((a, i) => (
        <div className="action-item" key={a.id || i}>
          <span className="action-number">
            {String(i + 1).padStart(2, "0")}
          </span>
          <div>
            <h3>{a.title || a.action || a.node_id}</h3>
            <p>{a.reason || a.description}</p>
            <div className="action-owner">
              {a.owner || a.discipline || "Project team"}
              <span>· {human(a.kind || a.type || "Review")}</span>
            </div>
            {safeUrl(a.source_url) && (
              <a href={safeUrl(a.source_url)} target="_blank" rel="noreferrer">
                View requirement ↗
              </a>
            )}
          </div>
        </div>
      ))}
    </div>
  ) : (
    <Empty title="Your next steps will appear here">
      Add parcel information and reviewed evidence to begin the workflow.
    </Empty>
  );
}
function NewProject({
  onClose,
  onCreated,
  sample,
}: {
  onClose: () => void;
  onCreated: (p: Project) => Promise<void>;
  sample: boolean;
}) {
  const [name, setName] = useState(""),
    [type, setType] = useState("new_house"),
    [bedrooms, setBedrooms] = useState("3"),
    [parcel, setParcel] = useState<Json | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function create() {
    setBusy(true);
    setError("");
    try {
      await onCreated(
        await request("/projects", "POST", {
          name,
          parcel_number: parcel?.parcel_number,
          parcel,
          intent: { project_type: type, bedrooms: Number(bedrooms), units: 1 },
        }),
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="modal-backdrop">
      <section
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="new-title"
      >
        <button
          className="close"
          aria-label="Close new project"
          onClick={onClose}
        >
          <X />
        </button>
        <span className="eyebrow">A NEW STARTING POINT</span>
        <h2 id="new-title">Let’s find your property.</h2>
        <p>
          Start with an address or parcel number. We’ll confirm the site before creating
          your workspace.
        </p>
        {sample && (
          <div className="alert notice">
            Sample mode: lookup returns illustrative geometry only.
          </div>
        )}
        <ParcelSearch sample={sample} onChange={() => setParcel(null)} onSelected={value => {
          setParcel(value);
          if (!name) setName("New residential project");
        }} />
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        {parcel && (
          <>
            <div className="parcel-confirmation">
              <MapPin size={21} />
              <div>
                <strong>
                  {parcel.address || parcel.site_address || parcel.parcel_number}
                </strong>
                <small>
                  {labelJurisdiction(parcel.jurisdiction || "unknown")}
                </small>
                <p>
                  Confirm this is the intended parcel. Public GIS does not
                  establish legal boundaries.
                </p>
              </div>
            </div>
            <label>
              Project name
              <input
                value={name}
                required
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <div className="form-row">
              <label>
                Project type
                <select value={type} onChange={(e) => setType(e.target.value)}>
                  <option value="new_house">New house</option>
                  <option value="adu">Accessory dwelling unit</option>
                  <option value="addition">Addition</option>
                </select>
              </label>
              <label>
                Bedrooms
                <input
                  type="number"
                  min="0"
                  max="30"
                  value={bedrooms}
                  onChange={(e) => setBedrooms(e.target.value)}
                />
              </label>
            </div>
            <button
              className="primary full"
              disabled={busy || !name.trim()}
              onClick={create}
            >
              Confirm parcel & create project
              <ArrowRight size={16} />
            </button>
          </>
        )}
      </section>
    </div>
  );
}
function GeometryEditor({
  project,
  onClose,
  onSaved,
}: {
  project: Project;
  onClose: () => void;
  onSaved: (p: Project) => Promise<void>;
}) {
  const [kind, setKind] = useState("constraint"),
    [discipline, setDiscipline] = useState("septic"),
    [designRevision, setDesignRevision] = useState(""),
    [sheet, setSheet] = useState(""),
    [installation, setInstallation] = useState("unknown"),
    [label, setLabel] = useState(""),
    [source, setSource] = useState(""),
    [geometry, setGeometry] = useState(""),
    [confirmed, setConfirmed] = useState(false),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  async function save(e: FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      let value = JSON.parse(geometry);
      if (value.type === "Feature") value = value.geometry;
      if (!["Polygon", "MultiPolygon"].includes(value.type))
        throw Error(
          "Provide a Polygon or MultiPolygon GeoJSON geometry in longitude/latitude.",
        );
      if (!safeUrl(source))
        throw Error("Add an HTTPS or HTTP source reference.");
      const changes: Json = {
        expected_revision: project.current_revision,
        notes: `Reviewer supplied ${kind}: ${label}`,
      };
      if (kind === "sketch") changes.geometry = value;
      else
        changes.constraints = [
          ...((project as any).constraints || []),
          {
            id: crypto.randomUUID(),
            label,
            discipline,
            role: kind === "design" ? "design" : kind === "reference" ? "reference" : "exclusion",
            design_revision: designRevision,
            sheet,
            installation_status: installation,
            work_stage: "design_coordination",
            geometry: value,
            source_url: source,
            review_status: kind === "design" ? "proposed" : "accepted",
            accuracy: "reviewer_supplied",
            review_note: "User confirmed source and coordinate system",
          },
        ];
      await onSaved(
        await request(`/projects/${project.id}/revisions`, "POST", changes),
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="modal-backdrop">
      <section
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="geometry-title"
      >
        <button
          className="close"
          aria-label="Close geometry editor"
          onClick={onClose}
        >
          <X />
        </button>
        <span className="eyebrow">REVIEWED SITE INPUT</span>
        <h2 id="geometry-title">Add geometry with context.</h2>
        <p>
          Use a surveyor or specialist’s GeoJSON. Coordinate order must be
          longitude, latitude (EPSG:4326). This does not verify a code
          requirement.
        </p>
        <form onSubmit={save}>
          <label>
            Geometry purpose
            <select value={kind} onChange={(e) => setKind(e.target.value)}>
              <option value="constraint">Known exclusion area / documented buffer</option>
              <option value="design">Proposed discipline design</option>
              <option value="reference">Located reference feature</option>
              <option value="sketch">Proposed footprint sketch</option>
            </select>
          </label>
          <label>Discipline<select value={discipline} onChange={e => setDiscipline(e.target.value)}>{["septic", "ecology", "civil", "utilities", "architecture", "survey"].map(d => <option key={d}>{d}</option>)}</select></label>
          <label>Source design revision<input required value={designRevision} onChange={e => setDesignRevision(e.target.value)} /></label>
          <label>Source sheet / page<input required value={sheet} onChange={e => setSheet(e.target.value)} /></label>
          <label>Installation evidence<select value={installation} onChange={e => setInstallation(e.target.value)}><option value="unknown">Unknown / not applicable</option><option value="design_only">Design only</option><option value="record_drawing">Installed — supported by record drawing</option></select></label>
          <label>
            Description
            <input
              required
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="e.g. Reviewed septic reserve area"
            />
          </label>
          <label>
            Source reference URL
            <input
              required
              type="url"
              value={source}
              onChange={(e) => setSource(e.target.value)}
              placeholder="https://…"
            />
          </label>
          <label>
            GeoJSON geometry
            <textarea
              required
              className="geo-input"
              value={geometry}
              onChange={(e) => setGeometry(e.target.value)}
              placeholder={'{"type":"Polygon","coordinates":[…]}'}
            />
          </label>
          <label className="check-label">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(e) => setConfirmed(e.target.checked)}
            />
            I have reviewed the source, location and coordinate system.
          </label>
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          <button className="primary full" disabled={!confirmed || busy}>
            Save geometry revision
            <ArrowRight size={16} />
          </button>
        </form>
      </section>
    </div>
  );
}
function FactEditor({
  fact,
  onClose,
  onSave,
}: {
  fact: Fact;
  onClose: () => void;
  onSave: (f: Fact) => Promise<void>;
}) {
  const [value, setValue] = useState(
      typeof fact.value === "string" ? fact.value : JSON.stringify(fact.value),
    ),
    [calibrationConfirmed, setCalibrationConfirmed] = useState(false),
    [error, setError] = useState(""),
    [saving, setSaving] = useState(false);
  return (
    <div className="modal-backdrop">
      <section
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="fact-title"
      >
        <button
          className="close"
          aria-label="Close fact correction"
          onClick={onClose}
        >
          <X />
        </button>
        <span className="eyebrow">EVIDENCE REVIEW</span>
        <h2 id="fact-title">Correct an extracted fact.</h2>
        <p>
          Check the original source before accepting a correction. A new
          revision will retain the prior value.
        </p>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setSaving(true);
            try {
              let parsed: any = value;
              if (typeof fact.value !== "string") parsed = JSON.parse(value);
              if (fact.key === "site_geometry" && calibrationConfirmed) {
                if (!parsed.geometry || parsed.calibration !== "automatic_control_fit") throw Error("A successful control fit is required before confirming placement.");
                parsed = { ...parsed, calibration: "reviewer_confirmed" };
              }
              await onSave({ ...fact, value: parsed });
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setSaving(false);
            }
          }}
        >
          <label>
            {human(fact.key || fact.name || "Fact value")}
            <input
              required
              value={value}
              onChange={(e) => setValue(e.target.value)}
            />
          </label>
          {fact.key === "site_geometry" && <label className="check-label"><input type="checkbox" checked={calibrationConfirmed} onChange={e => setCalibrationConfirmed(e.target.checked)} />I checked the original drawing, control coordinates, dimensions and site placement. Confirm the automatic calibration for envelope calculations.</label>}
          <FactEvidence fact={fact} />
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          <button className="primary full" disabled={saving}>
            Accept corrected value
            <Check size={16} />
          </button>
        </form>
      </section>
    </div>
  );
}
