import http from 'node:http';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig } from '../config.js';
import { createProviders } from '../ai/index.js';
import { createApp } from '../app.js';

const PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9ZlS8AAAAASUVORK5CYII=';

const state = { chatCalls: 0 };

const mockServer = http.createServer(async (req, res) => {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const send = (status, body) => {
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(JSON.stringify(body));
  };
  if (req.url.endsWith('/chat/completions')) {
    state.chatCalls += 1;
    send(200, {
      choices: [
        {
          message: {
            content: JSON.stringify({
              ideas: [
                { title: 'Idea one', hook: 'Hook one', format: 'Short', why: 'Why one', keywords: ['a'] },
                { title: 'Idea two', hook: 'Hook two', format: 'Reel', why: 'Why two', keywords: ['b'] },
                { title: 'Idea three', hook: 'Hook three', format: 'Short', why: 'Why three', keywords: ['c'] },
              ],
            }),
          },
          finish_reason: 'stop',
        },
      ],
    });
    return;
  }
  if (req.url.endsWith('/images/generations')) {
    send(200, { data: [{ b64_json: PNG_BASE64 }] });
    return;
  }
  send(404, { error: { message: 'Not found' } });
});

let base;
let server;
let app;
let adminCookie;
let adminUser;
let memberCookie;
let memberUser;
let inviteCode;

function cookieFrom(response) {
  const all = typeof response.headers.getSetCookie === 'function' ? response.headers.getSetCookie() : [];
  const raw = all.length ? all.join('; ') : response.headers.get('set-cookie') || '';
  const match = /vc_session=[^;]+/.exec(raw);
  return match ? match[0] : '';
}

