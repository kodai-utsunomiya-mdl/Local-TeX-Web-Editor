import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import test from 'node:test';
import { BrowserSession } from '../web/src/browser-session.js';

function streamingServer() {
  const connections = [];
  const request = async (url, options) => {
    const connection = { url, options };
    connections.push(connection);
    const body = new ReadableStream({
      start(controller) {
        connection.close = () => controller.close();
        connection.send = value => controller.enqueue(value instanceof Uint8Array ? value : new TextEncoder().encode(value));
        options.signal.addEventListener('abort', () => controller.error(new DOMException('Closed', 'AbortError')), { once: true });
      },
    });
    return { ok: true, body };
  };
  return { connections, request };
}

test('the default fetch receives the browser global object as its receiver', async context => {
  const server = streamingServer();
  const statuses = [];
  const receivers = [];
  context.mock.method(globalThis, 'fetch', function (...args) {
    receivers.push(this);
    if (this !== globalThis) throw new TypeError('Illegal invocation');
    return server.request(...args);
  });
  const session = new BrowserSession({ token: 'local-token', onConnectionChange: value => statuses.push(value) });
  try {
    session.start();
    await delay(0);
    assert.equal(receivers.length, 1);
    assert.equal(receivers[0], globalThis);
    assert.equal(server.connections.length, 1);
    assert.deepEqual(statuses, [true]);
  } finally {
    session.stop();
  }
});

test('a named editor receives update events across UTF-8 and stream boundaries', async () => {
  const server = streamingServer(), events = [];
  const session = new BrowserSession({ token: 'local-token', clientId: 'editor-one', fetch: server.request, onMessage: event => events.push(event) });
  try {
    session.start(); await delay(0);
    assert.equal(server.connections[0].url, '/api/session?clientId=editor-one');
    const first = { type: 'prepare-update', attemptId: 'first', message: '保存中です．' };
    const bytes = new TextEncoder().encode(`: connected\r\n\r\ndata: ${JSON.stringify(first)}\r\n\r\n`);
    for (let offset = 0; offset < bytes.length; offset += 3) server.connections[0].send(bytes.slice(offset, offset + 3));
    await delay(0);
    assert.deepEqual(events, [first]);
    server.connections[0].send('data: invalid\n\ndata: {"type":"update-cancelled","attemptId":"first"}\n\n');
    await delay(0);
    assert.equal(events.length, 2);
    assert.equal(events[1].type, 'update-cancelled');
  } finally { session.stop(); }
});

test('a pending preparation does not delay the cancellation event', async () => {
  const server = streamingServer(), events = [];
  let finish;
  const wait = new Promise(resolve => { finish = resolve; });
  const session = new BrowserSession({ token: 'local-token', fetch: server.request, onMessage: event => {
    events.push(event.type);
    return event.type === 'prepare-update' ? wait : undefined;
  } });
  try {
    session.start(); await delay(0);
    server.connections[0].send('data: {"type":"prepare-update","attemptId":"first"}\n\ndata: {"type":"update-cancelled","attemptId":"first"}\n\n');
    await delay(0);
    assert.deepEqual(events, ['prepare-update', 'update-cancelled']);
  } finally { finish(); session.stop(); }
});

test('one tab opens one authenticated stream and aborts it when stopped', async () => {
  const server = streamingServer();
  const statuses = [];
  const session = new BrowserSession({ token: 'local-token', fetch: server.request, onConnectionChange: value => statuses.push(value), retryDelays: [1] });
  session.start(); session.start();
  await delay(0);
  assert.equal(server.connections.length, 1);
  assert.equal(server.connections[0].url, '/api/session');
  assert.equal(server.connections[0].options.headers['X-Local-Token'], 'local-token');
  assert.deepEqual(statuses, [true]);
  session.stop();
  assert.equal(server.connections[0].options.signal.aborted, true);
  await delay(10);
  assert.equal(server.connections.length, 1);
});

