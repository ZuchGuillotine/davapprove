from fastapi.testclient import TestClient

from app import bid_screening
from app.config import Settings
from app.main import create_app


HEADERS = {'Accept': 'application/json, text/event-stream', 'MCP-Protocol-Version': '2025-11-25'}


def rpc(client, method, params, **headers):
    return client.post('/mcp', headers={**HEADERS, **headers},
                       json={'jsonrpc': '2.0', 'id': 1, 'method': method, 'params': params})


def call(client, **arguments):
    response = rpc(client, 'tools/call', {'name': 'estimate_permitting_costs', 'arguments': arguments})
    assert response.status_code == 200, response.text
    result = response.json()['result']
    assert not result.get('isError'), result
    data = result['structuredContent']
    assert result['content'][0]['text'] == data['summary']
    return data


def test_tool_discovery_and_partial_intake(tmp_path):
    with TestClient(create_app(Settings(mode='demo', data_dir=tmp_path)), base_url='http://localhost') as client:
        init = rpc(client, 'initialize', {
            'protocolVersion': '2025-11-25', 'capabilities': {},
            'clientInfo': {'name': 'Davapprove test client', 'version': '1.0'},
        })
        assert init.json()['result']['capabilities']['tools'] is not None
        tool, = rpc(client, 'tools/list', {}).json()['result']['tools']
        assert tool['name'] == 'estimate_permitting_costs'
        assert tool['annotations']['readOnlyHint'] is True
        assert tool['outputSchema']['properties']['next_questions']
        assert not tool['inputSchema'].get('required')
        location = {'county': 'Kitsap County', 'address': '123 Example Road'}
        assert call(client, project={'type': 'remodel'})['next_questions'][0]['field'] == 'location'
        assert call(client, location=location, project={'type': 'remodel'})['next_questions'][0]['field'] == 'project.type'
        assert call(client, location=location, project={'type': 'addition'})['next_questions'][0]['field'] == 'project.new_sqft'
        assert call(client, location={'county': 'Pierce County'}, project={'type': 'new_home'})['status'] == 'outside_coverage'


def test_no_parcel_preview_uses_published_formula_without_claiming_screening(tmp_path):
    with TestClient(create_app(Settings(mode='demo', data_dir=tmp_path)), base_url='http://localhost') as client:
        location = {'county': 'Kitsap County', 'no_parcel_yet': True}
        project = {'type': 'detached_adu', 'new_sqft': 700}
        unconfirmed = call(client, location=location, project=project)
        assert unconfirmed['items'] == []
        result = call(client, location={**location, 'jurisdiction_type': 'unincorporated'}, project=project)
        assert result['status'] == 'jurisdiction_preview'
        assert result['coverage']['parcel_screened'] is False
        assert result['jurisdiction']['status'] == 'unverified'
        assert result['next_questions'] == []
        line, = result['items']
        assert line['range']['low'] > 0
        assert 'Building%20Valuation%20Determination.pdf' in ' '.join(s['url'] for s in line['sources'])
        assert result['reference']['revision']


def test_mcp_reuses_guest_quota_and_rejects_untrusted_origins(tmp_path, monkeypatch):
    attempts = []

    def reserve(data_dir, visitor):
        attempts.append((data_dir, visitor))
        return 12

    monkeypatch.setattr(bid_screening, 'reserve_guest_estimate', reserve)
    settings = Settings(mode='demo', data_dir=tmp_path, bid_client_ip_header='CF-Connecting-IP')
    with TestClient(create_app(settings), base_url='http://localhost',
                    headers={'CF-Connecting-IP': '203.0.113.4'}) as client:
        assert rpc(client, 'tools/list', {}, Origin='https://unknown.example').status_code == 403
        result = call(client, location={'county': 'wa-kitsap', 'parcel_number': '1224310'},
                      project={'type': 'detached_adu', 'new_sqft': 600})
        assert result['status'] == 'rate_limited'
        assert result['retry_after_seconds'] == 12
        assert len(attempts) == 1


def test_city_preview_prices_only_scoped_items_and_does_not_repeat_an_unknown_answer(tmp_path):
    with TestClient(create_app(Settings(mode='demo', data_dir=tmp_path)), base_url='http://localhost') as client:
        location = {'city': 'Bremerton', 'no_parcel_yet': True}
        project = {'type': 'addition'}
        first = call(client, location=location, project=project)
        assert first['next_questions'][0]['field'] == 'project.construction_value'
        assert first['items'] and all(item['range'] is None for item in first['items'])
        unknown = call(client, location=location, project={**project, 'construction_value': 'unknown'})
        assert unknown['next_questions'] == []
        priced = call(client, location=location, project={**project, 'construction_value': 75_000})
        assert priced['status'] == 'jurisdiction_preview'
        assert [item['id'] for item in priced['items']] == ['br-building', 'br-plan-review']
        assert all(item['range']['low'] > 0 and item['sources'] for item in priced['items'])
        conversion = call(client, location=location, project={'type': 'adu_conversion'})
        assert conversion['status'] == 'scope_not_priced'
        assert not conversion['items']
