// PUT    /api/admin/works/:id — 作品更新（管理者のみ）
// PATCH  /api/admin/works/:id — 公開切替・並び順だけの部分更新（管理者のみ）
// DELETE /api/admin/works/:id — 作品削除（管理者のみ）
import { json, isAdmin, sameOrigin, validateWork, WORK_COLUMNS } from '../../../_lib.js';

function parseId(params) {
  const id = Number.parseInt(params.id, 10);
  return Number.isFinite(id) && id > 0 ? id : null;
}

async function guard(request, env) {
  if (!sameOrigin(request)) return json({ error: '不正なリクエストです' }, 403);
  if (!(await isAdmin(request, env))) return json({ error: 'ログインが必要です' }, 401);
  if (!env.DB) return json({ error: 'データベース未設定' }, 500);
  return null;
}

export async function onRequestPut({ request, env, params }) {
  const blocked = await guard(request, env);
  if (blocked) return blocked;
  const id = parseId(params);
  if (!id) return json({ error: '作品が見つかりません' }, 404);
  let work;
  try {
    work = validateWork(await request.json());
  } catch (e) {
    return json({ error: e.message }, 400);
  }
  const result = await env.DB.prepare(
    `UPDATE works SET title = ?, category = ?, maker = ?, source_id = ?, embed_url = ?, video_url = ?,
       product_url = ?, thumbnail_url = ?, crop_x = ?, crop_y = ?, start_sec = ?, end_sec = ?, sort_order = ?, is_published = ?,
       updated_at = datetime('now')
     WHERE id = ?`,
  ).bind(
    work.title, work.category, work.maker, work.source_id, work.embed_url, work.video_url,
    work.product_url, work.thumbnail_url, work.crop_x, work.crop_y, work.start_sec, work.end_sec, work.sort_order, work.is_published, id,
  ).run();
  if (!result.meta.changes) return json({ error: '作品が見つかりません' }, 404);
  const row = await env.DB.prepare(`SELECT ${WORK_COLUMNS} FROM works WHERE id = ?`).bind(id).first();
  return json({ work: row });
}

export async function onRequestPatch({ request, env, params }) {
  const blocked = await guard(request, env);
  if (blocked) return blocked;
  const id = parseId(params);
  if (!id) return json({ error: '作品が見つかりません' }, 404);
  let body;
  try { body = await request.json(); } catch { return json({ error: '入力が正しくありません' }, 400); }
  const sets = [];
  const values = [];
  if ('is_published' in body) {
    sets.push('is_published = ?');
    values.push(body.is_published === true || body.is_published === 1 || body.is_published === '1' ? 1 : 0);
  }
  if ('sort_order' in body) {
    const n = Number.parseInt(body.sort_order, 10);
    if (!Number.isFinite(n)) return json({ error: '並び順が正しくありません' }, 400);
    sets.push('sort_order = ?');
    values.push(Math.min(100000, Math.max(-100000, n)));
  }
  if (!sets.length) return json({ error: '変更する項目がありません' }, 400);
  const result = await env.DB.prepare(
    `UPDATE works SET ${sets.join(', ')}, updated_at = datetime('now') WHERE id = ?`,
  ).bind(...values, id).run();
  if (!result.meta.changes) return json({ error: '作品が見つかりません' }, 404);
  const row = await env.DB.prepare(`SELECT ${WORK_COLUMNS} FROM works WHERE id = ?`).bind(id).first();
  return json({ work: row });
}

export async function onRequestDelete({ request, env, params }) {
  const blocked = await guard(request, env);
  if (blocked) return blocked;
  const id = parseId(params);
  if (!id) return json({ error: '作品が見つかりません' }, 404);
  const result = await env.DB.prepare('DELETE FROM works WHERE id = ?').bind(id).run();
  if (!result.meta.changes) return json({ error: '作品が見つかりません' }, 404);
  return json({ ok: true });
}
