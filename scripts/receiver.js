/**
 * receiver.js — Nhận data từ Chrome Extension → lưu PostgreSQL
 * Port 3014
 */

const http = require('http');
const { Pool } = require('pg');

const pool = new Pool({ connectionString: 'postgres://postgres:123456@127.0.0.1:5432/in3d' });
const PORT = 3014;

let totalSaved = 0;
let totalCalls = 0;
// Dùng DB ON CONFLICT để deduplicate — không cần in-memory Set

const toNum = v => {
  if (!v) return 0;
  if (typeof v === 'number') return Math.round(v);
  const s = String(v).replace(/,/g, '').trim();
  if (/k$/i.test(s)) return Math.round(parseFloat(s) * 1000);
  if (/m$/i.test(s)) return Math.round(parseFloat(s) * 1e6);
  return parseInt(s) || 0;
};

// ── Smart extractor: thử mọi cách tìm models array ────────────────────────────
function extractModels(data) {
  if (!data || typeof data !== 'object') return [];

  // Đệ quy tìm array đầu tiên trông như model list
  function findModelArray(obj, depth = 0) {
    if (depth > 4) return null;
    if (Array.isArray(obj)) {
      if (obj.length === 0) return null;
      const first = obj[0];
      if (first && typeof first === 'object') {
        // Kiểm tra xem có phải model không
        const keys = Object.keys(first).join(',').toLowerCase();
        if (
          keys.includes('designid') || keys.includes('design_id') ||
          keys.includes('likecount') || keys.includes('like_count') ||
          keys.includes('downloadcount') || keys.includes('download_count') ||
          keys.includes('thumbnailurl') || keys.includes('thumbnail_url') ||
          keys.includes('coverurl') || keys.includes('cover_url') ||
          (keys.includes('title') && keys.includes('id') && obj.length >= 2)
        ) {
          return obj;
        }
      }
      return null;
    }
    if (typeof obj === 'object') {
      // Ưu tiên check các keys phổ biến trước
      const priority = ['hits','list','data','results','items','designs','models','records','pageData'];
      for (const k of priority) {
        if (obj[k]) {
          const found = findModelArray(obj[k], depth + 1);
          if (found) return found;
        }
      }
      // Sau đó check tất cả keys
      for (const k of Object.keys(obj)) {
        if (priority.includes(k)) continue;
        const found = findModelArray(obj[k], depth + 1);
        if (found) return found;
      }
    }
    return null;
  }

  return findModelArray(data) || [];
}

// ── Normalize một model item (hỗ trợ nhiều naming convention) ────────────────
function normalize(item) {
  // ID
  const id = String(
    item.id || item.designId || item.design_id || item.modelId || item.model_id || ''
  ).trim();

  // Title
  const title = item.title || item.name || item.designName || item.design_name || '';

  // Thumbnail - thử nhiều field
  const thumb =
    item.cover?.url || item.cover?.mediaUrl ||
    item.cover ||
    item.coverUrl || item.cover_url ||
    item.thumbnail || item.thumbnailUrl || item.thumbnail_url ||
    item.previewUrl || item.preview_url ||
    item.imageUrl || item.image_url ||
    (Array.isArray(item.images) ? (item.images[0]?.url || item.images[0] || '') : '') ||
    (Array.isArray(item.medias) ? (item.medias[0]?.url || item.medias[0] || '') : '') ||
    '';

  // Designer
  const d = item.designer || item.user || item.author || item.creatorInfo ||
            item.creator || item.designerInfo || {};

  const designerName = d.name || d.username || d.nickName || d.nickname ||
                       d.handle || d.displayName || '';
  const designerId   = String(d.uid || d.id || d.userId || d.handle || designerName || '').trim();
  const designerAvatar = d.avatar || d.avatarUrl || d.avatar_url || d.headUrl ||
                         d.profileImageUrl || d.coverUrl || null;

  // Source URL (from DOM scrape)
  const sourceUrlVal = item.sourceUrl || item.source_url || (item.id ? `/en/models/${item.id}` : null);

  // Stats
  const likes     = toNum(item.likeCount     || item.like_count     || item.likes     || 0);
  const downloads = toNum(item.downloadCount  || item.download_count || item.downloads  || 0);
  const makes     = toNum(item.makeCount      || item.make_count     || item.makes      || 0);
  const comments  = toNum(item.commentCount   || item.comment_count  || item.comments   || 0);
  const boosts    = toNum(item.boostCount     || item.boost_count    || item.boosts     || 0);
  const prints    = toNum(item.printCount     || item.print_count    || item.prints     ||
                          item.makeCount      || 0);

  // Print profiles
  const profiles  = item.printProfiles || item.slicedInfos || item.profiles || item.sliceInfos || [];
  const profileCount = toNum(item.printProfileCount || item.print_profile_count || profiles.length || 0);

  // Category
  const catPath   = item.categoryPath || item.category_path || item.categoryName ||
                    item.category?.name || '';

  // Date
  const released  = item.publishAt || item.publish_at || item.releaseAt ||
                    item.release_at || item.createdAt || item.created_at || null;

  // MakerWorld badge
  const hasBadge  = !!(item.hasMWBadge || item.has_mw_badge || item.mwBadge);

  return {
    id, title, thumb, catPath, hasBadge, released,
    likes, downloads, makes, comments, boosts, prints, profileCount,
    designer: { id: designerId, name: designerName, avatar: designerAvatar,
                verified: !!(d.isVerified || d.isCertified || d.isFollowing) },
    images: item.images || item.mediaList || item.pictures || item.medias || [],
    profiles,
    description: item.description || item.summary || item.intro || '',
  };
}

