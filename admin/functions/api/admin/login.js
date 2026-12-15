// POST /api/admin/login — パスワード1つでログインし、署名付きセッションCookieを発行する。
import { json, configReady, checkPassword, createSessionCookie, sameOrigin } from '../../_lib.js';

export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ error: '不正なリクエストです' }, 403);
  if (!configReady(env)) return json({ error: 'サーバー設定が未完了です（環境変数とD1を確認してください）' }, 500);
  let body;
  try { body = await request.json(); } catch { return json({ error: '入力が正しくありません' }, 400); }
  const ok = await checkPassword(env, body?.password);
  if (!ok) {
    // 総当たりを少し遅らせる
    await new Promise((r) => setTimeout(r, 600));
    return json({ error: 'パスワードが違います' }, 401);
  }
  return json({ ok: true }, 200, { 'Set-Cookie': await createSessionCookie(env) });
}
