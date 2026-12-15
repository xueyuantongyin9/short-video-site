// Pages Functions 共通処理（認証・検証・レスポンス）
// パスワードとシークレットは環境変数 ADMIN_PASSWORD / SESSION_SECRET から読む。コードに書かない。

export const COOKIE_NAME = 'tatenuki_session';
const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60; // 7日

export function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extraHeaders },
  });
}

function base64url(bytes) {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function hmac(secret, message) {
  const key = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message));
  return base64url(new Uint8Array(sig));
}

async function sha256(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return base64url(new Uint8Array(buf));
}

function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export function configReady(env) {
  return Boolean(env && env.ADMIN_PASSWORD && env.SESSION_SECRET && env.DB);
}

export async function checkPassword(env, password) {
  if (!env.ADMIN_PASSWORD || typeof password !== 'string' || !password) return false;
  const [a, b] = await Promise.all([sha256(password), sha256(env.ADMIN_PASSWORD)]);
  return safeEqual(a, b);
}

export async function createSessionCookie(env) {
  const exp = Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS;
  const payload = `v1.${exp}`;
  const token = `${payload}.${await hmac(env.SESSION_SECRET, payload)}`;
  return `${COOKIE_NAME}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${SESSION_TTL_SECONDS}`;
}

export function clearSessionCookie() {
  return `${COOKIE_NAME}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
}

export async function isAdmin(request, env) {
  if (!env.SESSION_SECRET) return false;
  const cookie = request.headers.get('Cookie') || '';
  const match = cookie.match(new RegExp(`(?:^|;\\s*)${COOKIE_NAME}=([^;]+)`));
  if (!match) return false;
  const parts = match[1].split('.');
  if (parts.length !== 3 || parts[0] !== 'v1') return false;
  const exp = Number(parts[1]);
  if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) return false;
  const expected = await hmac(env.SESSION_SECRET, `v1.${parts[1]}`);
  return safeEqual(expected, parts[2]);
}

// 状態変更APIのCSRF対策（SameSite=Lax に加えた二重防御）
export function sameOrigin(request) {
  const origin = request.headers.get('Origin');
  if (!origin) return true;
  try {
    return new URL(origin).host === new URL(request.url).host;
  } catch {
    return false;
  }
}

function cleanUrl(value, fieldLabel) {
  const v = String(value ?? '').trim();
  if (!v) return '';
  if (v.length > 2048) throw new Error(`${fieldLabel}が長すぎます`);
  if (/[<>\s]/.test(v)) throw new Error(`${fieldLabel}に使えない文字が含まれています`);
  let u;
  try { u = new URL(v); } catch { throw new Error(`${fieldLabel}のURLが正しくありません`); }
  if (u.protocol !== 'https:') throw new Error(`${fieldLabel}は https のURLだけ保存できます`);
  return v;
}

// iframe貼り付けからは src だけ抽出する。生HTMLは保存しない。
function cleanEmbedUrl(value) {
  let v = String(value ?? '').trim();
  if (!v) return '';
  const iframe = v.match(/<iframe[^>]*\ssrc\s*=\s*["']([^"']+)["']/i);
  if (iframe) v = iframe[1].replace(/&amp;/gi, '&').trim();
  return cleanUrl(v, '埋め込みURL');
}

function cleanInt(value, min, max, fallback) {
  const n = Number.parseInt(value, 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function cleanSec(value) {
  const n = Number.parseFloat(value);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(86400, Math.round(n * 10) / 10);
}

// 作品入力の検証。問題があれば Error を投げる（メッセージはそのまま管理画面に出せる日本語）。
export function validateWork(body) {
  if (!body || typeof body !== 'object') throw new Error('入力が正しくありません');
  const title = String(body.title ?? '').trim();
  if (!title) throw new Error('タイトルを入力してください');
  if (title.length > 200) throw new Error('タイトルが長すぎます（200文字まで）');
  const category = String(body.category ?? '').trim().slice(0, 50);
  const maker = String(body.maker ?? '').trim().slice(0, 50);
  const sourceId = String(body.source_id ?? '').trim().slice(0, 100);
  if (/[<>\s]/.test(sourceId)) throw new Error('作品IDに使えない文字が含まれています');

  const work = {
    title,
    category,
    maker,
    source_id: sourceId,
    embed_url: cleanEmbedUrl(body.embed_url),
    video_url: cleanUrl(body.video_url, '動画URL'),
    product_url: cleanUrl(body.product_url, '商品リンク'),
    thumbnail_url: cleanUrl(body.thumbnail_url, 'サムネイルURL'),
    crop_x: cleanInt(body.crop_x, 0, 100, 50),
    crop_y: cleanInt(body.crop_y, 0, 100, 50),
    start_sec: cleanSec(body.start_sec),
    end_sec: cleanSec(body.end_sec),
    sort_order: cleanInt(body.sort_order, -100000, 100000, 0),
    is_published: body.is_published === true || body.is_published === 1 || body.is_published === '1' ? 1 : 0,
  };
  if (work.end_sec > 0 && work.end_sec <= work.start_sec) {
    throw new Error('終了秒は開始秒より大きくしてください（0で最後まで）');
  }
  if (!work.embed_url && !work.video_url) {
    throw new Error('公式埋め込みURLか動画URLのどちらかが必要です');
  }
  return work;
}

export const WORK_COLUMNS =
  'id, title, category, maker, source_id, embed_url, video_url, product_url, thumbnail_url, crop_x, crop_y, start_sec, end_sec, sort_order, is_published, created_at, updated_at';

// 視聴者へ返す項目だけに絞る（管理用項目は返さない）
export function publicWork(row) {
  return {
    id: row.id,
    title: row.title,
    category: row.category,
    maker: row.maker || '',
    embed_url: row.embed_url,
    video_url: row.video_url,
    product_url: row.product_url,
    thumbnail_url: row.thumbnail_url,
    crop_x: row.crop_x,
    crop_y: row.crop_y,
    start_sec: row.start_sec ?? 0,
    end_sec: row.end_sec ?? 0,
  };
}
