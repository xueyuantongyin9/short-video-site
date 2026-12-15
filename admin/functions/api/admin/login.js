// POST /api/admin/login — パスワード1つでログインし、署名付きセッションCookieを発行する。
// 総当たり対策：IPごとに失敗回数をD1に記録し、5回失敗で15分ロックする。
import { json, configReady, checkPassword, createSessionCookie, sameOrigin } from '../../_lib.js';

const MAX_FAILS = 5;
const LOCK_MINUTES = 15;

async function ipHash(request) {
  const ip = request.headers.get('cf-connecting-ip') || 'unknown';
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(ip));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ error: '不正なリクエストです' }, 403);
  if (!configReady(env)) return json({ error: 'サーバー設定が未完了です（環境変数とD1を確認してください）' }, 500);
  let body;
  try { body = await request.json(); } catch { return json({ error: '入力が正しくありません' }, 400); }

  // Turnstile（bot判定）：シークレット設定時のみ検証する
  if (env.TURNSTILE_SECRET) {
    const token = body?.turnstileToken;
    if (!token) return json({ error: 'bot判定が完了していません。少し待ってから再度お試しください' }, 400);
    const verify = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ secret: env.TURNSTILE_SECRET, response: token, remoteip: request.headers.get('cf-connecting-ip') || undefined }),
    }).then((r) => r.json()).catch(() => null);
    if (!verify?.success) return json({ error: 'bot判定に失敗しました。再度お試しください' }, 403);
  }

  const key = await ipHash(request);
  let row = null;
  try {
    row = await env.DB.prepare('SELECT fails, locked_until FROM login_attempts WHERE ip_hash = ?').bind(key).first();
  } catch { row = null; }
  if (row?.locked_until && new Date(row.locked_until).getTime() > Date.now()) {
    return json({ error: '試行回数が多すぎます。15分ほど待ってから再度お試しください' }, 429);
  }

  const ok = await checkPassword(env, body?.password);
  if (!ok) {
    await new Promise((r) => setTimeout(r, 600));
    try {
      const fails = (row?.fails || 0) + 1;
      const lockedUntil = fails >= MAX_FAILS
        ? new Date(Date.now() + LOCK_MINUTES * 60 * 1000).toISOString()
        : null;
      await env.DB.prepare(
        `INSERT INTO login_attempts (ip_hash, fails, locked_until, updated_at) VALUES (?, ?, ?, datetime('now'))
         ON CONFLICT(ip_hash) DO UPDATE SET fails = excluded.fails, locked_until = excluded.locked_until, updated_at = datetime('now')`,
      ).bind(key, fails >= MAX_FAILS ? 0 : fails, lockedUntil).run();
    } catch { /* テーブル未作成でもログイン自体は止めない */ }
    return json({ error: 'パスワードが違います' }, 401);
  }

  try {
    await env.DB.prepare('DELETE FROM login_attempts WHERE ip_hash = ?').bind(key).run();
  } catch { /* ignore */ }
  return json({ ok: true }, 200, { 'Set-Cookie': await createSessionCookie(env) });
}
