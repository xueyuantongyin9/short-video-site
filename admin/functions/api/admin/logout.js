// POST /api/admin/logout
import { json, clearSessionCookie, sameOrigin } from '../../_lib.js';

export async function onRequestPost({ request }) {
  if (!sameOrigin(request)) return json({ error: '不正なリクエストです' }, 403);
  return json({ ok: true }, 200, { 'Set-Cookie': clearSessionCookie() });
}
