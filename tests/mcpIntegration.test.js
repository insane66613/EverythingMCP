import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { resolve } from 'node:path';
import test from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

async function exercise(status, payload) {
  const backend = createServer((_req, res) => {
    res.statusCode = status;
    res.setHeader('Content-Type','application/json');
    res.end(JSON.stringify(payload));
  });
  backend.listen(0,'127.0.0.1');
  await once(backend,'listening');
  const addr = backend.address();
  const stderr = [];
  const client = new Client({name:'health-contract-test',version:'1.0.0'}, {capabilities:{}});
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [resolve('dist/index.js')],
    env: {
      ...process.env,
      EVERYTHING_API_URL: `http://127.0.0.1:${addr.port}`,
      EVERYTHING_AUTH: 'Basic test-nonsecret-fixture',
    },
    stderr: 'pipe',
  });
  transport.stderr?.on('data', bytes => stderr.push(String(bytes)));
  try {
    await client.connect(transport);
    const listed = await client.listTools();
    assert.deepEqual(listed.tools.map(t => t.name), ['search_files']);
    const result = await client.callTool({name:'search_files',arguments:{query:'synthetic_har_metadata',count:1}});
    return {result, logs: stderr.join('')};
  } finally {
    await client.close().catch(()=>{});
    await new Promise((resolveDone,reject) => backend.close(e=>e?reject(e):resolveDone()));
  }
}

test('native MCP initialize/list/search and sanitized internal stderr', async () => {
  const {result,logs} = await exercise(200, {
    totalResults: 1,
    results: [{type:'file',name:'synthetic.har',path:'C:\\Sensitive\\Fixture',size:21}],
  });
  assert.notEqual(result.isError, true);
  assert.equal(result.structuredContent.totalResults,1);
  assert.equal(result.structuredContent.results[0].name,'synthetic.har');
  assert.equal(logs.includes('C:\\Sensitive\\Fixture'), false);
  assert.equal(logs.includes('test-nonsecret-fixture'), false);
});

test('native MCP does not leak HTTP errors or query details', async () => {
  const {result,logs} = await exercise(401, {error:'secret fixture excluded'});
  assert.equal(result.isError, true);
  assert.match(result.structuredContent.error,/backend unavailable/);
  assert.equal(logs.includes('secret fixture'), false);
  assert.equal(logs.includes('test-nonsecret-fixture'), false);
});
