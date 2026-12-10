'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { createApp } = require('../src/app');

// A fresh random token per run: tests never need a real credential.
const TOKEN = crypto.randomUUID();
let server;
let baseUrl;

before(async () => {
  server = createApp({ adminToken: TOKEN });
  await new Promise((resolve) => server.listen(0, resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(() => {
  server.closeAllConnections();
  server.close();
});

function createPost(body, authorization) {
  const headers = { 'Content-Type': 'application/json' };
  if (authorization) headers.Authorization = authorization;
  return fetch(`${baseUrl}/posts`, { method: 'POST', headers, body: JSON.stringify(body) });
}

test('GET /health answers ok', async () => {
  const res = await fetch(`${baseUrl}/health`);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { status: 'ok' });
});

test('POST /posts without a token is rejected', async () => {
  const res = await createPost({ title: 'No token' });
  assert.equal(res.status, 401);
});

test('POST /posts with a wrong token is rejected', async () => {
  const res = await createPost({ title: 'Wrong token' }, `Bearer ${crypto.randomUUID()}`);
  assert.equal(res.status, 401);
});

test('POST /posts with the token creates a post that can be read back', async () => {
  const res = await createPost({ title: 'Hello', content: 'First post' }, `Bearer ${TOKEN}`);
  assert.equal(res.status, 201);
  const created = await res.json();
  assert.equal(created.title, 'Hello');

  const read = await fetch(`${baseUrl}/posts/${created.id}`);
  assert.equal(read.status, 200);
  assert.deepEqual(await read.json(), created);
});

test('POST /posts without a title is rejected', async () => {
  const res = await createPost({ content: 'Missing title' }, `Bearer ${TOKEN}`);
  assert.equal(res.status, 400);
});

test('the app refuses to start without a token', () => {
  assert.throws(() => createApp({ adminToken: '' }), /ADMIN_TOKEN/);
});

function rawPost(body, authorization) {
  const headers = { 'Content-Type': 'application/json' };
  if (authorization) headers.Authorization = authorization;
  return fetch(`${baseUrl}/posts`, { method: 'POST', headers, body });
}

test('POST /posts with invalid JSON is rejected', async () => {
  const res = await rawPost('{"title": "missing brace"', `Bearer ${TOKEN}`);
  assert.equal(res.status, 400);
  assert.deepEqual(await res.json(), { error: 'invalid JSON body' });
});

test('POST /posts with a very long title is rejected', async () => {
  const res = await createPost({ title: 'x'.repeat(201) }, `Bearer ${TOKEN}`);
  assert.equal(res.status, 400);
});

test('POST /posts with a title of exactly 200 characters is accepted', async () => {
  const res = await createPost({ title: 'y'.repeat(200) }, `Bearer ${TOKEN}`);
  assert.equal(res.status, 201);
});

test('POST /posts with the token but without the Bearer scheme is rejected', async () => {
  for (const authorization of [TOKEN, `Basic ${TOKEN}`, `Bearer ${TOKEN}x`, 'Bearer ']) {
    const res = await createPost({ title: 'Bad scheme' }, authorization);
    assert.equal(res.status, 401, `Authorization: ${authorization.slice(0, 6)}...`);
  }
});

test('POST /posts with an invalid body is still rejected without a token', async () => {
  const res = await rawPost('not json');
  assert.equal(res.status, 401);
});

test('no request changes data without the token', async () => {
  const before = await (await fetch(`${baseUrl}/posts`)).json();
  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
    for (const path of ['/posts', '/posts/1']) {
      const res = await fetch(`${baseUrl}${path}`, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'Should not be stored' }),
      });
      assert.ok(res.status >= 400, `${method} ${path} without a token answered ${res.status}`);
    }
  }
  const after = await (await fetch(`${baseUrl}/posts`)).json();
  assert.deepEqual(after, before);
});
