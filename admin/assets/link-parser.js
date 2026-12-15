/* リンク貼り付け自動判定（ブラウザ / Node 共用） */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.LinkParser = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function decodeEntities(s) {
    return String(s)
      .replace(/&amp;/gi, '&')
      .replace(/&quot;/gi, '"')
      .replace(/&#39;|&apos;/gi, "'")
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>');
  }

  function extractSourceId(url) {
    try {
      const u = new URL(url);
      const cid = u.searchParams.get('cid') || u.searchParams.get('content_id') || u.searchParams.get('id');
      if (cid) return cid;
      const m = u.pathname.match(/(?:cid=|\/cid\/)([A-Za-z0-9_-]+)/);
      if (m) return m[1];
      // FANZA/DMM の /detail/=/cid=xxxx/ 形式
      const m2 = decodeURIComponent(u.pathname).match(/cid=([A-Za-z0-9_-]+)/);
      if (m2) return m2[1];
    } catch (e) { /* ignore */ }
    return '';
  }

  function empty(type, label, message) {
    return { type, label, message, embedUrl: '', videoUrl: '', productUrl: '', sourceId: '' };
  }

  function parsePastedLink(input) {
    const raw = String(input || '').trim();
    if (!raw) return empty('empty', '未入力', 'リンクを貼ると自動で判定します。');

    // 1) iframe 埋め込みコード → src だけ抽出（生HTMLは使わない）
    const iframe = raw.match(/<iframe[^>]*\ssrc\s*=\s*["']([^"']+)["']/i);
    if (iframe) {
      const src = decodeEntities(iframe[1]).trim();
      if (!/^https:\/\//i.test(src)) {
        return empty('invalid', '使えない埋め込みコード', '埋め込みURLが https ではありません。公式の埋め込みコードを貼ってください。');
      }
      const r = empty('embed', '公式埋め込みコード', '埋め込みURLを取り出しました。プレビューを確認してください。');
      r.embedUrl = src;
      r.sourceId = extractSourceId(src);
      return r;
    }
    if (/<\s*(script|iframe|object|embed)/i.test(raw)) {
      return empty('invalid', '使えないコード', 'src のある公式 iframe 埋め込みコードだけ使えます。');
    }

    // 2) テキスト中の最初のURLを取り出す
    const urlMatch = raw.match(/https?:\/\/[^\s"'<>]+/i);
    if (!urlMatch) {
      return empty('invalid', 'リンクとして読めません', '商品URL、アフィリエイトリンク、埋め込みコード、mp4直リンクのどれかを貼ってください。');
    }
    const urlText = decodeEntities(urlMatch[0]).replace(/[)\]、。]+$/, '');
    let u;
    try { u = new URL(urlText); } catch (e) {
      return empty('invalid', 'リンクとして読めません', 'URLの形が正しくありません。');
    }
    if (u.protocol !== 'https:') {
      return empty('invalid', 'https のリンクだけ使えます', 'http のリンクは保存できません。https の公式リンクを貼ってください。');
    }

    const host = u.hostname.toLowerCase();
    const path = u.pathname.toLowerCase();

    // 3) 動画直リンク
    if (/\.(mp4|webm|m3u8)$/.test(path)) {
      const r = empty('video', '動画直リンク', '動画URLとして入力しました。プレビューで切り抜き位置を調整できます。');
      r.videoUrl = urlText;
      r.sourceId = extractSourceId(urlText);
      return r;
    }

    // 4) 埋め込みプレイヤーURL
    if (/(^|\/)(embed|player|watch\/embed)(\/|$)/.test(path) || host.startsWith('embed.')) {
      const r = empty('embed', '埋め込みURL', '埋め込みURLとして入力しました。プレビューを確認してください。');
      r.embedUrl = urlText;
      r.sourceId = extractSourceId(urlText);
      return r;
    }

    // 5) アフィリエイトリンク（DMM/FANZA の al. ドメイン、af_id 等）
    const isAffiliate =
      host === 'al.dmm.co.jp' || host === 'al.fanza.co.jp' || host.startsWith('al.') ||
      u.searchParams.has('af_id') || u.searchParams.has('affiliate_id') ||
      u.searchParams.has('aff') || u.searchParams.has('tag');
    if (isAffiliate) {
      const r = empty('affiliate', 'アフィリエイトリンク', '商品リンク欄に入力しました。動画は別途、公式埋め込みコードか動画URLを貼ってください。');
      r.productUrl = urlText;
      const inner = u.searchParams.get('lurl') || u.searchParams.get('url') || '';
      r.sourceId = extractSourceId(inner) || extractSourceId(urlText);
      return r;
    }

    // 6) FANZA/DMM 商品URL
    if (/(^|\.)(dmm\.co\.jp|fanza\.co\.jp|dmm\.com)$/.test(host)) {
      const r = empty('product', '商品URL', '商品リンク欄に入力しました。動画は別途、公式埋め込みコードか動画URLを貼ってください。');
      r.productUrl = urlText;
      r.sourceId = extractSourceId(urlText);
      return r;
    }

    // 7) その他の https URL は商品リンクとして扱う
    const r = empty('product', '商品リンク', '商品リンク欄に入力しました。動画は別途、公式埋め込みコードか動画URLを貼ってください。');
    r.productUrl = urlText;
    r.sourceId = extractSourceId(urlText);
    return r;
  }

  return { parsePastedLink, extractSourceId };
});
