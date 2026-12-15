// GET /api/works — 視聴者用。公開中作品のみ返す読み取り専用API。
// 管理画面・管理API・認証・シークレットはこの公開プロジェクトに一切含めない。
// 管理は別プロジェクト（admin/）が同じD1を読み書きする。

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

export async function onRequestGet({ env }) {
  if (!env.DB) return json({ error: 'データベース未設定' }, 500);
  // 視聴者に必要な項目だけSELECTする（作品ID・並び順・公開状態などの管理用項目は返さない）
  const { results } = await env.DB.prepare(
    `SELECT title, category, maker, embed_url, video_url, product_url, thumbnail_url, crop_x, crop_y, start_sec, end_sec
     FROM works WHERE is_published = 1 ORDER BY sort_order ASC, id DESC`,
  ).all();
  return json({ works: results || [] });
}
