'use strict';

async function loadBeta(env) {
  const { assess, ClientError, countyOptions, countyArea, countyIdForCode, coverageRequest, metadata, search } =
    await import('../../web/worker/assessment.mjs');
  const { estimateWithReference, issueFromEstimate, openWorkspaceReport } =
    await import('../../web/worker/reports.mjs');
  const {reportAccess, reportReference} = await import('../../web/worker/report-permissions.mjs');
  const bindings = {
    SUPABASE_URL: (env.SUPABASE_URL || '').replace(/\/$/, ''),
    SUPABASE_PUBLISHABLE_KEY: env.SUPABASE_PUBLISHABLE_KEY,
    BETA_EVENTS_SERVICE_KEY: env.SUPABASE_SERVICE_ROLE_KEY,
  };

  async function record(event, required) {
    try {
      const key = bindings.BETA_EVENTS_SERVICE_KEY;
      const result = await fetch(bindings.SUPABASE_URL + '/rest/v1/beta_events', {
        method: 'POST',
        headers: { apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
        body: JSON.stringify(event),
        signal: AbortSignal.timeout(6000),
      });
      if (!result.ok) throw new Error();
    } catch {
      process.stderr.write('Beta metrics insert unavailable\n');
      if (required) throw new ClientError('Could not save your county request. Please retry.', 503);
    }
  }
  return {
    metadata, search, countyOptions, countyArea, coverageRequest, countyIdForCode, record, ClientError,
    coverage: body => assess({ county_code: body.county_code }, { source: 'web', detailed: false, record }),
    estimate: body => assess({ county: body.county, parcel: body.parcel, project: body.project }, { source: 'web', detailed: false, record }),
    accountReport: async (body,user) => {
      const ref = await reportReference(user,body);
      if (!await reportAccess(bindings,user,ref)) throw new ClientError('Choose report access to continue.',402);
      return openWorkspaceReport({...body,report_request:ref},bindings,user,record);
    },
    invitedEstimate: (body, user) => estimateWithReference(body, bindings, user, record),
    report: (body, user) => body.estimate_ref !== undefined
      ? issueFromEstimate(body, bindings, user)
      : openWorkspaceReport(body, bindings, user, record),
  };
}

module.exports = { loadBeta };
