/**
 * content.js — DOM Crawler v2
 * Extract model data trực tiếp từ HTML của MakerWorld
 */
(function () {
  'use strict';

  const RECEIVER = 'http://localhost:3014/ingest';

  // Tích lũy tất cả cards đã thấy trong trang hiện tại
  const sessionStore = new Map();

  // Reset khi navigate sang trang mới
  let _lastUrl = location.href;
  setInterval(() => {
    if (location.href !== _lastUrl) {
      _lastUrl = location.href;
      sessionStore.clear();
    }
  }, 500);

  // ── Helper parse number ───────────────────────────────────────────────────────
  const parseNum = s => {
    if (!s) return 0;
    s = String(s).replace(/,/g, '').trim();
    if (/k$/i.test(s)) return Math.round(parseFloat(s) * 1000);
    if (/m$/i.test(s)) return Math.round(parseFloat(s) * 1e6);
    return parseInt(s) || 0;
  };

  // ── Lấy tất cả model links từ trang ─────────────────────────────────────────
  function getAllModelLinks() {
    const links = document.querySelectorAll('a[href]');
    const map = new Map(); // id → {href, el}

    links.forEach(a => {
      const href = a.getAttribute('href') || '';
      const m = href.match(/\/(?:en\/)?models?\/(\d+)/i);
      if (m) {
        const id = m[1];
        if (!map.has(id)) {
          map.set(id, { id, href: href.startsWith('http') ? href : `https://makerworld.com${href}`, el: a });
        }
      }
    });

    return map;
  }

  // ── Tìm card container của một link element ──────────────────────────────────
  function findCardRoot(linkEl) {
    // Đi lên tìm container có ảnh
    let el = linkEl;
    for (let i = 0; i < 8; i++) {
      if (!el.parentElement) break;
      el = el.parentElement;
      // Card container thường có ảnh và text
      const imgs = el.querySelectorAll('img');
      const hasText = el.textContent.trim().length > 10;
      if (imgs.length >= 1 && hasText) {
        // Dừng nếu tìm thấy container phù hợp (không quá to)
        const childLinks = el.querySelectorAll('a[href*="/models/"]');
        if (childLinks.length === 1) return el; // Chính xác 1 link = đúng container
      }
    }
    // Fallback: dùng parent ngay trên
    return linkEl.closest('[class]') || linkEl.parentElement || linkEl;
  }

  // ── Extract data từ một card element ─────────────────────────────────────────
  function extractCard(id, href, cardEl) {
    // Thumbnail: ưu tiên img trong link, sau đó img bất kỳ
    const img = cardEl.querySelector('img[src], img[data-src]');
    const thumb = img?.src || img?.dataset?.src || img?.getAttribute('data-src') || '';

    // Title: text của các heading hoặc strong text
    let title = '';
    const titleCandidates = cardEl.querySelectorAll('h1,h2,h3,h4,h5,p,span,div');
    for (const el of titleCandidates) {
      // Lấy text trực tiếp (không phải nested)
      const text = Array.from(el.childNodes)
        .filter(n => n.nodeType === 3) // text nodes only
        .map(n => n.textContent.trim())
        .join('');
      if (text.length > 3 && text.length < 150 && !/^\d/.test(text)) {
        title = text;
        break;
      }
    }
    // Fallback: any meaningful text
    if (!title) {
      title = cardEl.querySelector('[class*="title"],[class*="name"],[class*="text"]')?.textContent?.trim() || '';
    }

    // Numbers: tìm tất cả số trong card (likes, downloads, makes)
    const numbers = [];
    cardEl.querySelectorAll('*').forEach(el => {
      if (el.children.length === 0) { // leaf nodes only
        const t = el.textContent.trim();
        if (/^[\d.,]+[kmKM]?$/.test(t) && t.length <= 8) {
          numbers.push(parseNum(t));
        }
      }
    });

    // Designer
    const designerLink = cardEl.querySelector('a[href*="/u/"], a[href*="/user/"], a[href*="/@"]');
    const designerName = designerLink?.textContent?.trim() ||
      cardEl.querySelector('[class*="designer"],[class*="author"],[class*="user"],[class*="creator"]')?.textContent?.trim() || '';
    const designerHref = designerLink?.getAttribute('href') || '';
    const uidMatch = designerHref.match(/\/(?:u|user)\/(\d+)/i);
    const designerUid = uidMatch ? uidMatch[1] : (designerName || id + '_designer');

    const avatarImg = designerLink?.querySelector('img') ||
      cardEl.querySelector('[class*="avatar"] img,[class*="user-info"] img');
    const designerAvatar = avatarImg?.src || '';

    // Badge
    const hasBadge = !!(cardEl.querySelector('[class*="badge"],[class*="verified"],[class*="certified"]'));

    return {
      id,
      title: title || `Model #${id}`,
      thumbnailUrl: thumb,
      sourceUrl: href,
      hasMWBadge: hasBadge,
      likeCount:     numbers[0] || 0,
      downloadCount: numbers[1] || 0,
      makeCount:     numbers[2] || 0,
      designer: {
        uid:       designerUid,
        name:      designerName,
        avatarUrl: designerAvatar,
      },
    };
  }

  // ── Parse toàn bộ trang ───────────────────────────────────────────────────────
  function parsePage() {
    const modelLinks = getAllModelLinks();
    if (modelLinks.size === 0) return [];

    const models = [];
    for (const [id, { href, el }] of modelLinks) {
      const card = findCardRoot(el);
      const model = extractCard(id, href, card);
      if (model.id) models.push(model);
    }
    return models;
  }

  // ── Gửi về receiver ───────────────────────────────────────────────────────────
  async function sendToReceiver(models) {
    if (!models.length) return 0;
    try {
      const res = await fetch(RECEIVER, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: window.location.href,
          data: { hits: models },
        }),
      });
      const r = await res.json().catch(() => ({}));
      return r.saved || 0;
    } catch { return 0; }
  }

  // ── Scroll và collect ─────────────────────────────────────────────────────────
  async function scrollAndCollect(scrollTimes = 8) {
    const seen = new Set();
    const allModels = [];

    async function collect() {
      const models = parsePage();
      for (const m of models) {
        if (!seen.has(m.id)) {
          seen.add(m.id);
          allModels.push(m);
        }
      }
    }

    await collect(); // Parse trước khi scroll

    for (let i = 0; i < scrollTimes; i++) {
      window.scrollBy({ top: window.innerHeight * 1.2, behavior: 'smooth' });
      await new Promise(r => setTimeout(r, 1000));
      await collect();
    }

    // Scroll về đầu
    window.scrollTo(0, 0);
    return allModels;
  }

  // ── Detail page parser — chạy khi ở trang /models/{id} ───────────────────────
  function parseDetailPage() {
    const idMatch = location.href.match(/\/models\/(\d+)/);
    if (!idMatch) return null;
    const id = idMatch[1];

    // Title
    const title = document.querySelector('h1')?.textContent?.trim()
      || document.title.replace(' - MakerWorld', '').trim()
      || `Model #${id}`;

    // Thumbnail + tất cả ảnh
    const images = [];
    document.querySelectorAll('img').forEach(img => {
      const src = img.src || img.dataset?.src;
      if (!src || !src.startsWith('http')) return;
      if (src.includes('avatar') || src.includes('user') || src.includes('logo')) return;
      if (img.width < 100 && img.naturalWidth < 100) return;
      images.push(src);
    });

    // Stats — tìm số theo vị trí/icon
    const allNums = [];
    document.querySelectorAll('button, span, div').forEach(el => {
      if (el.children.length > 3) return;
      const t = el.textContent?.trim();
      if (t && /^[\d.,]+[kmKM]?$/.test(t) && t.length <= 8) {
        allNums.push({ el, val: parseNum(t) });
      }
    });

    // Lấy stats từ action bar (like, download/make, bookmark, comment)
    // MakerWorld thường hiển thị: 👍 432  🖨 1403  📌 6  💬 comments
    const statNums = allNums.map(n => n.val).filter(v => v >= 0);

    // Designer
    const designerLink = document.querySelector('a[href*="/u/"], a[href*="/designer/"]');
    const designerName = designerLink?.textContent?.trim()
      || document.querySelector('[class*="designer"] [class*="name"], [class*="author"] [class*="name"]')?.textContent?.trim()
      || '';
    const designerHref = designerLink?.getAttribute('href') || '';
    const uidMatch = designerHref.match(/\/u\/(\d+)/);
    const designerUid = uidMatch ? uidMatch[1] : designerName;
    const designerAvatar = designerLink?.querySelector('img')?.src || '';

    // Print profiles — tìm các profile item
    const profiles = [];
    // Tìm containers có thông tin profile (thường có thumbnail + tên + thời gian)
    const profileSelectors = [
      '[class*="profile-item"]', '[class*="profileItem"]',
      '[class*="print-profile"]', '[class*="slice"]',
    ];
    let profileEls = [];
    for (const sel of profileSelectors) {
      const found = document.querySelectorAll(sel);
      if (found.length > 0) { profileEls = found; break; }
    }

    profileEls.forEach((el, idx) => {
      const name = el.querySelector('[class*="name"], [class*="title"], p, span')?.textContent?.trim() || `Profile ${idx+1}`;
      const thumb = el.querySelector('img')?.src || '';
      const texts = el.textContent;
      const timeMatch = texts.match(/(\d+\.?\d*)\s*h/i);
      const plateMatch = texts.match(/(\d+)\s*plate/i);

      // Printer type từ tag hoặc text
      const printerTag = el.querySelector('[class*="printer"], [class*="machine"]')?.textContent?.trim() || '';

      profiles.push({
        id: `${id}_${idx}`,
        name: name.substring(0, 100),
        thumbnail_url: thumb,
        printer_type: printerTag,
        print_time_mins: timeMatch ? Math.round(parseFloat(timeMatch[1]) * 60) : 0,
        plate_count: plateMatch ? parseInt(plateMatch[1]) : 1,
        is_designer_profile: el.textContent.toLowerCase().includes('designer'),
        position: idx,
      });
    });

    // Description
    const desc = document.querySelector('[class*="description"] p, [class*="desc"] p, [class*="content"] p')?.textContent?.trim() || '';

    return {
      id,
      title,
      thumbnailUrl: images[0] || '',
      images: images.slice(0, 10).map((url, i) => ({ url, position: i })),
      sourceUrl: location.href,
      likeCount:     statNums[0] || 0,
      downloadCount: statNums[1] || 0,
      makeCount:     statNums[2] || 0,
      boostCount:    statNums[3] || 0,
      printProfiles: profiles,
      designer: { uid: designerUid, name: designerName, avatarUrl: designerAvatar },
      description: desc,
      _isDetailPage: true,
    };
  }

  // ── Auto capture ──────────────────────────────────────────────────────────────
  async function autoCapture() {
    const isDetailPage = /\/models\/\d+/.test(location.pathname);

    if (isDetailPage) {
      // Trang detail → parse chi tiết
      await new Promise(r => setTimeout(r, 2000)); // Chờ render
      const detail = parseDetailPage();
      if (detail?.id) {
        await fetch(RECEIVER, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: location.href, data: { hits: [detail] } }),
        }).catch(() => {});
        chrome.runtime.sendMessage({ type: 'MODEL_DATA_SAVED', count: 1 }).catch(() => {});
        console.log(`[MWC] 📄 Detail captured: ${detail.title}`);
      }
    } else if (location.href.includes('/3d-models')) {
      // Trang listing → parse cards
      await new Promise(r => setTimeout(r, 2500));
      const models = parsePage();
      if (models.length > 2) {
        await sendToReceiver(models);
        console.log(`[MWC] 📋 Listing captured: ${models.length} cards`);
      }
    }
  }

  // Theo dõi navigation
  let lastUrl2 = location.href;
  new MutationObserver(() => {
    if (location.href !== lastUrl2) {
      lastUrl2 = location.href;
      sessionStore.clear();
      autoCapture();
    }
  }).observe(document.body || document.documentElement, { childList: true, subtree: true });

  if (document.readyState === 'complete') autoCapture();
  else window.addEventListener('load', autoCapture);

  // ── Message handler ───────────────────────────────────────────────────────────
  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (msg.type === 'PING') {
      sendResponse({ ok: true, url: location.href });
      return;
    }

    // Lấy danh sách categories từ tab bar
    if (msg.type === 'GET_SIDEBAR_CATS') {
      try {
        const cats = [];
        const seen = new Set();

        // Sidebar trái của /en/3d-models có các link category
        // Thường dạng: <a href="/en/3d-models?categoryId=art">Art</a>
        const sidebarSelectors = [
          'a[href*="categoryId="]',           // Link có categoryId
          '[class*="categor"] a[href]',        // Trong container category
          '[class*="sidebar"] a[href]',        // Sidebar links
          'nav a[href*="3d-models"]',          // Nav links
          '.category-list a', '.categories a', // Direct class
        ];

        for (const sel of sidebarSelectors) {
          document.querySelectorAll(sel).forEach(a => {
            const href = a.getAttribute('href') || '';
            const text = a.textContent?.trim();
            if (!text || text.length > 40 || text.length < 2) return;
            if (!href.includes('categoryId=') && !href.includes('3d-models')) return;

            const fullUrl = href.startsWith('http')
              ? href
              : `https://makerworld.com${href}`;

            if (!seen.has(fullUrl) && !text.toLowerCase().includes('all')) {
              seen.add(fullUrl);
              cats.push({ name: text, url: fullUrl });
            }
          });
          if (cats.length >= 5) break; // Đã tìm thấy
        }

        // Fallback: scan toàn bộ links có categoryId
        if (cats.length === 0) {
          document.querySelectorAll('a[href]').forEach(a => {
            const href = a.getAttribute('href') || '';
            if (!href.includes('categoryId=')) return;
            const text = a.textContent?.trim();
            if (!text || text.length > 40) return;
            const fullUrl = href.startsWith('http') ? href : `https://makerworld.com${href}`;
            if (!seen.has(fullUrl)) {
              seen.add(fullUrl);
              cats.push({ name: text, url: fullUrl });
            }
          });
        }

        sendResponse({ ok: true, cats });
      } catch(e) {
        sendResponse({ ok: false, error: e.message, cats: [] });
      }
      return;
    }

      try {
        // Tìm các tab category trên trang
        const tabs = [];
        const selectors = [
          'nav a', '.category-tabs a', '[class*="tab"] a',
          '[class*="category"] a', '[class*="filter"] button',
          '[class*="tab"] button', 'a[href*="categoryId"]',
          'a[href*="sortBy"]',
        ];
        const seen = new Set();
        for (const sel of selectors) {
          document.querySelectorAll(sel).forEach(el => {
            const text = el.textContent?.trim();
            const href = el.getAttribute('href') || '';
            if (text && text.length > 1 && text.length < 30 && !seen.has(text)) {
              seen.add(text);
              tabs.push({ text, href, sel });
            }
          });
          if (tabs.length > 3) break;
        }
        sendResponse({ ok: true, tabs });
      } catch (e) {
        sendResponse({ ok: false, error: e.message });
      }
      return;
    }

    // Click một category tab theo text
    if (msg.type === 'CLICK_CATEGORY') {
      try {
        const target = msg.text?.toLowerCase();
        // Tìm element có text khớp
        const all = document.querySelectorAll('a, button, [role="tab"], li');
        let clicked = false;
        for (const el of all) {
          const t = el.textContent?.trim().toLowerCase();
          if (t === target || t?.includes(target)) {
            el.click();
            clicked = true;
            break;
          }
        }
        sendResponse({ ok: clicked, text: msg.text });
      } catch (e) {
        sendResponse({ ok: false, error: e.message });
      }
      return;
    }

    if (msg.type === 'PARSE_PAGE') {
      (async () => {
        const models = await scrollAndCollect(msg.scrollTimes || 8);
        const saved  = await sendToReceiver(models);
        console.log(`[MWC] PARSE_PAGE: found=${models.length} saved=${saved}`);
        sendResponse({ ok: true, found: models.length, saved });
      })();
      return true;
    }

    if (msg.type === 'PARSE_ONLY') {
      (async () => {
        const models = parsePage();
        // Tích lũy vào sessionStore
        models.forEach(m => { if (m?.id) sessionStore.set(m.id, m); });
        const all = Array.from(sessionStore.values());
        const saved = await sendToReceiver(all);
        sendResponse({ ok: true, found: all.length, saved });
      })();
      return true;
    }

    if (msg.type === 'SCROLL_PAGE') {
      (async () => {
        for (let i = 0; i < (msg.times || 5); i++) {
          window.scrollBy({ top: window.innerHeight * 1.2, behavior: 'smooth' });
          await new Promise(r => setTimeout(r, 900));
        }
        sendResponse({ ok: true });
      })();
      return true;
    }

    if (msg.type === 'DEBUG_DOM') {
      // Debug: trả về info về DOM để kiểm tra
      const links = document.querySelectorAll('a[href*="/models/"]');
      const info = {
        totalLinks: links.length,
        sampleHrefs: Array.from(links).slice(0, 5).map(a => a.getAttribute('href')),
        bodyClasses: document.body.className.substring(0, 200),
        pageTitle: document.title,
        url: location.href,
      };
      sendResponse(info);
      return;
    }
  });

  console.log('[MWC] ✅ DOM Crawler v2 ready');
})();
