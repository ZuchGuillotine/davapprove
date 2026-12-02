'use strict';

// General Washington credential references. A category is not a finding that a
// particular license is legally required for the parcel or the work described.
const credentials = new Map([
  ['Civil engineer', 'engineering/professional-engineer-license'],
  ['Professional land surveyor', 'land-surveying/professional-land-surveyor-license'],
  ['Licensed septic designer', 'site-wastewater/site-designer'],
]);
function credentialReference(category) {
  const page = credentials.get(category);
  return page ? { authority: 'Washington Board of Registration for Professional Engineers and Land Surveyors',
    url: 'https://brpels.wa.gov/licensing/' + page } : null;
}
module.exports = { credentialReference };