test('a resumed tab reconnects while the old stream finishes aborting', async () => {
  const server = streamingServer();
  const session = new BrowserSession({ token: 'local-token', fetch: server.request, retryDelays: [1] });
  session.start();
  await delay(0);
  session.stop(); session.start();
  await delay(0);
  assert.equal(server.connections.length, 2);
  assert.equal(server.connections[1].options.signal.aborted, false);
  session.start();
  assert.equal(server.connections.length, 2);
  session.stop();
});

test('a disconnected stream reconnects and stopping cancels a pending retry', {timeout: 3000}, async () => {
  const server = streamingServer();
  const statuses = [];
  let reconnected;
  const ready = new Promise(resolve => { reconnected = resolve; });
  const session = new BrowserSession({
    token: 'local-token', fetch: server.request, retryDelays: [1],
    onConnectionChange(value) {
      statuses.push(value);
      if (value && server.connections.length === 2) reconnected();
    },
  });
  session.start();
  await delay(0);
  server.connections[0].close();
  await ready;
  assert.equal(server.connections.length, 2);
  assert.deepEqual(statuses, [true, false, true]);
  server.connections[1].close();
  await delay(0);
  session.stop();
  const count = server.connections.length;
  await delay(10);
  assert.equal(server.connections.length, count);
});

test('a brief fetch failure retries without requiring the editor to reload', async () => {
  const server = streamingServer();
  let attempts = 0;
  const session = new BrowserSession({
    token: 'local-token', retryDelays: [1],
    fetch: (...args) => ++attempts === 1 ? Promise.reject(new TypeError('Connection interrupted')) : server.request(...args),
  });
  session.start();
  await delay(10);
  assert.equal(attempts, 2);
  assert.equal(server.connections.length, 1);
  session.stop();
});

test('resuming replaces an unfinished stream without waiting for its close callback', async () => {
  const server = streamingServer();
  const statuses = [];
  const session = new BrowserSession({ token: 'local-token', fetch: server.request, onConnectionChange: value => statuses.push(value) });
  try {
    session.start();
    await delay(0);
    const old = server.connections[0];
    session.resume();
    await delay(0);
    assert.equal(old.options.signal.aborted, true);
    assert.equal(server.connections.length, 2);
    assert.equal(server.connections[1].options.signal.aborted, false);
    assert.deepEqual(statuses, [true, true]);
    await delay(10);
    assert.equal(server.connections.length, 2);
  } finally {
    session.stop();
  }
});

test('resuming retries immediately when a sleeping tab had a delayed retry', async () => {
  const server = streamingServer();
  const session = new BrowserSession({ token: 'local-token', fetch: server.request, retryDelays: [60_000] });
  try {
    session.start();
    await delay(0);
    server.connections[0].close();
    await delay(0);
    assert.equal(server.connections.length, 1);
    assert.notEqual(session.timer, null);
    session.resume();
    await delay(0);
    assert.equal(server.connections.length, 2);
    assert.equal(session.timer, null);
    session.start();
    assert.equal(server.connections.length, 2);
  } finally {
    session.stop();
  }
});

test('a stalled handshake and a silent stream each reconnect without reloading the tab', {timeout:3000}, async () => {
  const server = streamingServer();
  let attempts = 0, done;
  const recovered = new Promise(resolve => { done = resolve; });
  const session = new BrowserSession({
    token:'local-token', connectTimeout:25, idleTimeout:40, retryDelays:[1],
    fetch:(url,options) => {
      if (++attempts === 1) return new Promise((_,reject) =>
        options.signal.addEventListener('abort',() => reject(options.signal.reason),{once:true}));
      return server.request(url,options);
    },
    onConnectionChange:connected => { if (connected && attempts >= 3) done(); },
  });
  try {
    session.start();
    await recovered;
    assert.equal(attempts,3);
    assert.equal(server.connections[0].options.signal.aborted,true);
    assert.equal(server.connections[1].options.signal.aborted,false);
  } finally { session.stop(); }
});
