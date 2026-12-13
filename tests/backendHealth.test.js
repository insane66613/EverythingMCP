import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import test from 'node:test';
import { isSearchResponse, probeEverythingHttp, startSemanticHealthMonitor } from '../dist/backendHealth.js';

async function withServer(handler, fn) {
  const server = createServer(handler);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const address = server.address();
    await fn(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
}

test('semantic JSON schema rejects HTML or fake success', () => {
  assert.equal(isSearchResponse({totalResults:0, results:[]}), true);
  assert.equal(isSearchResponse({totalResults:1, results:'[]'}), false);
  assert.equal(isSearchResponse('<html>login</html>'), false);
  assert.equal(isSearchResponse({results:[]}), false);
});

test('probe sends one small authenticated metadata-only search', async () => {
  let seen = false;
  await withServer((req, res) => {
    seen = true;
    const url = new URL(req.url, 'http://localhost');
    assert.equal(req.headers.authorization, 'Basic local-health-fixture');
    assert.equal(url.searchParams.get('j'), '1');
    assert.equal(url.searchParams.get('count'), '1');
    assert.match(url.searchParams.get('search'), /SEMANTIC_PROBE/);
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({totalResults:0, results:[]}));
  }, async url => {
    assert.equal(await probeEverythingHttp(url, 'Basic local-health-fixture'), true);
  });
  assert.equal(seen, true);
});

test('probe does not accept access denied, HTML, or redirect', async () => {
  for (const [status,body] of [[401,'forbidden'],[200,'<html>login</html>'],[302,'redirect']]) {
    await withServer((_req, res) => {
      res.statusCode = status;
      if (status === 302) res.setHeader('Location', 'http://example.invalid');
      res.end(body);
    }, async url => {
      assert.equal(await probeEverythingHttp(url, 'Basic local-fixture'), false);
    });
  }
  assert.equal(await probeEverythingHttp('file:///tmp', ''), false);
});

test('probe rejects oversized response', async () => {
  await withServer((_req, res) => {
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({totalResults:0,results:[], padding:'X'.repeat(70_000)}));
  }, async url => assert.equal(await probeEverythingHttp(url, ''), false));
});

test('monitor reports transitions only and suppresses overlapping sampling', async () => {
  const state = [true, true, false, false, true];
  const logs = [];
  const monitor = startSemanticHealthMonitor(
    async () => state.shift() ?? true, message => logs.push(message), 60_000,
  );
  await new Promise(resolve => setTimeout(resolve, 20));
  for (let i = 0; i < 4; i++) await monitor.sample();
  monitor.stop();
  assert.equal(logs.length, 3);
  assert.match(logs[0], /ready/);
  assert.match(logs[1], /unavailable/);
  assert.match(logs[2], /ready/);
  assert.equal(logs.some(item => /password|Basic|Authorization|\.har/.test(item)), false);
});
