import { assess, ClientError } from './assessment.mjs';

const idPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function id(value) {
  if (typeof value !== 'string' || !idPattern.test(value)) throw new ClientError('Invalid report reference.');
  return value;
}

async function reportRpc(env, name, args) {
  const key = env.BETA_EVENTS_SERVICE_KEY;
  const response = await fetch(env.SUPABASE_URL + '/rest/v1/rpc/' + name, {
    method: 'POST',
    headers: { apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new ClientError('Saved reports are temporarily unavailable. Please retry.', 503);
  if (name !== 'purge_beta_estimates') return response.json();
}

function stage(env, user, ref, draft) {
  return reportRpc(env, 'stage_beta_estimate', { account: user.id, estimate_ref: ref, snapshot: draft });
}

async function issue(env, user, ref, publisher, confirmed) {
  const result = await reportRpc(env, 'issue_beta_report', {
    account: user.id, estimate_ref: ref,
    publisher: typeof publisher === 'string' ? publisher.trim().slice(0, 160) : '',
    confirmed: confirmed === true,
  });
  if (result.status === 'forbidden') throw new ClientError('This account needs a beta invitation.', 403);
  return result;
}

export async function estimateWithReference(input, env, user, record) {
  const reference = crypto.randomUUID();
  const summary = await assess({ county: input.county, parcel: input.parcel, project: input.project }, {
    source: 'web', detailed: false, record,
    onScreened: async draft => {
      if (!(await stage(env, user, reference, draft))) throw new ClientError('Please run the estimate again.', 503);
    },
  });
  return { ...summary, estimate_ref: reference };
}

export async function issueFromEstimate(input, env, user) {
  const result = await issue(env, user, id(input.estimate_ref), input.publisher, input.confirmed);
  if (result.status === 'missing') throw new ClientError('This estimate has expired or is unavailable. Run the estimate again to open its report.', 404);
  return result;
}

async function savedBid(env, user, draftId) {
  const endpoint = new URL('/rest/v1/bids', env.SUPABASE_URL);
  endpoint.search = new URLSearchParams({ select: 'data', id: 'eq.' + id(draftId) });
  // Read using the tester's access token so the existing owner and collaborator policies apply.
  const response = await fetch(endpoint, {
    headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY, Authorization: 'Bearer ' + user.token },
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new ClientError('Saved reports are temporarily unavailable. Please retry.', 503);
  const [row] = await response.json();
  if (!row) throw new ClientError('This saved report is unavailable.', 404);
  return row.data;
}

async function renderSaved(input, env, user, record) {
  const saved = await savedBid(env, user, input.draft_id);
  const common = { county: saved.screening.pack_id, project: input.project ?? saved.project };
  if (input.refresh === true && !user.invited) {
    const { reportReference, reportAccess } = await import('./report-permissions.mjs');
    const ref = await reportReference(user,{...common,parcel:saved.parcel.parcel_key});
    if (!await reportAccess(env,user,ref)) throw new ClientError('Choose report access to refresh this parcel.',402);
  }
  const payload = input.refresh === true
    ? { ...common, parcel: String(saved.parcel.parcel_key) }
    : { ...common, snapshot: saved };
  return assess(payload, { source: 'web', detailed: true, record });
}

export async function openWorkspaceReport(input, env, user, record) {
  if (input.draft_id !== undefined) return renderSaved(input, env, user, record);

  // The workspace can also create a new assessment without first opening the estimate page.
  const reference = id(input.report_request);
  let receipt = await issue(env, user, reference, input.publisher, true);
  if (receipt.status === 'missing') {
    let staged = false;
    const result = await assess({ county: input.county, parcel: input.parcel, point: input.point, project: input.project }, {
      source: 'web', detailed: true, record, onScreened: async draft => { staged = await stage(env, user, reference, draft); },
    });
    receipt = await issue(env, user, reference, input.publisher, true);
    if (receipt.status === 'issued' && staged) return { ...result, bid_id: receipt.id };
  }
  if (receipt.status !== 'issued') throw new ClientError('Could not save the report. Please retry.', 503);
  return { ...(await renderSaved({ draft_id: receipt.id }, env, user, record)), bid_id: receipt.id };
}

export function purgeExpiredEstimates(env) {
  return reportRpc(env, 'purge_beta_estimates', {});
}
