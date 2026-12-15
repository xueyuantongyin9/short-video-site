// GET  /api/admin/works — 全作品（管理者のみ）
// POST /api/admin/works — 作品追加（管理者のみ）
import { json, isAdmin, sameOrigin, validateWork, WORK_COLUMNS } from '../../_lib.js';

export async function onRequestGet({ request, env }) {
  if (!(await isAdmin(request, env))) return json({ error: 'ログインが必要です' }, 401);
  if (!env.DB) return json({ error: 'データベース未設定' }, 500);
  const { results } = await env.DB.prepare(
    `SELECT ${WORK_COLUMNS} FROM works ORDER BY sort_order ASC, id DESC`,
  ).all();
  return json({ works: results || [] });
}

export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ error: '不正なリクエストです' }, 403);
  if (!(await isAdmin(request, env))) return json({ error: 'ログインが必要です' }, 401);
  if (!env.DB) return json({ error: 'データベース未設定' }, 500);
  let work;
  try {
    work = validateWork(await request.json());
  } catch (e) {
    return json({ error: e.message }, 400);
  }
  const result = await env.DB.prepare(
    `INSERT INTO works (title, category, maker, source_id, embed_url, video_url, product_url, thumbnail_url, crop_x, crop_y, start_sec, end_sec, sort_order, is_published)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).bind(
    work.title, work.category, work.maker, work.source_id, work.embed_url, work.video_url,
    work.product_url, work.thumbnail_url, work.crop_x, work.crop_y, work.start_sec, work.end_sec, work.sort_order, work.is_published,
  ).run();
  const row = await env.DB.prepare(`SELECT ${WORK_COLUMNS} FROM works WHERE id = ?`)
    .bind(result.meta.last_row_id).first();
  return json({ work: row }, 201);
}