// ── DB ─────────────────────────────────────────────────────────────────────────
async function saveDesigner(d) {
  if (!d.id) return null;
  const r = await pool.query(
    `INSERT INTO designers(makerworld_id, username, avatar_url, is_verified)
     VALUES($1,$2,$3,$4)
     ON CONFLICT(makerworld_id) DO UPDATE SET
       username   = COALESCE(NULLIF(EXCLUDED.username,''),   designers.username),
       avatar_url = COALESCE(NULLIF(EXCLUDED.avatar_url,''), designers.avatar_url),
       updated_at = NOW()
     RETURNING id`,
    [d.id, d.name || d.id, d.avatar, d.verified]
  ).catch(() => null);
  return r?.rows[0]?.id || null;
}

async function saveOneModel(raw, catId) {
  const m = normalize(raw);
  if (!m.id) return false;

  const isDetail = !!(raw._isDetailPage); // data từ trang detail thì ưu tiên hơn

  const did = await saveDesigner(m.designer);

  // Kiểm tra model đã tồn tại chưa
  const existing = await pool.query(
    `SELECT id, title, like_count, download_count, description, thumbnail_url
     FROM models WHERE makerworld_id = $1`, [m.id]
  ).catch(() => null);

  const exists = existing?.rows[0];

  // Title: cập nhật nếu title cũ là placeholder "Model #xxx" hoặc rỗng
  const titleIsPlaceholder = !exists?.title || /^Model #\d+$/.test(exists.title) || exists.title.trim() === '';
  const newTitle = (m.title && m.title !== `Model #${m.id}` && m.title.trim())
    ? m.title
    : (exists?.title || m.title);

  // Stats: luôn lấy giá trị lớn hơn (GREATEST)
  // Nếu là detail page → luôn dùng giá trị mới (chính xác hơn)
  const r = await pool.query(
    `INSERT INTO models(
       makerworld_id, title, description, category_path, designer_id,
       thumbnail_url, has_mw_badge, like_count, make_count, comment_count,
       boost_count, download_count, print_count, print_profile_count,
       released_at, source_url, updated_at)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,NOW())
     ON CONFLICT(makerworld_id) DO UPDATE SET
       -- Title: cập nhật nếu mới tốt hơn (không phải placeholder)
       title         = CASE
         WHEN EXCLUDED.title IS NOT NULL
          AND EXCLUDED.title != ''
          AND EXCLUDED.title NOT LIKE 'Model #%'
         THEN EXCLUDED.title
         ELSE COALESCE(NULLIF(models.title,''), EXCLUDED.title)
       END,
       -- Thumbnail: cập nhật nếu chưa có
       thumbnail_url = COALESCE(NULLIF(EXCLUDED.thumbnail_url,''), models.thumbnail_url),
       -- Description: cập nhật nếu mới có nội dung dài hơn
       description   = CASE
         WHEN LENGTH(COALESCE(EXCLUDED.description,'')) > LENGTH(COALESCE(models.description,''))
         THEN EXCLUDED.description
         ELSE COALESCE(models.description, EXCLUDED.description)
       END,
       -- Designer: cập nhật nếu mới có
       designer_id   = COALESCE(EXCLUDED.designer_id, models.designer_id),
       -- Stats: luôn lấy giá trị lớn hơn
       like_count          = GREATEST(COALESCE(models.like_count,0),     COALESCE(EXCLUDED.like_count,0)),
       download_count      = GREATEST(COALESCE(models.download_count,0), COALESCE(EXCLUDED.download_count,0)),
       make_count          = GREATEST(COALESCE(models.make_count,0),     COALESCE(EXCLUDED.make_count,0)),
       boost_count         = GREATEST(COALESCE(models.boost_count,0),    COALESCE(EXCLUDED.boost_count,0)),
       comment_count       = GREATEST(COALESCE(models.comment_count,0),  COALESCE(EXCLUDED.comment_count,0)),
       print_profile_count = GREATEST(COALESCE(models.print_profile_count,0), COALESCE(EXCLUDED.print_profile_count,0)),
       -- Luôn cập nhật timestamp
       updated_at    = NOW()
     RETURNING id`,
    [m.id, newTitle, m.description, m.catPath, did,
     m.thumb, m.hasBadge,
     m.likes, m.makes, m.comments, m.boosts, m.downloads, m.prints, m.profileCount,
     m.released, `/en/models/${m.id}`]
  ).catch(e => { console.error('saveOneModel:', e.message); return null; });

  const modelId = r?.rows[0]?.id;
  if (!modelId) return false;

  // Category
  if (catId) await pool.query(
    `INSERT INTO model_categories(model_id,category_id) VALUES($1,$2) ON CONFLICT DO NOTHING`,
    [modelId, catId]).catch(() => {});

  // Images: cập nhật nếu có ảnh mới (hoặc là detail page)
  const imgs = Array.isArray(m.images) ? m.images.filter(i => i) : [];
  const validImgs = imgs.filter(i => {
    const u = typeof i === 'string' ? i : i?.url || '';
    return u.startsWith('http');
  });

  if (validImgs.length > 0) {
    // Xóa ảnh cũ nếu đây là detail page hoặc chưa có ảnh
    const hasImgs = await pool.query(
      `SELECT COUNT(*) as cnt FROM model_images WHERE model_id=$1`, [modelId]
    ).catch(() => null);
    const imgCount = parseInt(hasImgs?.rows[0]?.cnt || 0);

    if (isDetail || imgCount === 0) {
      if (imgCount > 0 && isDetail) {
        await pool.query(`DELETE FROM model_images WHERE model_id=$1`, [modelId]).catch(() => {});
      }
      for (let i = 0; i < Math.min(validImgs.length, 15); i++) {
        const u = typeof validImgs[i] === 'string' ? validImgs[i]
                : validImgs[i]?.url || validImgs[i]?.mediaUrl || '';
        if (u) await pool.query(
          `INSERT INTO model_images(model_id,url,position,is_main)
           VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING`,
          [modelId, u, i, i === 0]).catch(() => {});
      }
    }
  } else if (m.thumb && m.thumb.startsWith('http')) {
    await pool.query(
      `INSERT INTO model_images(model_id,url,position,is_main)
       VALUES($1,$2,0,true) ON CONFLICT DO NOTHING`,
      [modelId, m.thumb]).catch(() => {});
  }

  // Print profiles: cập nhật nếu có profile mới (xóa cũ và thêm mới)
  const profs = Array.isArray(m.profiles) ? m.profiles : [];
  if (profs.length > 0) {
    // Xóa profiles cũ và thêm mới
    await pool.query(`DELETE FROM print_profiles WHERE model_id=$1`, [modelId]).catch(() => {});
    for (let i = 0; i < profs.length; i++) {
      const p = profs[i];
      await pool.query(
        `INSERT INTO print_profiles(model_id,name,printer_type,is_designer_profile,
         print_time_mins,plate_count,rating,rating_count,thumbnail_url,position)
         VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [modelId,
         p.name || p.profileName || p.title || `Profile ${i+1}`,
         p.printer_type || p.machineType || p.printerType || p.machine || null,
         !!(p.is_designer_profile || p.isDesigner || p.designerProfile),
         toNum(p.print_time_mins || p.printTime || p.printTimeMins || 0),
         parseInt(p.plate_count || p.plateCount || p.plates || 1) || 1,
         parseFloat(p.rating || p.score || 0) || null,
         parseInt(p.rating_count || p.ratingCount || p.reviewCount || 0) || 0,
         p.thumbnail_url || p.cover || p.thumbnail || p.coverUrl || null,
         i]).catch(() => {});
    }
    // Cập nhật print_profile_count
    await pool.query(
      `UPDATE models SET print_profile_count=$1 WHERE id=$2`,
      [profs.length, modelId]).catch(() => {});
  }

  return true;
}



// ── Category cache ─────────────────────────────────────────────────────────────
const catCache = {};
async function getCatId(url) {
  const m = url?.match(/categoryId=([^&\s]+)/i);
  if (!m) return null;
  const slug = m[1];
  if (catCache[slug]) return catCache[slug];
  const name = slug.replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
  const r = await pool.query(
    `INSERT INTO categories(name,slug,url,position) VALUES($1,$2,$3,0)
     ON CONFLICT(slug) DO UPDATE SET name=EXCLUDED.name RETURNING id`,
    [name, slug, `/en/3d-models?categoryId=${slug}`]).catch(() => null);
  catCache[slug] = r?.rows[0]?.id || null;
  return catCache[slug];
}

// ── HTTP server ────────────────────────────────────────────────────────────────
const server = http.createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }

  if (req.url === '/health') {
    const cnt = await pool.query('SELECT COUNT(*) FROM models').catch(() => ({ rows:[{count:0}] }));
    res.writeHead(200, {'Content-Type':'application/json'});
    res.end(JSON.stringify({ ok:true, totalInDB: cnt.rows[0].count, saved: totalSaved }));
    return;
  }

  if (req.url === '/stats') {
    const cnt = await pool.query('SELECT COUNT(*) FROM models').catch(() => ({ rows:[{count:0}] }));
    res.writeHead(200, {'Content-Type':'application/json'});
    res.end(JSON.stringify({ totalInDB: cnt.rows[0].count, savedSession: totalSaved, calls: totalCalls }));
    return;
  }

  if (req.url === '/ingest' && req.method === 'POST') {
    let body = '';
    req.on('data', c => body += c);
    req.on('end', async () => {
      try {
        const { url, data } = JSON.parse(body);
        totalCalls++;

        // ── Log để debug field names ──────────────────────────────
        const models = extractModels(data);

        if (models.length === 0) {
          // Log keys to understand structure
          const keys = typeof data === 'object' ? Object.keys(data||{}).join(',') : typeof data;
          if (keys && !keys.includes('code') && keys.length < 200) {
            process.stdout.write(`\r[skip] ${(url||'').replace('https://makerworld.com','').substring(0,50).padEnd(50)} keys:${keys.substring(0,60)}\n`);
          }
          res.writeHead(200, {'Content-Type':'application/json'});
          res.end(JSON.stringify({ saved:0 }));
          return;
        }

        const catId = await getCatId(url || '');
        let saved = 0;

        for (const item of models) {
          const ok = await saveOneModel(item, catId);
          if (ok) saved++;
        }

        totalSaved += saved;

        if (saved > 0) {
          const cnt = await pool.query('SELECT COUNT(*) FROM models').catch(()=>({rows:[{count:'?'}]}));
          console.log(`\n✅ +${saved} models | session:${totalSaved} | DB:${cnt.rows[0].count} | ${(url||'').replace('https://makerworld.com','').substring(0,50)}`);
        }

        res.writeHead(200, {'Content-Type':'application/json'});
        res.end(JSON.stringify({ saved, total: totalSaved }));
      } catch (e) {
        res.writeHead(400, {'Content-Type':'application/json'});
        res.end(JSON.stringify({ error: e.message }));
      }
    });
    return;
  }

  res.writeHead(404); res.end('Not found');
});

server.listen(PORT, async () => {
  await pool.query('SELECT 1');
  const cnt = await pool.query('SELECT COUNT(*) FROM models');
  console.log('🚀 MakerWorld Receiver — Port', PORT);
  console.log('   DB:', cnt.rows[0].count, 'models\n');
  console.log('📋 Sau khi reload extension:');
  console.log('   1. Vào https://makerworld.com/en/3d-models');
  console.log('   2. Scroll trang xuống → data sẽ tự chảy vào đây');
  console.log('   3. Chuyển category → tiếp tục capture\n');
});
