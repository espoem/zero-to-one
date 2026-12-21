import test from 'node:test';
import assert from 'node:assert';

test('integration - live observability stack endpoints check', async (t) => {
  const baseUrl = process.env.OBSERVABILITY_LIVE_URL;
  if (!baseUrl) {
    t.skip(
      'Local Prometheus-compatible live stack not running; set OBSERVABILITY_LIVE_URL to its base URL to run /-/healthy and /-/ready probes',
    );
    return;
  }
  for (const path of ['/-/healthy', '/-/ready']) {
    const response = await fetch(`${baseUrl}${path}`);
    assert.ok(response.ok, `${path} returned ${response.status}`);
  }
});
