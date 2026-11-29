/* Bid assistant UI. Plain DOM; no framework. */
(function () {
  'use strict';

  var Geo = window.BidGeo, Screen = window.BidScreen, Engine = window.BidEngine, Report = window.BidReport;
  var DATA = window.BID_DATA, PACKS = window.BidPacks, RULESETS = window.BidRuleSets;
  var regionLoader = window.BidRegions && window.BidRegions.create(DATA, window.BID_REGIONS, window.fetch.bind(window));
  var managed = !!document.querySelector('meta[name="davapprove-managed-bids"]');
  var guest = managed && !new URLSearchParams(location.search).has('account');

  var state = {
    pack: PACKS['wa-kitsap'],
    parcel: null, screening: null, facts: null, grid: null, constraints: null, report: null,
    overrides: {},      // fee id -> { low, high, excluded }
    busy: false, draftId: null
  };

  var openVersion = 0;
  var $ = function (id) { return document.getElementById(id); };
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function money(n) { return '$' + Engine.roundMoney(n).toLocaleString('en-US'); }
  function range(lo, hi) { return Engine.roundMoney(lo) === Engine.roundMoney(hi) ? money(lo) : money(lo) + ' to ' + money(hi); }
  function pct(n) { return n > 0 && n < 1 ? '<1%' : Math.round(n) + '%'; }
  function acres(sqft) { var a = sqft / 43560; return a >= 0.1 ? a.toFixed(2) + ' ac' : Math.round(sqft).toLocaleString() + ' sq ft'; }

  // ---------------------------------------------------------------- map
  var map, baseLayers, parcelLayer, overlayGroup, gridGroup, quadGroup, canvas;

  function initMap() {
    map = L.map('map', { zoomControl: true, preferCanvas: true }).setView(state.pack.center, state.pack.zoom);
    canvas = L.canvas({ padding: 0.3 });
    baseLayers = {
      'Aerial': L.tileLayer('https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
        maxZoom: 21, maxNativeZoom: 19,
        attribution: 'Imagery: Esri, Maxar, Earthstar Geographics and the GIS User Community'
      }),
      'Topo (USGS)': L.tileLayer('https://basemap.nationalmap.gov/arcgis/rest/services/USGSTopo/MapServer/tile/{z}/{y}/{x}', {
        maxZoom: 21, maxNativeZoom: 16, attribution: 'USGS The National Map'
      }),
      'Streets (OSM)': L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 21, maxNativeZoom: 19, attribution: '&copy; OpenStreetMap contributors'
      })
    };
    baseLayers['Topo (USGS)'].addTo(map);
    overlayGroup = L.layerGroup().addTo(map);
    gridGroup = L.layerGroup().addTo(map);
    quadGroup = L.layerGroup().addTo(map);
    parcelLayer = L.layerGroup().addTo(map);
    L.control.layers(baseLayers, {
      'Constraint grid': gridGroup, 'Mapped features': overlayGroup, 'Quadrants': quadGroup
    }, { collapsed: true }).addTo(map);
    L.control.scale({ metric: false }).addTo(map);
    map.attributionControl.setPrefix('');
    map.on('click', function (e) {
      if (state.busy) return;
      if (map.getZoom() < 14) { toast('Zoom in closer to pick a parcel.'); return; }
      chooseParcel({ point: { longitude: e.latlng.lng, latitude: e.latlng.lat } }, 'Map location selected');
    });
  }

  function ll(p) { return [p[1], p[0]]; }
  function ringsToLatLngs(rings) { return rings.map(function (r) { return r.map(ll); }); }

  function drawParcel(parcel) {
    parcelLayer.clearLayers(); overlayGroup.clearLayers(); gridGroup.clearLayers(); quadGroup.clearLayers();
    var poly = L.polygon(ringsToLatLngs(parcel.geometry.rings), { color: '#ffd33d', weight: 3, fill: false, interactive: false });
    L.polygon(ringsToLatLngs(parcel.geometry.rings), { color: '#111', weight: 6, opacity: 0.55, fill: false, interactive: false }).addTo(parcelLayer);
    poly.addTo(parcelLayer);
    map.fitBounds(poly.getBounds().pad(0.45));
  }

  var TIER_STYLE = {
    core: { color: '#d1242f', label: 'Mapped feature' },
    buffer: { color: '#e08e0b', label: 'Indicative buffer or setback' },
    review: { color: '#8250df', label: 'Triggers a study or review' },
    clear: { color: '#6f9b7d', label: 'Potential siting area · unconfirmed' }
  };

  function drawAnalysis() {
    overlayGroup.clearLayers(); gridGroup.clearLayers(); quadGroup.clearLayers();
    var s = state.screening, p = state.parcel, g = state.grid, incomplete = incompleteMap();
    // mapped features
    Object.keys(s.layers).forEach(function (id) {
      var res = s.layers[id], layer = res.layer, st = layer.style;
      if (!st) return;
      if (res.kind === 'features') {
        res.features.forEach(function (f) {
          var tip = esc(layer.label) + (f.on_parcel ? ' (on parcel)' : ' (' + Math.round(f.distance_ft) + ' ft away)');
          var shape;
          if (f.geometry.rings) shape = L.polygon(ringsToLatLngs(f.geometry.rings), { color: st.color, weight: st.weight || 1.5, fillColor: st.fill || st.color, fillOpacity: st.fillOpacity == null ? 0.25 : st.fillOpacity, renderer: canvas });
          else if (f.geometry.paths) shape = L.polyline(ringsToLatLngs(f.geometry.paths), { color: st.color, weight: st.weight || 3, dashArray: st.dash || null, renderer: canvas });
          if (shape) shape.bindTooltip(tip, { sticky: true }).addTo(overlayGroup);
        });
      }
    });
    // constraint grid
    var half = g.step_ft / 2;
    g.cells.forEach(function (c) {
      var a = p.proj.toLL([c.x - half, c.y - half]), b = p.proj.toLL([c.x + half, c.y + half]);
      L.rectangle([ll(a), ll(b)], { stroke: false, fillColor: c.cls === 'clear' && incomplete ? '#7c8790' : TIER_STYLE[c.cls].color, fillOpacity: c.cls === 'clear' ? 0.25 : c.cls === 'review' ? 0.28 : 0.5, renderer: canvas, interactive: false }).addTo(gridGroup);
    });
    // quadrant cross and labels
    var bb = p.shape.bbox, c0 = g.centroid;
    var cross = [[[bb[0], c0[1]], [bb[2], c0[1]]], [[c0[0], bb[1]], [c0[0], bb[3]]]];
    cross.forEach(function (seg) {
      L.polyline(seg.map(function (xy) { return ll(p.proj.toLL(xy)); }), { color: '#fff', weight: 1.5, dashArray: '4 6', opacity: 0.9, interactive: false }).addTo(quadGroup);
    });
    var pos = { NW: [(bb[0] + c0[0]) / 2, (bb[3] + c0[1]) / 2], NE: [(bb[2] + c0[0]) / 2, (bb[3] + c0[1]) / 2], SW: [(bb[0] + c0[0]) / 2, (bb[1] + c0[1]) / 2], SE: [(bb[2] + c0[0]) / 2, (bb[1] + c0[1]) / 2] };
    Object.keys(pos).forEach(function (q) {
      var Q = g.quadrants[q];
      if (Q.share_of_parcel_pct < 3) return;
      var cls = Q.constrained_pct >= 85 ? 'bad' : Q.constrained_pct >= 40 ? 'warn' : 'ok';
      L.marker(ll(p.proj.toLL(pos[q])), {
        interactive: false,
        icon: L.divIcon({ className: 'quad-label ' + (state.facts.regional ? 'warn' : cls), html: '<b>' + q + ' ' + (state.facts.regional ? '?' : pct(Q.constrained_pct)) + '</b>', iconSize: [62, 20], iconAnchor: [31, 10] })
      }).addTo(quadGroup);
    });
    renderLegend();
  }

  function renderLegend() {
    var s = state.screening, items = [];
    ['core', 'buffer', 'review', 'clear'].forEach(function (t) {
      if (t === 'clear' && incompleteMap()) { items.push('<li><i style="background:#7c8790"></i>Unresolved area · coverage incomplete</li>'); return; }
      if (state.grid.totals[t].pct > 0) items.push('<li><i style="background:' + TIER_STYLE[t].color + ';opacity:.7"></i>' + TIER_STYLE[t].label + '</li>');
    });
    Object.keys(s.layers).forEach(function (id) {
      var r = s.layers[id];
      if (r.kind !== 'features' || !r.features.length || !r.layer.style) return;
      var line = !r.features[0].geometry.rings;
      items.push('<li><i class="' + (line ? 'line' : '') + '" style="background:' + r.layer.style.color + '"></i>' + esc(r.layer.label) + '</li>');
    });
    items.unshift('<li><i class="outline"></i>Parcel boundary (assessor)</li>');
    $('legend').innerHTML = '<ul>' + items.join('') + '</ul><p>Sampled screening cells. Not a legal building envelope.</p>';
    $('legend').hidden = false;
  }

  function localSitingUnresolved() {
    return !!state.facts.regional || state.facts.jurisdiction.status === 'unknown' || !!state.facts.jurisdiction.city || !!state.facts.jurisdiction.reservation || !!state.facts.jurisdiction.off_reservation_trust ||
      (state.facts.jurisdiction.tribal_names || []).length > 0 || ['tribal', 'exclusive_federal'].indexOf(readProject().land_status) >= 0;
  }

  function incompleteMap() {
    return localSitingUnresolved() || Report.sourceGaps(state.screening).maps.length > 0;
  }

  function setBusy(busy) {
    state.busy = busy;
    document.querySelectorAll('#search-form input, #search-form select, #search-form button, #bid-details input, #bid-details textarea, #btn-new, #saved-bids').forEach(function (el) { el.disabled = busy; });
    ['btn-print', 'btn-copy', 'btn-map-export', 'btn-save', 'btn-refresh'].forEach(function (id) { $(id).disabled = busy || !state.report; });
    $('btn-full-report').disabled = busy;
    $('btn-estimate').disabled = busy || !state.guestSelection;
  }

  // ---------------------------------------------------------------- search and run
  function setStatus(html, kind) {
    var el = $('status');
    if (!html) { el.hidden = true; return; }
    el.hidden = false; el.className = 'status ' + (kind || ''); el.innerHTML = html;
  }
  function toast(msg) {
    var t = $('toast'); t.textContent = msg; t.hidden = false;
    clearTimeout(toast._t); toast._t = setTimeout(function () { t.hidden = true; }, 3500);
  }

  var searchVersion=0, searchTimer;
  function onSearch(ev, suggestOnly) {
    if (ev) ev.preventDefault();
    clearTimeout(searchTimer);
    if (state.busy) return;
    var q=$('q').value.trim(), pack=state.pack, version=++searchVersion;
    if (q.length<3) { $('suggestions').hidden=true; return; }
    $('suggestions').hidden=true;
    setStatus('Searching county parcel records&hellip;', 'busy');
    pack.search(q).then(function(hits){
      if(version!==searchVersion || q!==$('q').value.trim() || pack!==state.pack || state.busy)return;
      var ul=$('suggestions');
      if(!hits.length){ul.hidden=true;setStatus('No parcel matched &ldquo;'+esc(q)+'&rdquo;.'+(hits.truncated?' The county result was limited; refine the street name.':'')+' Try the house number and street name, a complete tax account number, or click the parcel on the map.','warn');return;}
      // Exact ID submission may open directly. Address suggestions always require selection.
      if(!suggestOnly && hits.length===1 && !hits.truncated && /^(?:[\d\s-]{6,}|P\d+)$/i.test(q)){ul.hidden=true;pick(hits[0]);return;}
      setStatus(hits.truncated?'Showing closest matches from a limited county result. Refine your search if the parcel is missing.':'Select the intended parcel below.','');
      ul.innerHTML=hits.map(function(h,i){return '<li><button type="button" data-i="'+i+'"><b>'+esc(h.label)+'</b><span>'+esc(h.sublabel)+'</span></button></li>';}).join('');
      ul.hidden=false;
      ul.onclick=function(e){var b=e.target.closest('button');if(b && version===searchVersion){ul.hidden=true;pick(hits[Number(b.dataset.i)]);}};
    }).catch(function(err){if(version!==searchVersion || q!==$('q').value.trim() || pack!==state.pack)return;setStatus('Parcel search unavailable: '+esc(err.message)+'. Retry the search or use the parcel map.','error');});
  }
  function pick(hit) {
    chooseParcel({ parcel: hit.parcel_key }, hit.label);
  }

  function chooseParcel(selection, label) {
    ++searchVersion; clearTimeout(searchTimer);
    $('q').value = label;
    $('suggestions').hidden = true;
    if (!guest) { loadParcel(selection, label); return; }
    state.guestSelection = selection;
    state.guestLabel = label;
    state.estimateSelection = null;
    $('estimate-preview').hidden = true;
    $('btn-estimate').disabled = false;
    setStatus('');
  }

  function screeningRequest(selection, label) {
    return { input: Object.assign({ county: state.pack.id, project: readProject() }, selection), label: label };
  }

  function renderEstimate(result) {
    var parcel = result.parcel;
    state.estimateSelection = { parcel: parcel.parcel_key };
    state.estimateLabel = parcel.situs || 'Parcel ' + parcel.parcel_key;
    state.guestSelection = state.estimateSelection;
    state.guestLabel = $('q').value = state.estimateLabel;
    drawParcel(parcel);
    $('map-coverage').textContent = 'Assessor parcel boundary. See the full report for mapped constraints.';
    document.querySelector('.map-heading').classList.toggle('incomplete', result.incomplete);
    var summary = '<p class="estimate-parcel">' + esc(state.estimateLabel) + '</p><div class="tiles">' +
      tile('Priced base allowance', range(result.base.low, result.base.high), 'Required or likely items with prices') +
      tile('Additional allowances', result.contingent.high ? range(result.contingent.low, result.contingent.high) : 'None priced', 'Possible triggers') + '</div>';
    if (result.quoteNeeded) summary += '<p>' + result.quoteNeeded + (result.quoteNeeded === 1 ? ' item still needs a quote.' : ' items still need quotes.') + '</p>';
    if (result.coverage) {
      var coverage = result.coverage;
      if (coverage.maps.length) summary += '<p class="status warn">Map checks incomplete for ' + esc(coverage.maps.join(', ')) + '. Related permits and studies may still need an allowance.</p>';
      if (coverage.records.length) summary += '<p class="hint">Record checks incomplete for ' + esc(coverage.records.join(', ')) + '. Confirm permit history or reuse with the issuing agency.</p>';
      if (coverage.jurisdictionUnresolved) summary += '<p class="status warn">The local permitting authority is unresolved. Confirm the jurisdiction before relying on local fees.</p>';
    } else if (result.incomplete) summary += '<p class="status warn">Some public sources could not be checked. The estimate may omit additional costs.</p>';
    if (result.sources.length) summary += '<details><summary>Pricing sources</summary><ul>' + result.sources.map(function (source) {
      return '<li><a href="' + esc(source.url) + '" target="_blank" rel="noopener">' + esc(source.title) + '</a></li>';
    }).join('') + '</ul></details>';
    $('estimate-summary').innerHTML = summary;
    $('estimate-preview').hidden = false;
    $('estimate-preview').scrollIntoView({ block: 'nearest' });
  }

  function renderScreening(screening) {
    state.screening = screening;
    state.parcel = screening.parcel;
    state.referenceRevision = DATA.meta.reference_revision || DATA.meta.shared_revision;
    if (managed && screening.reference_revision !== state.referenceRevision) throw new Error('County sources changed. Reload the page and try again.');
    screening.reference_revision = state.referenceRevision;
    state.facts = state.pack.deriveFacts(screening);
    state.draftId = state.draftId || crypto.randomUUID();
    drawParcel(state.parcel);
    location.hash = 'county=' + state.pack.id + '&parcel=' + encodeURIComponent(state.parcel.parcel_key) + '&type=' + $('ptype').value;
    setBusy(false);
    setStatus('');
    evaluate();
  }

  async function loadParcel(selection, what, refreshing) {
    if (state.busy) return;
    ++searchVersion; clearTimeout(searchTimer); $('suggestions').hidden=true;
    state.report = null; state.facts = null; state.constraintLand = null; state.estimateSelection = null;
    $('print-parcel-map').innerHTML = '';
    setBusy(true);
    if (!refreshing) { state.overrides = {}; state.draftId = null; $('bid-title').value = ''; $('bid-notes').value = ''; }
    $('results').hidden = true; $('intro').hidden = true; $('legend').hidden = true; $('estimate-preview').hidden = true;
    $('bid-details').hidden = true;
    overlayGroup.clearLayers(); gridGroup.clearLayers(); quadGroup.clearLayers(); parcelLayer.clearLayers();
    $('map-coverage').textContent = 'Reading public map layers. Siting area is not yet assessed.';
    setStatus('Finding the parcel for ' + esc(what) + '&hellip;', 'busy');
    try {
      if (managed) {
        setStatus('Checking public maps and pricing for ' + esc(what) + '&hellip;', 'busy');
        var result = await window.BidAccount.request(guest ? 'estimate' : 'report', screeningRequest(selection, what));
        if (guest) {
          setStatus('');
          renderEstimate(result);
        } else {
          var snapshot = result.screening;
          // The server sends geometry and attributes. Rebuild the local coordinate projector for the map.
          delete snapshot.parcel.proj;
          snapshot.parcel = Screen.buildParcel([{ geometry: snapshot.parcel.geometry }], snapshot.parcel);
          renderScreening(snapshot);
        }
        return;
      }
      var parcel = selection.parcel ? await state.pack.parcelById(selection.parcel) : await state.pack.parcelAtPoint(selection.point.longitude, selection.point.latitude);
      if (!parcel) { setStatus('No tax parcel found at ' + esc(what) + '. It may be right-of-way, water or an untaxed tract.', 'warn'); return; }
      drawParcel(parcel);
      renderScreening(await Screen.screenParcel(state.pack, parcel, {
        onProgress: function (done, total, label) {
          setStatus('<div class="bar"><span style="width:' + Math.round((100 * done) / total) + '%"></span></div>Reading map layers: ' + done + ' of ' + total + ' <span class="hint">' + esc(label) + '</span>', 'busy');
        }
      }));
    } catch (err) {
      setStatus('Could not complete the screening: ' + esc(err.message), 'error');
      $('map-coverage').textContent = 'Map screening is unavailable for this request.';
      document.querySelector('.map-heading').classList.add('incomplete');
    } finally { setBusy(false); }
  }

  function updateGuidance() {
    if (window.BidGuidance) window.BidGuidance.update(document, readProject(), DATA, { packId: state.pack.id, facts: state.facts });
  }

  function readProject() {
    var p = { type: $('ptype').value };
    ['new_sqft', 'construction_value', 'hard_surface_sqft', 'disturbance_sqft', 'grading_cy', 'bedrooms', 'lots'].forEach(function (k) { p[k] = $('a-' + k).value; });
    ['wastewater', 'water', 'prior_planning_review'].forEach(function (k) { p[k] = $('a-' + k).value; });
    ['demo', 'in_water', 'tree_clearing', 'state_highway_access'].forEach(function (k) { p[k] = $('a-' + k).checked; });
    Object.keys(Engine.SCOPE_FIELDS).forEach(function (k) { p[k] = $('a-' + k).value; });
    ['federal_nexus', 'federal_operator', 'common_plan', 'floodplain_modification'].forEach(function (k) { p[k] = $('a-' + k).checked; });
    p.hvac = $('a-hvac').checked;
    p.hvac_value = $('a-hvac_value').value;
    p.ev_charging = $('a-ev_charging').value;
    p.flood_rise_ft = $('a-flood_rise_ft').value;
    return p;
  }
  function fillAssumptions(type, saved) {
    var p = Engine.normaliseProject(saved || { type: type });
    ['new_sqft', 'construction_value', 'hard_surface_sqft', 'disturbance_sqft', 'grading_cy', 'bedrooms', 'lots'].forEach(function (k) { $('a-' + k).value = p[k]; });
    ['demo', 'in_water', 'tree_clearing', 'state_highway_access'].forEach(function (k) { $('a-' + k).checked = !!p[k]; });
    ['water', 'wastewater', 'prior_planning_review'].forEach(function (k) { $('a-' + k).value = p[k]; });
    Object.keys(Engine.SCOPE_FIELDS).forEach(function (k) { $('a-' + k).value = p[k]; });
    ['federal_nexus', 'federal_operator', 'common_plan', 'floodplain_modification'].forEach(function (k) { $('a-' + k).checked = p[k]; });
    $('a-hvac').checked = p.hvac;
    $('a-hvac_value').value = p.hvac_value || '';
    $('a-ev_charging').value = p.ev_charging;
    $('trade-assumptions').open = p.type === 'trade_only' || p.hvac || p.ev_charging !== 'none';
    $('a-flood_rise_ft').value = p.flood_rise_ft == null ? '' : p.flood_rise_ft;
    $('agency-assumptions').open = p.in_water;
    updateGuidance();
  }

  function rules() {
    var out = [];
    state.pack.rule_sets.forEach(function (id) { out = out.concat(RULESETS[id].rules); });
    return out;
  }

  function evaluate() {
    updateGuidance();
    if (!state.facts) return;
    var land = readProject().land_status;
    if (state.constraintLand !== land) {
      state.constraints = RULESETS[state.pack.constraint_ruleset || state.pack.id].constraints(state.screening, state.facts, DATA, readProject());
      state.grid = Geo.gridAnalyze(state.parcel.shape, state.constraints, { targetSamples: 3000 });
      state.constraintLand = land;
      drawAnalysis();
    }
    state.report = Engine.evaluate({ facts: state.facts, project: readProject(), grid: state.grid, rules: rules(), data: DATA });
    applyOverrides();
    render();
    saveBid();
  }

  function applyOverrides() {
    state.report = Engine.applyOverrides(state.report, state.overrides);
  }

  // ---------------------------------------------------------------- render
  var LEVEL_LABEL = { required: 'Required', likely: 'Likely', possible: 'Possible', unknown: 'Could not check' };
  var TIER_LABEL = { local: 'Local', tribal: 'Tribal', state: 'State', federal: 'Federal', utility: 'Utilities and districts', professional: 'Professionals to hire' };

  function badge(level) { return '<span class="badge ' + level + '">' + LEVEL_LABEL[level] + '</span>'; }

  function render() {
    var r = state.report, f = state.facts, g = state.grid;
    var html = [];
    html.push(renderParcelCard(f));
    html.push(renderHeadline(r, g));
    html.push(renderIndependent(r));
    html.push(renderFlags(r, f, g));
    html.push(renderCosts(r));
    html.push(renderAgencies(r));
    html.push(renderConstraints(g, f));
    html.push(renderPermits(f));
    html.push(renderChecks(state.screening));
    html.push(renderLimits());
    $('results').innerHTML = html.join('');
    $('results').hidden = false;
    $('btn-print').disabled = false; $('btn-copy').disabled = false; $('btn-map-export').disabled = false;
    $('btn-save').disabled = false; $('btn-refresh').disabled = false;
    $('bid-details').hidden = false;
    if (!$('bid-title').value) $('bid-title').value = f.parcel.situs || 'Parcel ' + f.parcel.key;
    $('snapshot-status').textContent = 'Map snapshot: ' + new Date(state.screening.screened_at).toLocaleString() + '. Refresh maps to check for changes. No design revision has been approved.';
    var mapGaps = Report.sourceGaps(state.screening).maps;
    $('map-coverage').textContent = mapGaps.length ? 'Map checks are incomplete. See Source coverage for affected layers. Gray cells are unresolved.' :
      localSitingUnresolved() ? 'Local siting rules or jurisdiction need confirmation. Gray cells are unresolved.' :
      'Potential siting cells exclude the mapped constraints shown. Zoning, agriculture, septic reserves and easements remain to be confirmed.';
    document.querySelector('.map-heading').classList.toggle('incomplete', incompleteMap());
    renderExport();
  }

  function renderParcelCard(f) {
    var p = f.parcel, j = f.jurisdiction;
    var where = j.status === 'unknown' ? 'Jurisdiction could not be confirmed' : j.city ? 'City of ' + j.city : 'Unincorporated ' + j.county + ' County' + (j.uga ? ' (' + j.uga + ')' : '');
    var bits = [
      ['Tax account', p.account_no || p.key],
      ['Size', (p.assessor_acres != null ? p.assessor_acres + ' ac assessor; ' : '') + acres(p.area_sqft) + ' mapped'],
      ['Jurisdiction', where + (j.reservation ? ', inside ' + j.reservation.name : '')],
      ['Zoning', p.zone_code ? p.zone_code + (p.zone_name ? ' · ' + p.zone_name : '') + (p.split_zoned ? ' (split zoned)' : '') : 'Not found'],
      ['On the lot now', p.vacant === true ? 'No assessed improvements' : p.vacant === false ? (p.dwellings + ' dwelling' + (p.dwellings === 1 ? '' : 's') + (p.oldest_year_built ? ', oldest built ' + p.oldest_year_built : '')) : 'Unknown'],
      ['Fire district', j.fire_district || 'Not mapped']
    ];
    return '<div class="card parcel"><h2>' + esc(p.situs || 'Parcel ' + p.key) + '</h2><dl>' +
      bits.map(function (b) { return '<div><dt>' + b[0] + '</dt><dd>' + esc(b[1]) + '</dd></div>'; }).join('') + '</dl></div>';
  }

  function renderHeadline(r, g) {
    var t = r.costs.totals;
    var firm = r.agencies.filter(function (a) { return a.tier !== 'professional' && (a.level === 'required' || a.level === 'likely'); }).length;
    var maybe = r.agencies.filter(function (a) { return a.tier !== 'professional' && (a.level === 'possible' || a.level === 'unknown'); }).length;
    var constrained = g.totals.core.pct + g.totals.buffer.pct;
    return '<div class="tiles" id="bid-summary">' +
      tile('Agencies and districts', String(firm), maybe ? 'plus ' + maybe + ' possible' : 'required or likely') +
      tile('Priced base allowance', range(t.base.low, t.base.high), (t.unpriced.length ? t.unpriced.length + ' items still need quotes. ' : '') + (splitText(t) || 'required or likely items with prices')) +
      tile('Additional allowances', t.contingent.high ? range(t.contingent.low, t.contingent.high) : 'None priced', 'possible triggers; alternatives may not all apply') +
      (DATA.region ? tile('Siting status', 'Unconfirmed', 'Inventory footprints only; regulatory buffers and setbacks need review') : tile('Lot inside mapped constraints', pct(constrained), acres(g.totals.clear.sqft + g.totals.review.sqft) + ' outside mapped features and buffers')) +
      '</div>';
  }
  function splitText(t) {
    var names = { agency_fee: 'agency fees', professional: 'studies', impact_fee: 'impact fees', utility: 'utility hookups' };
    return Object.keys(names).filter(function (k) { return t.by_kind[k] && t.by_kind[k].base.high; })
      .map(function (k) { return names[k] + ' ' + money((t.by_kind[k].base.low + t.by_kind[k].base.high) / 2); }).join(', ');
  }
  function tile(label, value, sub) { return '<div class="tile"><span>' + label + '</span><b>' + value + '</b><small>' + sub + '</small></div>'; }

  function renderFlags(r, f, g) {
    var flags = Report.flags(r, f, g, state.screening);
    if (!flags.length) return '';
    return '<div class="card flags"><h2>Say this in the client meeting</h2><ul>' +
      flags.map(function (x) { return '<li class="' + x.level + '">' + esc(x.text) + '</li>'; }).join('') + '</ul></div>';
  }

  function renderIndependent(r) {
    var labels = { follow_up: 'Scope to confirm below', unknown: 'Unresolved coverage', no_trigger: 'No trigger in supplied inputs' };
    return '<details class="card independent" id="bid-independent"><summary><h2>Agency checks beyond county records</h2></summary>' +
      '<p class="hint">Checks run from the proposed activity and independent agency sources. No trigger is not a clearance. Tribal contacts are preliminary; the lead agency and Tribes must confirm the full affected-tribe list.</p>' +
      '<table><thead><tr><th>Program</th><th>Screening result</th></tr></thead><tbody>' + (r.independent_checks || []).map(function (check) {
        return '<tr><td>' + esc(check.label) + '<small>' + check.citations.map(function (id) { var c = DATA.citations[id]; return '<a href="' + esc(c.url) + '" target="_blank" rel="noopener">' + esc(c.citation) + '</a>'; }).join(' · ') + '</small></td><td>' + labels[check.status] + '</td></tr>';
      }).join('') + '</tbody></table><p class="hint">Agency routing checked ' + esc(DATA.routing.checked) + '. Detailed roles and follow-up questions are under Agencies &amp; code. New study and review costs without a checked price remain quote-needed.</p></details>';
  }

  function renderAgencies(r) {
    var byId = {}; r.findings.forEach(function (f) { byId[f.id] = f; });
    var tiers = {};
    r.agencies.forEach(function (a) { (tiers[a.tier] = tiers[a.tier] || []).push(a); });
    var out = ['<div class="card agencies" id="bid-agencies"><h2>Agencies, professionals &amp; code <span class="hint">' + r.agencies.length + ' parties for a ' + esc(r.project.label.toLowerCase()) + '</span></h2>'];
    ['local', 'tribal', 'state', 'federal', 'utility', 'professional'].forEach(function (t) {
      if (!tiers[t]) return;
      out.push('<h3>' + TIER_LABEL[t] + '</h3>');
      tiers[t].forEach(function (a) {
        out.push('<details class="agency ' + a.level + '"' + (a.level === 'required' ? ' open' : '') + '><summary>' + badge(a.level) + '<b>' + esc(a.name) + '</b><span class="role">' + esc(a.role || '') + '</span></summary>');
        a.findings.forEach(function (fid) { out.push(renderFinding(byId[fid])); });
        if (a.url) out.push('<p class="hint"><a href="' + esc(a.url) + '" target="_blank" rel="noopener">' + esc(a.url.replace(/^https?:\/\//, '').replace(/\/$/, '')) + '</a>' + (a.phone ? ' · ' + esc(a.phone) : '') + '</p>');
        out.push('</details>');
      });
    });
    out.push('</div>');
    return out.join('');
  }

  function renderFinding(f) {
    var cites = f.citations.map(function (id) {
      var c = DATA.citations[id];
      return '<details class="cite' + (c.verified ? '' : ' unverified') + '"><summary>' + esc(c.citation) + (!c.verified || /^possibly_outdated/.test(c.source_currency || '') ? ' · verify current text' : '') + '</summary>' +
        '<blockquote>' + (c.excerpt ? (c.excerpt_kind === 'paraphrase' ? esc(c.excerpt) : '&ldquo;' + esc(c.excerpt) + '&rdquo;') : esc(c.summary || '')) + '</blockquote>' +
        '<p><a href="' + esc(c.url) + '" target="_blank" rel="noopener">' + esc(c.title || c.citation) + '</a>' +
        (c.verified_against && c.verified_against !== c.url ? ' · <a href="' + esc(c.verified_against) + '" target="_blank" rel="noopener">text as checked</a>' : '') +
        ' <span class="hint">' + (c.verified ? (c.excerpt_kind === 'paraphrase' ? 'source summary checked ' : 'quote matched to source ') + esc(c.fetched || '') : 'not verified against source text') + (c.source_currency && !/^current/.test(c.source_currency) ? ' · ' + esc(c.source_currency.replace(/^possibly_outdated: /, 'may be outdated: ')) : '') + '</span></p></details>';
    }).join('');
    var costs = f.costs.map(function (c) { return '<li>' + esc(c.label) + ' <b>' + (c.excluded ? 'excluded from bid' : c.unpriced ? 'Quote needed' : range(c.low, c.high)) + '</b>' + (c.edited ? ' · your allowance' : '') + (c.bucket === 'contingent' ? ' <span class="hint">contingency' + (c.note ? ': ' + esc(c.note) : '') + '</span>' : '') + '</li>'; }).join('');
    return '<div class="finding">' +
      '<h4>' + badge(f.level) + ' ' + esc(f.title) + (f.basis && f.basis !== 'documented' ? ' <span class="basis">' + (f.basis === 'workflow' ? 'recommended step' : 'needs agency answer') + '</span>' : '') + '</h4>' +
      (f.authority_role ? '<p class="authority-role">' + esc(f.authority_role) + ' · source checked ' + esc(f.research_date) + '</p>' : '') +
      '<p>' + esc(f.why) + '</p>' +
      (f.confirm ? '<p class="confirm"><b>Confirm:</b> ' + esc(f.confirm) + '</p>' : '') +
      (costs ? '<ul class="fcosts">' + costs + '</ul>' : '') +
      (cites ? '<div class="cites">' + cites + '</div>' : '') +
      '</div>';
  }

  var KIND_LABEL = { agency_fee: 'Agency fee', professional: 'Consultant', impact_fee: 'Impact fee', utility: 'Utility' };
  function renderCosts(r) {
    var rows = function (bucket) {
      return r.costs.items.filter(function (c) { return c.bucket === bucket; }).map(function (c) {
        var src = c.source ? '<a href="' + esc(c.source.url) + '" target="_blank" rel="noopener">' + (c.basis === 'published' ? 'Published fee' : 'Market estimate') + '</a><small>' + esc(c.source.date || '') + (c.source.checked ? ' · checked ' + esc(c.source.checked) : '') + '</small>' : '<b class="unsourced">Quote needed · no published source</b>';
        return '<tr class="' + (c.excluded ? 'excluded' : '') + '" data-fee="' + esc(c.fee) + '">' +
          '<td><input type="checkbox" class="inc" ' + (c.excluded ? '' : 'checked') + ' aria-label="Include ' + esc(c.label) + '"></td>' +
          '<td><b>' + esc(c.label) + '</b><small>' + esc(c.payee || '') + (c.note ? ' · ' + esc(c.note) : '') + '</small>' +
          '<span class="kind ' + c.kind + '">' + KIND_LABEL[c.kind] + '</span><small>' + src + '</small>' +
          (c.edited ? '<small>Your allowance. Reference: ' + (c.reference_unpriced ? 'unpriced' : range(c.reference_low, c.reference_high)) + '</small>' : '') +
          '<input class="cost-note" aria-label="Quote or exclusion note for ' + esc(c.label) + '" placeholder="Quote reference / exclusion reason" value="' + esc(c.override_note || '') + '">' +
          (state.overrides[c.fee] ? '<button type="button" class="reset-cost">Reset to reference</button>' : '') + '</td>' +
          '<td class="num"><input type="number" class="lo" min="0" step="any" placeholder="Quote" value="' + (c.unpriced ? '' : Engine.roundMoney(c.low)) + '" aria-label="Low for ' + esc(c.label) + '"></td>' +
          '<td class="num"><input type="number" class="hi" min="0" step="any" placeholder="Quote" value="' + (c.unpriced ? '' : Engine.roundMoney(c.high)) + '" aria-label="High for ' + esc(c.label) + '"></td></tr>';
      }).join('');
    };
    var t = r.costs.totals;
    function table(body, label, total) { return '<table><thead><tr><th>Use</th><th>Item &amp; source</th><th class="num">Low $</th><th class="num">High $</th></tr></thead><tbody>' + body + '</tbody><tfoot><tr><td></td><td>' + label + '</td><td class="num">' + money(total.low) + '</td><td class="num">' + money(total.high) + '</td></tr></tfoot></table>'; }
    var base = rows('base'), cont = rows('contingent');
    return '<div class="card costs" id="bid-costs"><h2>Build the permitting allowance</h2>' +
      '<p class="hint">Permit fees, technical studies and listed connection charges. Add your own quote or range; uncheck work priced elsewhere. Sources remain attached when you edit. Construction, architectural design, utility extensions and mitigation work are excluded.</p>' +
      renderCoverageSummary() +
      (t.unpriced.length ? '<p class="unpriced-callout"><b>' + t.unpriced.length + ' items need a quote.</b> Unpriced work is outside these subtotals. Enter allowances before presenting a complete bid.</p>' : '') +
      table(base || '<tr><td colspan="4">No base items priced.</td></tr>', 'Priced base subtotal', t.base) +
      (cont ? '<h3>Additional allowances</h3><p class="hint">Possible triggers and alternative scopes. Confirm which apply before adding them together.</p>' + table(cont, 'If all listed allowances apply', t.contingent) : '') +
      '<p class="hint">Excluding a cost does not remove its requirement. Some agency review fees are unpublished and require an agency quote.</p></div>';
  }

  function renderCoverageSummary() {
    var gaps = Report.sourceGaps(state.screening);
    var notices = [];
    if (gaps.maps.length) notices.push('Map checks incomplete for ' + esc(gaps.maps.map(function (gap) { return gap.label; }).join(', ')) + '. Related permits and studies may still need an allowance. Refresh maps to retry or check the listed sources before finalizing the bid.');
    if (localSitingUnresolved()) notices.push(state.facts.jurisdiction.status === 'unknown' ?
      'Confirm the permitting authority at the work location before relying on local fees.' :
      'Confirm local siting and buffer rules with the permitting authority. Those rules can change the scope and cost.');
    if (gaps.records.length) notices.push('Record checks incomplete for ' + esc(gaps.records.map(function (gap) { return gap.label; }).join(', ')) + '. Confirm any prior permit or fee credit with the issuing agency.');
    return notices.length ? '<div class="coverage-callout">' + notices.map(function (notice) { return '<p>' + notice + '</p>'; }).join('') +
      (gaps.maps.length || gaps.records.length ? '<a href="#bid-source-coverage">See source coverage</a>' : '') + '</div>' : '';
  }

  function renderConstraints(g, f) {
    var qs = ['NW', 'NE', 'SW', 'SE'].map(function (q) {
      var Q = g.quadrants[q];
      if (Q.share_of_parcel_pct < 1) return '<div class="q empty"><b>' + q + '</b><span>not part of lot</span></div>';
      if (f.regional) return '<div class="q warn"><b>' + q + '</b><span>Unconfirmed</span><small>' + pct(Q.constrained_pct) + ' mapped footprint; buffers unresolved</small></div>';
      var cls = Q.constrained_pct >= 85 ? 'bad' : Q.constrained_pct >= 40 ? 'warn' : 'ok';
      var top = Q.by.filter(function (b) { return b.pct >= 10; }).slice(0, 2).map(function (b) { return labelOf(b.id); }).join(', ');
      return '<div class="q ' + cls + '"><b>' + q + '</b><span class="big">' + pct(Q.constrained_pct) + '</span><span>constrained</span>' + (top ? '<small>' + esc(top) + '</small>' : '') + '</div>';
    }).join('');
    function labelOf(id) { var k = state.constraints.filter(function (c) { return c.id === id; })[0]; return k ? k.short || k.label : id; }
    var rows = g.constraints.filter(function (c) { return c.pct > 0; }).sort(function (a, b) { return b.pct - a.pct; }).map(function (c) {
      var k = state.constraints.filter(function (x) { return x.id === c.id; })[0];
      return '<tr><td><i class="sw" style="background:' + TIER_STYLE[c.tier].color + '"></i>' + esc(c.label) + (k.basis ? '<small>' + esc(k.basis) + '</small>' : '') + '</td><td class="num">' + pct(c.pct) + '</td><td class="num">' + acres(c.sqft) + '</td></tr>';
    }).join('');
    var constrained = g.totals.core.pct + g.totals.buffer.pct;
    return '<div class="card constraints" id="bid-constraints"><h2>Preliminary site envelope</h2><p class="hint">Early bid · buffers and layout unconfirmed</p>' +
      (incompleteMap() ? '<p class="coverage-callout">Coverage incomplete. Percentages describe returned features only; remaining areas have not been cleared for siting.</p>' : '') +
      '<div class="quads">' + qs + '</div>' +
      (f.regional ? '<p>Inventory footprints are shown below. Regulatory buffers have not been applied; the remaining area is unresolved.</p>' : '<p>' + pct(constrained) + ' of the lot is inside a mapped feature or its standard buffer. About <b>' + acres(g.totals.clear.sqft + g.totals.review.sqft) + '</b> is outside them' +
      (g.totals.review.pct > 0 ? ', of which ' + acres(g.totals.review.sqft) + ' still triggers a study or review' : '') + '.</p>') +
      (rows ? '<table><thead><tr><th>Constraint</th><th class="num">Share of lot</th><th class="num">Area</th></tr></thead><tbody>' + rows + '</tbody></table>' : '<p class="hint">' + (incompleteMap() ? 'No constraints returned from the completed checks; other coverage remains unresolved.' : 'No mapped constraint reaches this lot.') + '</p>') +
      '<p class="hint">Quadrants split the lot at its centre point. ' + (f.regional ? 'Local regulatory buffers are not yet modeled for this county pack. ' : 'Buffers are the standard code widths measured from mapped features, before any averaging, reduction or increase. ') + 'Zoning setbacks, septic and drainfield reserve areas, easements and slopes not on the hazard map are not included. This is not a buildable-area determination.</p></div>';
  }

  function renderPermits(f) {
    var P = f.permits;
    if (f.regional) return '<div class="card permits" id="bid-permits"><h2>Permit reuse check</h2><p>Permit history is outside this lightweight county screening. Ask the issuing city, county, health authority or other agency to confirm existing approvals, expiry, scope and reuse before crediting prior work.</p></div>';
    if (P.status === 'unknown') return '<div class="card permits" id="bid-permits"><h2>Permit reuse check</h2><p class="unknown">County permit records could not be read' + (P.error ? ': ' + esc(P.error) : '') + '. Check the county permit portal.</p></div>';
    if (!P.items.length) return '<div class="card permits" id="bid-permits"><h2>Permit reuse check</h2><p>No county permit records are linked to this tax account. City permits, health district records and state or federal approvals are not in this dataset.</p></div>';
    var rows = P.items.slice(0, 40).map(function (i) {
      var flag = i.lapsed ? '<span class="badge required">Lapsed record</span>' : i.open ? '<span class="badge likely">Open record · confirm validity</span>' : '';
      return '<tr><td>' + esc(i.number) + '</td><td>' + esc(i.type) + '' + '</td><td>' + esc(i.status) + ' ' + flag + '</td><td>' + esc(i.submitted || '') + '</td><td>' + esc(i.expires || '') + '</td></tr>';
    }).join('');
    return '<div class="card permits" id="bid-permits"><h2>Permit reuse check <span class="hint">' + P.items.length + ' county records</span></h2>' +
      '<table><thead><tr><th>Permit</th><th>Type</th><th>Status</th><th>Submitted</th><th>Expires</th></tr></thead><tbody>' + rows + '</tbody></table>' +
      (P.truncated ? '<p class="coverage-callout">The permit service returned only part of the history. Missing rows are unknown.</p>' : '') + '<p class="hint">From the county permit table, keyed to this tax account. A finaled or approved permit covers the design that was approved then; a new or changed project generally needs its own review. City, health district, state and federal records are not included.</p></div>';
  }

  var STATUS_LABEL = { on_parcel: 'On the parcel', nearby: 'Nearby', none: 'Not mapped here', unknown: 'Could not check', found: 'Found' };
  function renderChecks(s) {
    function sourceLabel(source) {
      return /^https:\/\//.test(source.url) ? '<a href="' + esc(source.url) + '" target="_blank" rel="noopener">' + esc(source.label) + '</a>' : esc(source.label);
    }
    var rows = Object.keys(s.layers).map(function (id) {
      var r = s.layers[id], l = r.layer;
      var detail = r.error || (r.kind === 'features' && r.features.length && !r.features[0].on_parcel ? Math.round(r.features[0].distance_ft) + ' ft ' + r.features[0].bearing : '');
      return '<tr class="' + r.status + '"><td>' + sourceLabel(l) + '<small>' + esc(l.publisher) + (l.caveat ? ' · ' + esc(l.caveat) : '') + '</small></td><td><span class="st ' + r.status + '">' + (r.truncated && r.status !== 'unknown' ? 'Partial result · incomplete' : STATUS_LABEL[r.status]) + '</span>' + (detail ? '<small>' + esc(detail) + '</small>' : '') + '</td><td class="num">' + (r.search_ft ? r.search_ft + ' ft' : 'parcel') + '</td></tr>';
    }).join('');
    rows += Object.keys(s.tables).map(function (id) {
      var r = s.tables[id];
      return '<tr class="' + r.status + '"><td>' + sourceLabel(r.table) + '</td><td>' + (r.truncated ? 'Partial result · incomplete' : r.status === 'none' ? 'No linked rows' : STATUS_LABEL[r.status]) + (r.error ? '<small>' + esc(r.error) + '</small>' : '') + '</td><td>account</td></tr>';
    }).join('');
    var unknown = Object.values(s.layers).concat(Object.values(s.tables)).filter(function (r) { return r.status === 'unknown' || r.truncated; }).length;
    return '<details class="card checks" id="bid-source-coverage"' + (unknown ? ' open' : '') + '><summary><h2>Source coverage <span class="hint">' + Object.keys(s.layers).length + ' map layers' + (unknown ? ', ' + unknown + ' incomplete source checks' : '') + '</span></h2></summary>' +
      '<table><thead><tr><th>Layer</th><th>Result</th><th class="num">Search</th></tr></thead><tbody>' + rows + '</tbody></table>' +
      '<p class="hint">&ldquo;Not mapped here&rdquo; describes the map, not the ground. Screened ' + esc(s.screened_at.slice(0, 16).replace('T', ' ')) + ' UTC.</p></details>';
  }

  function renderLimits() {
    return '<div class="card limits"><h2>How to use this</h2><ul>' +
      '<li><b>Required</b> means a code trigger is met by the project itself or by a feature mapped on the lot. <b>Likely</b> means a mapped feature is close enough that the code calls for review. <b>Possible</b> depends on something maps cannot show.</li>' +
      '<li>Agency fees are copied from published fee schedules with their effective dates. Consultant costs are market ranges, not quotes.</li>' +
      '<li>Nothing here is an approval, a determination or legal advice. Agencies decide; maps are often wrong at the scale of a single lot.</li>' +
      (DATA.region ? '<li>County source revision ' + esc(DATA.meta.reference_revision) + '; reviewed ' + esc(DATA.region.checked) + '; review due ' + esc(DATA.region.valid_through) + '.</li>' : '') + '<li>Research baseline ' + esc(DATA.meta.research_date) + '; individual sources show later checks. Maps use the dated snapshot above; refresh for current coverage.</li>' +
      '</ul></div>';
  }

  // ---------------------------------------------------------------- events
  function onCostEdit(e) {
    var tr = e.target.closest('tr[data-fee]');
    if (!tr) return;
    var id = tr.dataset.fee, o = Object.assign({}, state.overrides[id] || {});
    if (e.target.classList.contains('inc')) o.excluded = !e.target.checked;
    if (e.target.classList.contains('cost-note')) o.note = e.target.value;
    if (e.target.classList.contains('lo') || e.target.classList.contains('hi')) {
      var lo = tr.querySelector('.lo').value, hi = tr.querySelector('.hi').value;
      if (lo === '' || hi === '' || !Number.isFinite(Number(lo)) || !Number.isFinite(Number(hi)) || Number(lo) < 0 || Number(hi) < Number(lo)) {
        setStatus('Enter both low and high amounts; high must be at least low. Your previous saved allowance is unchanged.', 'warn'); return;
      }
      o.low = Number(lo); o.high = Number(hi);
    }
    state.overrides[id] = o;
    setStatus(''); evaluate();
  }

  async function draftOptions() {
    var drafts = await window.BidAccount.request("list");
    $('saved-bids').innerHTML = '<option value="">Open a saved bid…</option>' + drafts.map(function (d) {
      return '<option value="' + esc(d.id) + '">' + esc(d.title) + '</option>';
    }).join('');
    $('saved-bids').value = state.draftId || '';
  }
  async function saveBid() {
    if (!state.report || state.busy || state.restoring) return;
    try {
      state.draftId = state.draftId || crypto.randomUUID();
      var savingId = state.draftId;
      await window.BidAccount.request('save', {draft: window.BidDrafts.snapshot(state, readProject(), $('bid-title').value, $('bid-notes').value, readAgency())});
      if (state.draftId !== savingId) return;
      await draftOptions();
      $('save-status').textContent = 'Saved to your account · ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      history.replaceState(null, '', '#draft=' + encodeURIComponent(state.draftId));
    } catch (err) { $('save-status').textContent = 'Not saved: ' + err.message + ' Use Copy bid memo to keep a copy.'; }
  }
  async function openDraft(id) {
    if (state.busy) return;
    var opening = ++openVersion;
    try {
      var d = await window.BidAccount.request('get', {id:id});
      if (opening !== openVersion) return;
      if (!d) throw new Error('This saved bid is unavailable.');
      await selectCounty(d.screening.pack_id, false);
      if (opening !== openVersion) return;
      state.pack = PACKS[d.screening.pack_id]; state.draftId = d.id;
      state.referenceRevision = DATA.meta.reference_revision || DATA.meta.shared_revision;
      state.parcel = Screen.buildParcel([{ geometry: d.parcel.geometry }], d.parcel);
      state.screening = d.screening; state.screening.parcel = state.parcel; state.constraintLand = null;
      state.overrides = d.overrides || {};
      state.facts = state.pack.deriveFacts(state.screening);
      state.constraints = RULESETS[state.pack.constraint_ruleset || state.pack.id].constraints(state.screening, state.facts, DATA);
      state.grid = Geo.gridAnalyze(state.parcel.shape, state.constraints, { targetSamples: 3000 });
      $('ptype').value = d.project.type; fillAssumptions(d.project.type, d.project);
      $('q').value = state.facts.parcel.situs || state.parcel.parcel_key;
      $('bid-title').value = d.title; $('bid-notes').value = d.notes;
      // A saved assessment's publisher wins over the current account default, including an explicit blank.
      $('bid-agency').value = typeof d.agency_name === 'string' ? d.agency_name : '';
      $('intro').hidden = true;
      setStatus('Saved map snapshot reopened; refresh maps for current coverage. Prices use the loaded source library.' + (d.screening.reference_revision && d.screening.reference_revision !== state.referenceRevision ? ' The reference revision has changed since this snapshot; review recalculated allowances and retained custom quotes.' : ''), 'warn');
      history.replaceState(null, "", "#draft=" + encodeURIComponent(d.id));
      $("saved-bids").value = d.id;
      $("save-status").textContent = "Opened saved account bid";
      state.restoring = true;
      try { evaluate(); drawParcel(state.parcel); drawAnalysis(); } finally { state.restoring = false; }
    } catch (err) { setStatus('Could not reopen this bid: ' + esc(err.message), 'error'); }
  }
  function newBid() {
    ++openVersion;
    ++searchVersion; clearTimeout(searchTimer);
    if (state.busy) return;
    state.parcel = state.screening = state.facts = state.grid = state.report = state.draftId = null;
    state.guestSelection = null;
    state.estimateSelection = null;
    state.overrides = {}; $('q').value = ''; $('bid-title').value = ''; $('bid-notes').value = '';
    $('results').hidden = $('bid-details').hidden = $('legend').hidden = $('estimate-preview').hidden = true;
    $('intro').hidden = false; $('suggestions').hidden = true;
    $('saved-bids').value = ''; $('ptype').value = 'new_sfr'; fillAssumptions('new_sfr');
    parcelLayer.clearLayers(); overlayGroup.clearLayers(); gridGroup.clearLayers(); quadGroup.clearLayers();
    $('map-coverage').textContent = 'Choose a parcel to see mapped constraints and potential siting areas.';
    document.querySelector('.map-heading').classList.remove('incomplete');
    $('save-status').textContent = 'Saved bids are private to your account and collaborators';
    renderExport();
    setStatus(''); setBusy(false); history.replaceState(null, '', location.pathname + location.search + (readAgency() ? '#agency=' + encodeURIComponent(readAgency()) : '')); $('q').focus();
  }

  function readAgency() { return window.BidExports.agencyName($('bid-agency').value); }
  function renderExport() {
    $('print-agency').textContent = readAgency() || 'Prepared by: agency not specified';
    $('print-title').textContent = $('bid-title').value || 'Permitting scope for bid';
    $('print-notes').textContent = $('bid-notes').value;
    $('print-parcel-map').innerHTML = state.report ? window.BidExports.mapSvg(state.parcel, state.grid, state.screening, {
      agency: readAgency(), title: $('bid-title').value, incomplete: incompleteMap()
    }) : '';
  }
  function downloadMap() {
    if (!state.report || state.busy) return;
    renderExport();
    var svg = $('print-parcel-map').innerHTML;
    if (!svg) { toast('Parcel geometry is unavailable for export.'); return; }
    var url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }));
    var link = document.createElement('a');
    link.href = url; link.download = 'parcel-' + String(state.parcel.parcel_key || 'map').replace(/[^a-z0-9_-]/gi, '-') + '.svg';
    document.body.appendChild(link); link.click(); link.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  function copyMemo() {
    var text = Report.memo(state.report, state.facts, state.grid, state.screening, DATA, { title: $('bid-title').value, notes: $('bid-notes').value, agency: readAgency() });
    var done = function () { toast('Bid memo copied to the clipboard.'); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, fallback);
    else fallback();
    function fallback() {
      var ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select();
      try { if (document.execCommand('copy')) done(); else toast('Copy failed. Use Print instead.'); } catch (err) { toast('Copy failed. Use Print instead.'); }
      document.body.removeChild(ta);
    }
  }

  async function selectCounty(id, reset) {
    ++searchVersion; clearTimeout(searchTimer); $('suggestions').hidden=true;
    if (state.busy) throw new Error('Wait for the current screening to finish.');
    var previous = state.pack.id;
    if (id === previous && (id === 'wa-kitsap' || DATA.region)) return;
    if (reset) newBid();
    setBusy(true); setStatus('Loading county sources…', 'busy');
    try {
      var d = regionLoader ? await regionLoader.load(id) : window.BID_DATA;
      if (id !== 'wa-kitsap' && (!d.region || d.region.id !== id)) throw new Error('County sources unavailable.');
      if (id !== 'wa-kitsap') PACKS[id] = window.BidRegionalPack.create(d.region);
      DATA = d; state.pack = PACKS[id];
      $('a-prior_planning_review').closest('label').hidden = !!d.region;
      updateGuidance();
      $('jurisdiction').value = id;
      $('examples').innerHTML = state.pack.examples.map(function(x,i){return '<a href="#" data-example="'+i+'">'+esc(x.label)+'</a>';}).join(' · ');
      map.setView(state.pack.center, state.pack.zoom);
      $('q').placeholder = id === 'wa-skagit' ? 'Street address or P-number' : 'Street address or parcel number';
      setStatus(d.region ? esc(d.region.coverage_note) : '', d.region ? 'warn' : '');
    } catch (err) { $('jurisdiction').value = previous; throw err; }
    finally { setBusy(false); }
  }

  function init() {
    Object.keys(Engine.EV_SCOPES).forEach(function (key) {
      $('a-ev_charging').add(new Option(Engine.EV_SCOPES[key], key));
    });
    $('agency-scope-fields').innerHTML = Object.keys(Engine.SCOPE_FIELDS).map(function (key) {
      var field = Engine.SCOPE_FIELDS[key];
      return '<label>' + esc(field.label) + '<select id="a-' + key + '">' + Object.keys(field.choices).map(function (value) { return '<option value="' + value + '">' + esc(field.choices[value]) + '</option>'; }).join('') + '</select></label>';
    }).join('');
    if (window.BidGuidance) window.BidGuidance.mount(document);
    var sel = $('ptype');
    Object.keys(Engine.PROJECT_TYPES).forEach(function (k) {
      var o = document.createElement('option'); o.value = k; o.textContent = Engine.PROJECT_TYPES[k].label; sel.appendChild(o);
    });
    var js = $('jurisdiction');
    DATA.meta.jurisdictions.forEach(function (j) {
      var o = document.createElement('option'); o.value = j.id; o.textContent = j.name + (j.available ? '' : ' (planned)'); o.disabled = !j.available; js.appendChild(o);
    });
    var params = Object.fromEntries(new URLSearchParams(location.hash.slice(1)));
    $('bid-agency').value = window.BidExports.agencyName(params.agency);
    if (params.type && Engine.PROJECT_TYPES[params.type]) sel.value = params.type;
    fillAssumptions(sel.value);
    if (guest) {
      $('assumptions').open = true;
      $('q-help').open = false;
      $('btn-estimate').hidden = false;
    }
    initMap();
    // If the page is served by bid-assistant/server.js, use its relay as a fallback for map
    // servers that refuse cross-origin browser requests.
    if (/^https?:$/.test(location.protocol)) {
      fetch('proxy/ping').then(function (r) { return r.ok ? r.text() : ''; }).then(function (t) { if (t === 'ok') window.BidArcgis.setProxy('proxy?url='); }).catch(function () {});
    }

    js.addEventListener('change', function(){ selectCounty(js.value, true).catch(function(e){setStatus('County sources could not be loaded: '+esc(e.message), 'error');}); });
    $('search-form').addEventListener('submit', onSearch);
    $('q').addEventListener('input', function(){
      ++searchVersion; clearTimeout(searchTimer); $('suggestions').hidden=true;
      if(state.busy)return;
      if (guest) {
        state.guestSelection = null;
        state.estimateSelection = null;
        $('btn-estimate').disabled = $('estimate-preview').hidden = true;
      }
      setStatus('');
      if(this.value.trim().length>=3)searchTimer=setTimeout(function(){onSearch(null,true);},400);
    });
    sel.addEventListener('change', function () { fillAssumptions(sel.value); evaluate(); });
    $('assumptions').addEventListener('input', updateGuidance);
    $('agency-assumptions').addEventListener('input', updateGuidance);
    $('assumptions').addEventListener('change', evaluate);
    $('agency-assumptions').addEventListener('change', evaluate);
    $('trade-assumptions').addEventListener('change', evaluate);
    $('search-form').addEventListener('change', function () {
      if (!guest || !state.estimateSelection) return;
      state.estimateSelection = null;
      $('estimate-preview').hidden = true;
      setStatus('Project assumptions changed. Get an updated estimate.', '');
    });
    $('results').addEventListener('change', onCostEdit);
    $('btn-print').addEventListener('click', function () { renderExport(); window.print(); });
    $('btn-map-export').addEventListener('click', downloadMap);
    // Closed <details> do not print, so open them for the print run and restore afterwards.
    var reopened = [], priorPrintTitle = null;
    window.addEventListener('beforeprint', function () {
      if (priorPrintTitle === null) priorPrintTitle = document.title;
      document.title = [readAgency(), $('bid-title').value || 'Bid assessment'].filter(Boolean).join(' — ');
      reopened = Array.prototype.filter.call(document.querySelectorAll('#results details:not([open])'), function (d) { return !d.classList.contains('cite'); });
      reopened.forEach(function (d) { d.open = true; });
      renderExport();
    });
    window.addEventListener('afterprint', function () { reopened.forEach(function (d) { d.open = false; }); reopened = []; if (priorPrintTitle !== null) document.title = priorPrintTitle; priorPrintTitle = null; map.invalidateSize(); });
    $('btn-copy').addEventListener('click', copyMemo);
    $('btn-full-report').addEventListener('click', function () {
      if (state.estimateSelection) window.BidAccount.request('report', screeningRequest(state.estimateSelection, state.estimateLabel))
        .catch(function (err) { setStatus(esc(err.message), 'error'); });
    });
    $('btn-estimate').addEventListener('click', function () {
      if (state.guestSelection) loadParcel(state.guestSelection, state.guestLabel);
    });
    $('btn-save').addEventListener('click', saveBid);
    $('btn-new').addEventListener('click', newBid);
    $('btn-share').addEventListener('click', function () { $('bid-sharing').hidden = !$('bid-sharing').hidden; });
    $('share-bid-form').addEventListener('submit', async function (event) {
      event.preventDefault();
      try {
        if (!state.draftId) throw new Error('Save a bid before sharing it.');
        await window.BidAccount.request('share', {id:state.draftId,email:$('share-email').value.trim(),role:$('share-role').value});
        $('share-status').textContent = $('share-role').value === 'remove' ? 'Access removed.' : 'Access granted. The collaborator can sign in to open the bid. No email was sent.';
      } catch (err) { $('share-status').textContent = err.message; }
    });
    try { $('btn-import-legacy').hidden = !window.BidDrafts.list(localStorage).length; } catch (_) { /* Preserve unreadable legacy storage. */ }
    $('btn-import-legacy').addEventListener('click', async function () {
      if (!window.confirm('Import the old bids stored in this browser into your signed-in account? Only continue if these are your bids.')) return;
      this.disabled = true;
      try {
        var existing = await window.BidAccount.request('list');
        var drafts = window.BidDrafts.list(localStorage);
        for (var d of drafts) {
          if (!existing.some(function(x) { return x.id === d.id; })) await window.BidAccount.request('save', {draft:d});
        }
        localStorage.removeItem('davapprove.bid-drafts.v1');
        this.hidden = true;
        await draftOptions();
        $('save-status').textContent = 'Previous browser bids imported to your account.';
      } catch (err) { $('save-status').textContent = 'Import incomplete; browser copies preserved. ' + err.message; }
      finally { this.disabled = false; }
    });
    $('btn-refresh').addEventListener('click', function () { var key = state.parcel.parcel_key; loadParcel({ parcel: key }, 'parcel ' + key, true); });
    $('saved-bids').addEventListener('change', function () { if (this.value) openDraft(this.value); });
    ['bid-title', 'bid-notes', 'bid-agency'].forEach(function (id) { $(id).addEventListener('change', function () { if (state.report) renderExport(); saveBid(); }); });
    document.querySelector('.section-nav').addEventListener('click', function (e) { var a = e.target.closest('a'); if (a) { e.preventDefault(); var el = $(a.hash.slice(1)); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); } });
    $('results').addEventListener('click', function (e) { if (e.target.classList.contains('reset-cost')) { delete state.overrides[e.target.closest('tr').dataset.fee]; evaluate(); } });
    if (!guest) draftOptions().catch(function(err) { $('save-status').textContent = err.message; });

    $('examples').innerHTML = state.pack.examples.map(function (x, i) { return '<a href="#" data-example="' + i + '">' + esc(x.label) + '</a>'; }).join(' · ');
    document.addEventListener('click', function (e) {
      var a = e.target.closest('a[data-example]');
      if (!a) return;
      e.preventDefault();
      if (state.busy) return;
      var x = state.pack.examples[Number(a.dataset.example)];
      sel.value = x.type; fillAssumptions(x.type); $('q').value = '';
      chooseParcel({ parcel: x.parcel_key }, x.label);
    });
    var pending;
    if (managed && !guest) {
      try {
        pending = JSON.parse(sessionStorage.getItem('davapprove.pending-bid'));
        sessionStorage.removeItem('davapprove.pending-bid');
      } catch (_) { /* The assessment can be started again when storage is unavailable. */ }
    }
    if (pending && pending.input) {
      var input = pending.input;
      selectCounty(input.county, false).then(function () {
        sel.value = Object.prototype.hasOwnProperty.call(Engine.PROJECT_TYPES, input.project.type) ? input.project.type : 'new_sfr';
        fillAssumptions(sel.value, input.project);
        $('q').value = pending.label || '';
        return loadParcel(input.parcel ? { parcel: input.parcel } : { point: input.point }, pending.label || 'the selected parcel');
      }).catch(function (e) { setStatus(esc(e.message), 'error'); });
    } else if (params.draft && !guest) openDraft(params.draft);
    else if (params.parcel) selectCounty(params.county || 'wa-kitsap', false).then(function(){chooseParcel({ parcel: params.parcel }, 'Parcel ' + params.parcel);}).catch(function(e){setStatus(esc(e.message),'error');});
    window.BidApp = { state: state };
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
