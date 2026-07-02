/**
 * MakerWorld Crawler - Connect to your real Chrome
 * 
 * HƯỚNG DẪN:
 * 1. Mở Chrome với remote debugging:
 *    "C:\Program Files\Google\Chrome\Application\chrome.exe" --remote-debugging-port=9222 --user-data-dir="C:\chrome-debug"
 * 
 * 2. Vào trang makerworld.com/en trong Chrome đó
 * 3. Giải Cloudflare nếu cần (chỉ 1 lần)
 * 4. Chạy script này: node scripts/crawl.js
 */

const puppeteer  = require('puppeteer-extra');
const Stealth    = require('puppeteer-extra-plugin-stealth');
const { Pool }   = require('pg');
const http       = require('http');

puppeteer.use(Stealth());

const pool  = new Pool({ connectionString: 'postgres://postgres:123456@127.0.0.1:5432/in3d' });
const LIMIT = (() => { const i = process.argv.indexOf('--limit'); return i !== -1 ? parseInt(process.argv[i+1]) : 500; })();

let saved = 0;
const seen = new Set();
const sleep = ms => new Promise(r => setTimeout(r, ms));
const toNum = v => {
  if (!v) return 0;
  if (typeof v === 'number') return Math.round(v);
  const s = String(v).replace(/,/g,'').trim();
  if (/k$/i.test(s)) return Math.round(parseFloat(s)*1000);
  if (/m$/i.test(s)) return Math.round(parseFloat(s)*1e6);
  return parseInt(s)||0;
};

// ── Tìm Chrome đang chạy với remote debug ─────────────────────────────────────
function getWsEndpoint() {
  return new Promise((resolve, reject) => {
    http.get('http://localhost:9222/json/version', res => {
      let d = '';
      res.on('data', c => d += c);
      res.on('end', () => {
        try {
          const j = JSON.parse(d);
          resolve(j.webSocketDebuggerUrl);
        } catch { reject(new Error('Cannot parse WS endpoint')); }
      });
    }).on('error', () => reject(new Error('Chrome remote debug not found on port 9222')));
  });
}

// ── DB ─────────────────────────────────────────────────────────────────────────
async function saveDesigner(d) {
  if (!d) return null;
  const uid = String(d.uid||d.id||d.userId||d.handle||d.name||'').trim();
  if (!uid) return null;
  const r = await pool.query(
    `INSERT INTO designers(makerworld_id,username,avatar_url,is_verified)
     VALUES($1,$2,$3,$4)
     ON CONFLICT(makerworld_id) DO UPDATE SET
       username=COALESCE(NULLIF(EXCLUDED.username,''),designers.username),
       avatar_url=COALESCE(NULLIF(EXCLUDED.avatar_url,''),designers.avatar_url),
       updated_at=NOW() RETURNING id`,
    [uid,d.name||d.username||d.handle||uid,
     d.avatar||d.avatarUrl||d.coverUrl||null,
     !!(d.isVerified||d.isCertified)]
  ).catch(()=>null);
  return r?.rows[0]?.id||null;
}

