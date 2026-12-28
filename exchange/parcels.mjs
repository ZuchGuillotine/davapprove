import { search, supportedCounties } from "../web/worker/assessment.mjs";

// Reuse county adapters only. No project, report, owner fields or tracking.
export async function findParcels({ query, county, limit = 5 }, lookup = search) {
  if (typeof query !== "string" || query.trim().length < 3 || query.length > 150 ||
      !Number.isInteger(limit) || limit < 1 || limit > 10 ||
      (county !== undefined && !supportedCounties.some(row => row.id === county))) {
    throw Error("Invalid parcel query");
  }
  const { hits, failed, truncated } = await lookup({ query: query.trim(), county });
  if (!hits.length && (failed.length || truncated)) throw Error("Incomplete search");
  return hits.filter(row => (!county || row.county === county) &&
    supportedCounties.some(c => c.id === row.county) &&
    typeof row.parcel_key === "string" && /^(?=.*[0-9])[A-Za-z0-9][A-Za-z0-9 .-]{2,49}$/.test(row.parcel_key))
    .slice(0,limit).map(row => ({
      county: row.county, parcel_key: row.parcel_key,
      ...(typeof row.label === "string" ? { address: row.label.slice(0,160) } : {}),
    }));
}
