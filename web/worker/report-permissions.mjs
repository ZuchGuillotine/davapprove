import { ClientError } from './assessment.mjs';

export async function admin(env, path, method = 'GET', body, prefer) {
  const key = env.BETA_EVENTS_SERVICE_KEY;
  const response = await fetch(env.SUPABASE_URL + path, {
    method, headers: { apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json',
      ...(prefer && { Prefer: prefer }) },
    body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) throw new ClientError('Account service is temporarily unavailable. Please retry.', 503);
  const text = await response.text();
  return text ? JSON.parse(text) : null;
}

export async function reportReference(user, input) {
  if (!input.county || (!input.parcel && !input.point) || !input.project?.type)
    throw new ClientError('Select a parcel and project before opening the report.', 422);
  function canonical(value) {
    if (Array.isArray(value)) return value.map(canonical);
    if (value && typeof value === 'object')
      return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])]));
    return value;
  }
  const scope = canonical([user.id, input.county, input.parcel ? String(input.parcel) : input.point, input.project]);
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(scope))));
  bytes[6] = (bytes[6] & 15) | 80;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes.slice(0,16), b => b.toString(16).padStart(2,'0')).join('');
  return [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-');
}

export async function reportAccess(env, user, ref) {
  return user.invited || await admin(env, '/rest/v1/rpc/check_report_access', 'POST',
    {uid:user.id, fingerprint:ref});
}