async function saveModel(item, catId) {
  const mid = String(item.id||item.designId||'').trim();
  if (!mid||seen.has(mid)) return;
  seen.add(mid);

  const d   = item.designer||item.user||item.author||item.creatorInfo||{};
  const did = await saveDesigner(d);
  const th  = item.cover?.url||item.cover||item.coverUrl||
              item.thumbnail||item.thumbnailUrl||
              (Array.isArray(item.images)?item.images[0]?.url||item.images[0]:'') || '';

  const r = await pool.query(
    `INSERT INTO models(
       makerworld_id,title,description,category_path,designer_id,
       thumbnail_url,has_mw_badge,like_count,make_count,comment_count,
       boost_count,download_count,print_count,print_profile_count,
       released_at,source_url,updated_at)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,NOW())
     ON CONFLICT(makerworld_id) DO UPDATE SET
       title=COALESCE(NULLIF(EXCLUDED.title,''),models.title),
       thumbnail_url=COALESCE(NULLIF(EXCLUDED.thumbnail_url,''),models.thumbnail_url),
       description=COALESCE(NULLIF(EXCLUDED.description,''),models.description),
       designer_id=COALESCE(EXCLUDED.designer_id,models.designer_id),
       like_count=GREATEST(models.like_count,EXCLUDED.like_count),
       download_count=GREATEST(models.download_count,EXCLUDED.download_count),
       make_count=GREATEST(models.make_count,EXCLUDED.make_count),
       boost_count=GREATEST(models.boost_count,EXCLUDED.boost_count),
       print_profile_count=GREATEST(models.print_profile_count,EXCLUDED.print_profile_count),
       updated_at=NOW()
     RETURNING id`,
    [mid,
     item.title||item.name||item.designName||'',
     item.description||item.summary||item.intro||'',
     item.categoryPath||item.category_path||'',
     did,th,
     !!(item.hasMWBadge||item.has_mw_badge),
     toNum(item.likeCount||0), toNum(item.makeCount||0),
     toNum(item.commentCount||0), toNum(item.boostCount||0),
     toNum(item.downloadCount||0), toNum(item.printCount||item.makeCount||0),
     toNum(item.printProfileCount||(item.printProfiles||item.slicedInfos||[]).length||0),
     item.publishAt||item.releaseAt||item.createdAt||null,
     `/en/models/${mid}`]
  ).catch(()=>null);

  const modelId = r?.rows[0]?.id;
  if (!modelId) return;

  if (catId) await pool.query(
    `INSERT INTO model_categories(model_id,category_id) VALUES($1,$2) ON CONFLICT DO NOTHING`,
    [modelId,catId]).catch(()=>{});

  // images
  const imgs = item.images||item.mediaList||item.pictures||[];
  if (imgs.length) {
    await pool.query(`DELETE FROM model_images WHERE model_id=$1`,[modelId]).catch(()=>{});
    for (let i=0;i<Math.min(imgs.length,15);i++) {
      const u = typeof imgs[i]==='string'?imgs[i]:imgs[i]?.url||imgs[i]?.mediaUrl||'';
      if (u) await pool.query(
        `INSERT INTO model_images(model_id,url,position,is_main) VALUES($1,$2,$3,$4)`,
        [modelId,u,i,i===0]).catch(()=>{});
    }
  } else if (th) {
    await pool.query(
      `INSERT INTO model_images(model_id,url,position,is_main) VALUES($1,$2,0,true) ON CONFLICT DO NOTHING`,
      [modelId,th]).catch(()=>{});
  }

  // profiles
  const profs = item.printProfiles||item.slicedInfos||item.profiles||[];
  if (profs.length) {
    await pool.query(`DELETE FROM print_profiles WHERE model_id=$1`,[modelId]).catch(()=>{});
    for (let i=0;i<profs.length;i++) {
      const p=profs[i];
      await pool.query(
        `INSERT INTO print_profiles(model_id,name,printer_type,is_designer_profile,print_time_mins,plate_count,rating,rating_count,thumbnail_url,position)
         VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [modelId,p.name||p.profileName||`Profile ${i+1}`,
         p.machineType||p.printerType||null,
         !!(p.isDesigner||p.designerProfile),
         toNum(p.printTime||p.printTimeMins||0),
         parseInt(p.plateCount||1)||1,
         parseFloat(p.rating||0)||null,
         parseInt(p.ratingCount||0)||0,
         p.cover||p.thumbnail||null,i]).catch(()=>{});
    }
  }

  saved++;
  const title = (item.title||item.name||'?').substring(0,42);
  process.stdout.write(`\r  [${saved}/${LIMIT}] ${title.padEnd(42)} ❤️${String(toNum(item.likeCount||0)).padStart(6)} ↓${String(toNum(item.downloadCount||0)).padStart(6)}`);
}

function extractItems(json) {
  if (!json) return [];
  const tries=[json.hits,json.list,json.data,json.results,json.items,json.designs,json.models,
    json?.data?.list,json?.data?.hits,json?.data?.designs,json?.data?.data,
    json?.result?.list,json?.result?.data];
  for (const t of tries) if (Array.isArray(t)&&t.length>0) return t;
  if (Array.isArray(json)&&json.length>0) return json;
  return [];
}

function isModelUrl(url) {
  if (!/makerworld\.com/.test(url)) return false;
  if (/\.(js|css|png|jpg|gif|svg|woff|ico|webp)(\?|$)/.test(url)) return false;
  if (/analytics|gtag|sentry|hotjar|clarity|recaptcha/.test(url)) return false;
  return /\/design|\/model|\/search|\/list|\/page|\/feed|\/home|\/recommend|\/category/.test(url);
}

async function crawlPage(page, url, waitMs=8000) {
  const items = [];
  const handler = async (res) => {
    try {
      if (res.status()!==200) return;
      const u = res.url();
      if (!isModelUrl(u)) return;
      const ct = res.headers()['content-type']||'';
      if (!ct.includes('json')) return;
      const json = await res.json().catch(()=>null);
      if (!json) return;
      const found = extractItems(json);
      if (found.length>0) {
        console.log(`\n     📡 +${found.length} — ${u.replace('https://makerworld.com','').substring(0,65)}`);
        items.push(...found);
      }
    } catch {}
  };
  page.on('response', handler);
  await page.goto(url, { waitUntil:'domcontentloaded', timeout:30000 }).catch(()=>{});
  await sleep(waitMs);
  // scroll
  for (let s=0;s<3;s++) {
    await page.evaluate(()=>window.scrollBy(0,window.innerHeight)).catch(()=>{});
    await sleep(700);
  }
  await sleep(1500);
  page.off('response', handler);
  return items;
}

async function upsertCat(name,slug,pos) {
  const r = await pool.query(
    `INSERT INTO categories(name,slug,url,position) VALUES($1,$2,$3,$4)
     ON CONFLICT(slug) DO UPDATE SET name=EXCLUDED.name RETURNING id`,
    [name,slug,`/en/3d-models?categoryId=${slug}`,pos]).catch(()=>null);
  return r?.rows[0]?.id||null;
}

async function main() {
  console.log('🚀 MakerWorld Crawler — Connect to YOUR Chrome');
  console.log(`   Limit=${LIMIT}\n`);

  // Check DB
  await pool.query('SELECT 1');
  console.log('✅ DB connected\n');

  // Try connecting to existing Chrome
  let browser;
  let wsEndpoint;

  try {
    wsEndpoint = await getWsEndpoint();
    console.log(`✅ Found Chrome remote debug: ${wsEndpoint.substring(0,60)}...`);
    browser = await puppeteer.connect({ browserWSEndpoint: wsEndpoint, defaultViewport: null });
    console.log('✅ Connected to your Chrome!\n');
  } catch (e) {
    console.log(`⚠️  Cannot connect to Chrome: ${e.message}`);
    console.log('\n📋 Hướng dẫn mở Chrome với remote debugging:');
    console.log('   1. Đóng tất cả Chrome đang mở');
    console.log('   2. Mở PowerShell và chạy:');
    console.log('\n   & "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe" --remote-debugging-port=9222 --user-data-dir="C:\\chrome-debug"\n');
    console.log('   3. Vào: https://makerworld.com/en');
    console.log('   4. Chờ trang load xong (qua Cloudflare nếu cần)');
    console.log('   5. Chạy lại: node scripts/crawl.js\n');
    await pool.end();
    process.exit(1);
  }

  // Get existing page or open new one
  const pages = await browser.pages();
  let page = pages.find(p => p.url().includes('makerworld.com')) || pages[0];

  if (!page) {
    page = await browser.newPage();
  }

  console.log(`   Using page: ${page.url()}\n`);

  // Categories
  const CATS = [
    { name:'Trending',        slug:'trending',       url:'https://makerworld.com/en/3d-models?sortBy=totalDownload' },
    { name:'Newest',          slug:'newest',         url:'https://makerworld.com/en/3d-models?sortBy=createdAt' },
    { name:'Household',       slug:'household',      url:'https://makerworld.com/en/3d-models?categoryId=household' },
    { name:'Toys & Games',    slug:'toys-games',     url:'https://makerworld.com/en/3d-models?categoryId=toys-games' },
    { name:'Tools',           slug:'tools',          url:'https://makerworld.com/en/3d-models?categoryId=tool' },
    { name:'Hobby & DIY',     slug:'hobby-diy',      url:'https://makerworld.com/en/3d-models?categoryId=hobby-diy' },
    { name:'3D Printer',      slug:'3d-printer',     url:'https://makerworld.com/en/3d-models?categoryId=3d-printer' },
    { name:'Art',             slug:'art',            url:'https://makerworld.com/en/3d-models?categoryId=art' },
    { name:'Miniatures',      slug:'miniatures',     url:'https://makerworld.com/en/3d-models?categoryId=miniature' },
    { name:'Props & Cosplay', slug:'props-cosplays', url:'https://makerworld.com/en/3d-models?categoryId=prop-cosplay' },
    { name:'Fashion',         slug:'fashion',        url:'https://makerworld.com/en/3d-models?categoryId=fashion' },
    { name:'Vehicles',        slug:'vehicles',       url:'https://makerworld.com/en/3d-models?categoryId=vehicle' },
    { name:'Educational',     slug:'educational',    url:'https://makerworld.com/en/3d-models?categoryId=educational' },
    { name:'Science',         slug:'science-nature', url:'https://makerworld.com/en/3d-models?categoryId=science' },
    { name:'Architecture',    slug:'architecture',   url:'https://makerworld.com/en/3d-models?categoryId=architecture' },
  ];

  const catMap = {};
  for (let i=0;i<CATS.length;i++) {
    catMap[CATS[i].slug] = await upsertCat(CATS[i].name,CATS[i].slug,i);
  }

  console.log('📁 Crawling categories...\n');

  for (const cat of CATS) {
    if (saved >= LIMIT) break;
    console.log(`\n🏷️  ${cat.name}`);

    for (let pg=1;pg<=8;pg++) {
      if (saved >= LIMIT) break;
      const sep = cat.url.includes('?')?'&':'?';
      const pgUrl = `${cat.url}${sep}page=${pg}`;

      const items = await crawlPage(page, pgUrl, 7000);

      if (!items.length) {
        console.log(`\n   ⚠️  No data page ${pg} — next category`);
        break;
      }

      let added = 0;
      for (const item of items) {
        if (saved >= LIMIT) break;
        await saveModel(item, catMap[cat.slug]);
        added++;
      }
      console.log(`\n   ✓ pg${pg}: ${added} items | total: ${saved}`);
      await sleep(600);
    }
  }

  // Disconnect (don't close user's Chrome!)
  await browser.disconnect();

  const cnt = await pool.query('SELECT COUNT(*) FROM models');
  console.log(`\n\n✅ DONE!`);
  console.log(`   Saved: ${saved} | DB total: ${cnt.rows[0].count}`);
  await pool.end();
  process.exit(0);
}

main().catch(e => {
  console.error('\n❌', e.message);
  process.exit(1);
});
