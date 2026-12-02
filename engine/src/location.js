'use strict';
const { normalizeAddress } = require('../../bid-assistant/lib/arcgis.js');
const countyCodes = require('../../web/worker/counties.json');

const cleanCity = value => String(value || '').trim().toUpperCase().replace(/\s+/g, ' ');
const zip5 = value => String(value || '').match(/^\d{5}/)?.[0] || '';

// Postal city is a search qualifier only. It never supplies a permitting jurisdiction.
function parseAddress(value) {
  const parts = value.trim().split(/\s*,\s*/);
  let street = parts.shift();
  let locality = parts.join(' ').trim();
  const trailing = /\s+(WASHINGTON|WA)\s*(\d{5}(?:-\d{4})?)?$/i;
  if (!locality && (trailing.test(street) || /\s\d{5}(?:-\d{4})?$/.test(street))) {
    const stateZip = street.match(/\s+(?:(WASHINGTON|WA)\s*)?(\d{5}(?:-\d{4})?)?$/i);
    street = street.slice(0, stateZip.index).trim();
    const named = street.match(/^(.+?\b(?:AVENUE|AVE|STREET|ST|ROAD|RD|DRIVE|DR|COURT|CT|LANE|LN|WAY|PLACE|PL|BLVD|BOULEVARD|HIGHWAY|HWY|PARKWAY|PKWY|CIR|CIRCLE|TER|TERRACE)\b(?:\s+(?:NORTH|SOUTH|EAST|WEST|NORTHEAST|NORTHWEST|SOUTHEAST|SOUTHWEST|NE|NW|SE|SW|N|S|E|W))?)\s+(.+)$/i);
    if (named && !/^(?:APT|UNIT|SUITE|STE|#|\d)/i.test(named[2])) {
      street = named[1]; locality = named[2];
    }
    locality = (locality + ' ' + stateZip[0]).trim();
  }
  const zip = locality.match(/\b\d{5}(?:-\d{4})?$/);
  if (zip) locality = locality.slice(0, zip.index).trim();
  const state = locality.match(/(?:^|\s)([A-Z]{2}|WASHINGTON)$/i);
  if (state) locality = locality.slice(0, state.index).trim();
  return { street: normalizeAddress(street), city: cleanCity(locality), zip: zip5(zip?.[0]),
    outside: !!state && !/^(WA|WASHINGTON)$/i.test(state[1]) };
}

function placeMatch(query, hit) {
  const city = cleanCity(hit.city || hit.label.split(',')[1]);
  const zip = zip5(hit.zip);
  if ((query.city && city && city !== query.city) || (query.zip && zip && zip !== query.zip)) return 'conflict';
  if ((query.city && !city) || (query.zip && !zip)) return 'incomplete';
  return 'match';
}

function areaFor(county, fips, counties) {
  if (fips) {
    const entry = countyCodes[fips];
    if (!entry) return { invalid: 'Unknown US county FIPS code.' };
    const [state, name] = entry;
    const supported = counties.find(item => item.name === name + ', ' + state);
    if (county && county !== supported?.id && county !== state.toLowerCase() + '-' + name.replace(/ County$/, '').toLowerCase().replaceAll(' ', '-'))
      return { invalid: 'County ID and county FIPS code disagree.' };
    return { id: supported?.id, name, state, supported: !!supported };
  }
  if (!county) return {};
  const known = counties.find(item => item.id === county);
  if (known) return { id: known.id, supported: true };
  for (const [state, name] of Object.values(countyCodes)) {
    if (state.toLowerCase() + '-' + name.toLowerCase().replace(/ county$/, '').replaceAll(' ', '-') === county)
      return { name, state, supported: false };
  }
  return { name: county, supported: false };
}

module.exports = { parseAddress, placeMatch, areaFor };
