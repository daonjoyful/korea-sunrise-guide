import {
  json,
  getAdminSession,
  verifyPassword,
  hashPassword,
  randomHex,
  createSession,
  makeSessionCookie,
  parseCookie,
  SESSION_COOKIE
} from '../../_shared/auth.js';

export async function onRequestGet({ request, env }) {
  const session = await getAdminSession(request, env.DB);
  if (!session) {
    return json({ authenticated: false }, 401);
  }
  return json({ authenticated: true, username: session.username });
}

export async function onRequestPost({ request, env }) {
  if (!env.DB) return json({ ok: false, error: 'DB 바인딩이 설정되지 않았습니다.' }, 500);
  let body = {};
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: '잘못된 요청 형식입니다.' }, 400);
  }

  const username = String(body.username || '').trim();
  const password = String(body.password || '');
  if (!username || !password) {
    return json({ ok: false, error: '아이디와 비밀번호를 입력해 주세요.' }, 400);
  }

  const user = await env.DB.prepare(
    'SELECT username, password_hash, password_salt FROM sunrise_admin_users WHERE username = ?'
  )
    .bind(username)
    .first();

  if (!user || !(await verifyPassword(password, user.password_hash, user.password_salt))) {
    return json({ ok: false, error: '아이디 또는 비밀번호가 일치하지 않습니다.' }, 401);
  }

  const token = await createSession(env.DB, user.username);
  return json(
    { ok: true, username: user.username },
    200,
    { 'Set-Cookie': makeSessionCookie(token) }
  );
}

export async function onRequestPut({ request, env }) {
  const session = await getAdminSession(request, env.DB);
  if (!session) return json({ ok: false, error: '로그인이 필요합니다.' }, 401);

  let body = {};
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: '잘못된 요청입니다.' }, 400);
  }

  const currentPassword = String(body.currentPassword || '');
  const newPassword = String(body.newPassword || '');
  if (newPassword.length < 8) {
    return json({ ok: false, error: '새 비밀번호는 8자 이상으로 설정해 주세요.' }, 400);
  }

  const user = await env.DB.prepare(
    'SELECT username, password_hash, password_salt FROM sunrise_admin_users WHERE username = ?'
  )
    .bind(session.username)
    .first();

  if (!user || !(await verifyPassword(currentPassword, user.password_hash, user.password_salt))) {
    return json({ ok: false, error: '현재 비밀번호가 일치하지 않습니다.' }, 400);
  }

  const newSalt = randomHex(16);
  const newHash = await hashPassword(newPassword, newSalt);
  const now = new Date().toISOString();

  await env.DB.prepare(
    'UPDATE sunrise_admin_users SET password_hash = ?, password_salt = ?, updated_at = ? WHERE username = ?'
  )
    .bind(newHash, newSalt, now, session.username)
    .run();

  // Revoke other sessions and rotate current cookie
  await env.DB.prepare('DELETE FROM sunrise_admin_sessions WHERE username = ?').bind(session.username).run();
  const newToken = await createSession(env.DB, session.username);

  return json(
    { ok: true, message: '비밀번호가 안전하게 변경되었습니다.' },
    200,
    { 'Set-Cookie': makeSessionCookie(newToken) }
  );
}

export async function onRequestDelete({ request, env }) {
  const token = parseCookie(request, SESSION_COOKIE);
  if (token && env.DB) {
    await env.DB.prepare('DELETE FROM sunrise_admin_sessions WHERE token = ?').bind(token).run();
  }
  return json({ ok: true }, 200, { 'Set-Cookie': makeSessionCookie('', 0) });
}