async function request(path, { method = 'GET', body, cookie } = {}) {
  const response = await fetch(`${base}${path}`, {
    method,
    headers: {
      ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      ...(cookie ? { cookie } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  return { response, data };
}

before(async () => {
  await new Promise((resolve) => mockServer.listen(0, '127.0.0.1', resolve));
  const mockBase = `http://127.0.0.1:${mockServer.address().port}`;
  const config = loadConfig({
    NODE_ENV: 'test',
    PORT: '0',
    DATABASE_FILE: ':memory:',
    ADMIN_EMAIL: 'admin@example.com',
    ADMIN_PASSWORD: 'admin-password-123',
    ADMIN_NAME: 'Studio Admin',
    OPENAI_API_KEY: 'test-key',
    OPENAI_BASE_URL: `${mockBase}/v1`,
    TEXT_PROVIDER: 'openai',
    IMAGE_PROVIDER: 'openai',
    AI_MAX_RETRIES: '0',
    GENERAL_RATE_MAX: '10000',
    AI_RATE_MAX: '10000',
    IMAGE_RATE_MAX: '10000',
    AUTH_RATE_MAX: '1000',
    USER_TEXT_DAILY_LIMIT: '2',
    USER_IMAGE_DAILY_LIMIT: '2',
    REDDIT_PUBLIC_FALLBACK: '0',
  });
  app = createApp({ config, providers: createProviders(config) });
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  try {
    app.locals.db?.close();
  } catch {
    // Already closed.
  }
  await new Promise((resolve) => mockServer.close(resolve));
});

test('auth config and status are public, studio endpoints require sign-in', async () => {
  const config = await request('/api/auth/config');
  assert.equal(config.response.status, 200);
  assert.equal(config.data.required, true);

  const status = await request('/api/status');
  assert.equal(status.response.status, 200);
  assert.equal(status.data.auth.required, true);
  assert.equal(JSON.stringify(status.data).includes('test-key'), false);

  const beforeCalls = state.chatCalls;
  const ai = await request('/api/creator-ideas', {
    method: 'POST',
    body: { niche: 'mythology', language: 'English', count: 3 },
  });
  assert.equal(ai.response.status, 401);
  assert.equal(ai.data.code, 'auth_required');
  assert.equal(state.chatCalls, beforeCalls);

  const vault = await request('/api/vault');
  assert.equal(vault.response.status, 401);

  const me = await request('/api/auth/me');
  assert.equal(me.response.status, 401);
});

test('bootstrap admin can sign in; wrong password cannot', async () => {
  const wrong = await request('/api/auth/login', {
    method: 'POST',
    body: { email: 'admin@example.com', password: 'not-the-password' },
  });
  assert.equal(wrong.response.status, 401);
  assert.equal(wrong.data.code, 'invalid_credentials');

  const ok = await request('/api/auth/login', {
    method: 'POST',
    body: { email: 'admin@example.com', password: 'admin-password-123' },
  });
  assert.equal(ok.response.status, 200);
  assert.equal(ok.data.user.role, 'admin');
  assert.equal(ok.data.user.email, 'admin@example.com');
  adminUser = ok.data.user;
  adminCookie = cookieFrom(ok.response);
  assert.ok(adminCookie.startsWith('vc_session='));
  assert.match(ok.response.headers.get('set-cookie') || '', /HttpOnly/i);

  const me = await request('/api/auth/me', { cookie: adminCookie });
  assert.equal(me.response.status, 200);
  assert.equal(me.data.user.id, adminUser.id);
  assert.equal(me.data.usage.limits.text, 2);
});

test('admin invite registers a member; bad invite and duplicate email fail', async () => {
  const forbidden = await request('/api/admin/invites', { method: 'POST', body: {} });
  assert.equal(forbidden.response.status, 401);

  const created = await request('/api/admin/invites', {
    method: 'POST',
    cookie: adminCookie,
    body: { role: 'member', maxUses: 1, expiresDays: 7 },
  });
  assert.equal(created.response.status, 201);
  inviteCode = created.data.invite.code;
  assert.ok(inviteCode.length >= 8);

  const bad = await request('/api/auth/register', {
    method: 'POST',
    body: {
      name: 'Copy Cat',
      email: 'copy@example.com',
      password: 'member-password-1',
      inviteCode: 'NOPE00000000',
    },
  });
  assert.equal(bad.response.status, 400);
  assert.equal(bad.data.code, 'invalid_invite');

  const registered = await request('/api/auth/register', {
    method: 'POST',
    body: {
      name: 'Meena Rao',
      email: 'meena@example.com',
      password: 'member-password-1',
      inviteCode,
    },
  });
  assert.equal(registered.response.status, 201);
  assert.equal(registered.data.user.role, 'member');
  memberUser = registered.data.user;
  memberCookie = cookieFrom(registered.response);
  assert.ok(memberCookie.startsWith('vc_session='));

  // Invite is now used up, and the email is taken: both must fail on a fresh code check.
  const reused = await request('/api/auth/register', {
    method: 'POST',
    body: {
      name: 'Second Meena',
      email: 'second@example.com',
      password: 'member-password-1',
      inviteCode,
    },
  });
  assert.equal(reused.response.status, 400);
  assert.equal(reused.data.code, 'invalid_invite');

  const fresh = await request('/api/admin/invites', {
    method: 'POST',
    cookie: adminCookie,
    body: { role: 'member', maxUses: 1, expiresDays: 7 },
  });
  const duplicate = await request('/api/auth/register', {
    method: 'POST',
    body: {
      name: 'Meena Again',
      email: 'MEENA@example.com',
      password: 'member-password-1',
      inviteCode: fresh.data.invite.code,
    },
  });
  assert.equal(duplicate.response.status, 409);
  assert.equal(duplicate.data.code, 'email_exists');
});

test('vaults are isolated per account', async () => {
  const adminAdd = await request('/api/vault', {
    method: 'POST',
    cookie: adminCookie,
    body: { item: { id: 'admin-item-1', type: 'idea', title: 'Admin only idea', summary: 's', body: 'b' } },
  });
  assert.equal(adminAdd.response.status, 201);

  const memberList = await request('/api/vault', { cookie: memberCookie });
  assert.equal(memberList.response.status, 200);
  assert.equal(memberList.data.items.length, 0);

  const stolen = await request('/api/vault/admin-item-1', { method: 'DELETE', cookie: memberCookie });
  assert.equal(stolen.response.status, 404);

  const memberAdd = await request('/api/vault', {
    method: 'POST',
    cookie: memberCookie,
    body: { item: { id: 'member-item-1', type: 'script', title: 'Member script', body: 'lines' } },
  });
  assert.equal(memberAdd.response.status, 201);

  const adminList = await request('/api/vault', { cookie: adminCookie });
  assert.deepEqual(
    adminList.data.items.map((item) => item.id),
    ['admin-item-1'],
  );

  const imported = await request('/api/vault/import', {
    method: 'POST',
    cookie: memberCookie,
    body: {
      items: [
        { id: 'member-item-1', type: 'script', title: 'Member script', body: 'lines' },
        { id: 'member-item-2', type: 'idea', title: 'Imported idea', body: '' },
      ],
    },
  });
  assert.equal(imported.response.status, 200);
  assert.equal(imported.data.added, 1);
  assert.equal(imported.data.items.length, 2);
});

test('only admins can list or patch accounts', async () => {
  const memberList = await request('/api/admin/users', { cookie: memberCookie });
  assert.equal(memberList.response.status, 403);
  assert.equal(memberList.data.code, 'admin_required');

  const adminList = await request('/api/admin/users', { cookie: adminCookie });
  assert.equal(adminList.response.status, 200);
  const emails = adminList.data.users.map((user) => user.email);
  assert.ok(emails.includes('admin@example.com'));
  assert.ok(emails.includes('meena@example.com'));
  const serialized = JSON.stringify(adminList.data);
  assert.equal(serialized.includes('passwordHash'), false);
  assert.equal(serialized.includes('scrypt$'), false);
});

test('per-user daily text quota blocks the studio key from being drained by one member', async () => {
  const payload = { niche: 'mythology', language: 'English', count: 3 };
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const ok = await request('/api/creator-ideas', { method: 'POST', cookie: memberCookie, body: payload });
    assert.equal(ok.response.status, 200);
  }
  const blocked = await request('/api/creator-ideas', { method: 'POST', cookie: memberCookie, body: payload });
  assert.equal(blocked.response.status, 429);
  assert.equal(blocked.data.code, 'user_quota_exceeded');

  // The admin has a separate allowance.
  const adminOk = await request('/api/creator-ideas', { method: 'POST', cookie: adminCookie, body: payload });
  assert.equal(adminOk.response.status, 200);

  const me = await request('/api/auth/me', { cookie: memberCookie });
  assert.equal(me.data.usage.text, 2);
});

test('disabling a member revokes the session and blocks future sign-in', async () => {
  const patched = await request(`/api/admin/users/${memberUser.id}`, {
    method: 'PATCH',
    cookie: adminCookie,
    body: { disabled: true },
  });
  assert.equal(patched.response.status, 200);
  assert.equal(patched.data.user.disabled, true);

  const me = await request('/api/auth/me', { cookie: memberCookie });
  assert.equal(me.response.status, 401);

  const login = await request('/api/auth/login', {
    method: 'POST',
    body: { email: 'meena@example.com', password: 'member-password-1' },
  });
  assert.equal(login.response.status, 403);
  assert.equal(login.data.code, 'account_disabled');

  const reEnabled = await request(`/api/admin/users/${memberUser.id}`, {
    method: 'PATCH',
    cookie: adminCookie,
    body: { disabled: false },
  });
  assert.equal(reEnabled.response.status, 200);

  const relogin = await request('/api/auth/login', {
    method: 'POST',
    body: { email: 'meena@example.com', password: 'member-password-1' },
  });
  assert.equal(relogin.response.status, 200);
  memberCookie = cookieFrom(relogin.response);
});

test('password change re-authenticates the current session only', async () => {
  const otherSession = await request('/api/auth/login', {
    method: 'POST',
    body: { email: 'meena@example.com', password: 'member-password-1' },
  });
  assert.equal(otherSession.response.status, 200);
  const otherCookie = cookieFrom(otherSession.response);

  const changed = await request('/api/auth/password', {
    method: 'POST',
    cookie: memberCookie,
    body: { currentPassword: 'member-password-1', newPassword: 'member-password-2' },
  });
  assert.equal(changed.response.status, 200);
  memberCookie = cookieFrom(changed.response);

  const otherMe = await request('/api/auth/me', { cookie: otherCookie });
  assert.equal(otherMe.response.status, 401);

  const me = await request('/api/auth/me', { cookie: memberCookie });
  assert.equal(me.response.status, 200);

  const oldLogin = await request('/api/auth/login', {
    method: 'POST',
    body: { email: 'meena@example.com', password: 'member-password-1' },
  });
  assert.equal(oldLogin.response.status, 401);
});

test('logout ends the session', async () => {
  const out = await request('/api/auth/logout', { method: 'POST', cookie: memberCookie });
  assert.equal(out.response.status, 200);

  const me = await request('/api/auth/me', { cookie: memberCookie });
  assert.equal(me.response.status, 401);
});

test('self-lockout protections keep at least one active admin', async () => {
  const demoteSelf = await request(`/api/admin/users/${adminUser.id}`, {
    method: 'PATCH',
    cookie: adminCookie,
    body: { role: 'member' },
  });
  assert.equal(demoteSelf.response.status, 400);
  assert.equal(demoteSelf.data.code, 'self_lockout');
});
