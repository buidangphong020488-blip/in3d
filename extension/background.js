/**
 * background.js — DOM-based auto crawler
 * Navigate tab → content script parse DOM → gửi về receiver
 */

let state = {
  running: false,
  models: 0,
  calls: 0,
  errors: 0,
  log: [],
  currentCat: '',
  currentPage: 0,
};

const sleep = ms => new Promise(r => setTimeout(r, ms));

function log(msg) {
  const t = new Date().toLocaleTimeString();
  state.log.unshift(`${t} ${msg}`);
  if (state.log.length > 80) state.log.pop();
  console.log('[MWC]', msg);
  chrome.runtime.sendMessage({ type: 'STATS_UPDATE', state }).catch(() => {});
}

// ── Tìm hoặc tạo tab MakerWorld ───────────────────────────────────────────────
async function getMWTab() {
  // Tìm tab đang mở
  try {
    const tabs = await chrome.tabs.query({ url: 'https://makerworld.com/*' });
    const valid = tabs.filter(t => t.id && t.id > 0 && !t.discarded);
    if (valid.length > 0) return valid[0].id;
  } catch {}

  // Tạo tab mới (active: false = chạy ngầm)
  try {
    const tab = await chrome.tabs.create({
      url: 'https://makerworld.com/en/3d-models',
      active: false,
    });
    await sleep(5000); // Chờ load
    return tab.id;
  } catch (e) {
    log('❌ Không tạo được tab: ' + e.message);
    return null;
  }
}

// ── Navigate tab và chờ load ──────────────────────────────────────────────────
async function goTo(tabId, url) {
  if (!tabId || tabId <= 0) return false;
  return new Promise(resolve => {
    // Update URL
    chrome.tabs.update(tabId, { url }, () => {
      if (chrome.runtime.lastError) { resolve(false); return; }
    });

    // Chờ complete
    const fn = (id, info) => {
      if (id === tabId && info.status === 'complete') {
        chrome.tabs.onUpdated.removeListener(fn);
        resolve(true);
      }
    };
    chrome.tabs.onUpdated.addListener(fn);
    setTimeout(() => { chrome.tabs.onUpdated.removeListener(fn); resolve(false); }, 25000);
  });
}

// ── Inject content script nếu cần ────────────────────────────────────────────
async function injectIfNeeded(tabId) {
  // Ping
  const ok = await new Promise(resolve => {
    const t = setTimeout(() => resolve(false), 2000);
    chrome.tabs.sendMessage(tabId, { type: 'PING' }, res => {
      clearTimeout(t);
      resolve(!chrome.runtime.lastError && res?.ok);
    });
  });
  if (ok) return true;

  // Inject
  try {
    await chrome.scripting.executeScript({ target: { tabId }, files: ['content.js'] });
    await sleep(800);
    return true;
  } catch { return false; }
}

// ── Gửi message đến tab ───────────────────────────────────────────────────────
function msg(tabId, data, timeout = 30000) {
  return new Promise(resolve => {
    const t = setTimeout(() => resolve(null), timeout);
    try {
      chrome.tabs.sendMessage(tabId, data, res => {
        clearTimeout(t);
        resolve(chrome.runtime.lastError ? null : (res || null));
      });
    } catch { clearTimeout(t); resolve(null); }
  });
}

// ── Categories ────────────────────────────────────────────────────────────────
const CATEGORIES = [
  { name: 'Trending',        tabText: 'Trending',         url: 'https://makerworld.com/en/3d-models?sortBy=totalDownload' },
  { name: 'Newest',          tabText: 'Newest',           url: 'https://makerworld.com/en/3d-models?sortBy=createdAt' },
  { name: 'Household',       tabText: 'Household',        url: 'https://makerworld.com/en/3d-models?categoryId=household' },
  { name: 'Toys & Games',    tabText: 'Toys & Games',     url: 'https://makerworld.com/en/3d-models?categoryId=toys-games' },
  { name: 'Tools',           tabText: 'Tools',            url: 'https://makerworld.com/en/3d-models?categoryId=tool' },
  { name: 'Hobby & DIY',     tabText: 'Hobby & DIY',      url: 'https://makerworld.com/en/3d-models?categoryId=hobby-diy' },
  { name: '3D Printer',      tabText: '3D Printer',       url: 'https://makerworld.com/en/3d-models?categoryId=3d-printer' },
  { name: 'Art',             tabText: 'Art',              url: 'https://makerworld.com/en/3d-models?categoryId=art' },
  { name: 'Miniatures',      tabText: 'Miniatures',       url: 'https://makerworld.com/en/3d-models?categoryId=miniature' },
  { name: 'Props & Cosplay', tabText: 'Props & Cosplays', url: 'https://makerworld.com/en/3d-models?categoryId=prop-cosplay' },
  { name: 'Fashion',         tabText: 'Fashion',          url: 'https://makerworld.com/en/3d-models?categoryId=fashion' },
  { name: 'Vehicles',        tabText: 'Vehicles',         url: 'https://makerworld.com/en/3d-models?categoryId=vehicle' },
  { name: 'Educational',     tabText: 'Educational',      url: 'https://makerworld.com/en/3d-models?categoryId=educational' },
  { name: 'Science',         tabText: 'Science',          url: 'https://makerworld.com/en/3d-models?categoryId=science' },
  { name: 'Architecture',    tabText: 'Architecture',     url: 'https://makerworld.com/en/3d-models?categoryId=architecture' },
];

// ── Main crawl ────────────────────────────────────────────────────────────────
async function runCrawl(selectedCats = [], maxPages = 8) {
  const cats = selectedCats.length > 0
    ? CATEGORIES.filter(c => selectedCats.includes(c.name))
    : CATEGORIES;

  log(`🚀 Bắt đầu crawl`);
  log(`   Đọc categories từ sidebar → navigate từng URL`);

  // Lấy tab
  const tabId = await getMWTab();
  if (!tabId) {
    log('❌ Không có tab. Hãy mở makerworld.com trước!');
    state.running = false;
    return;
  }
  log(`✅ Tab #${tabId}`);

  // Navigate về trang 3D Models để đọc sidebar categories
  await goTo(tabId, 'https://makerworld.com/en/3d-models');
  await sleep(3500);

  // Inject content script
  try {
    await chrome.scripting.executeScript({ target: { tabId }, files: ['content.js'] });
    await sleep(800);
  } catch {}

  // Đọc categories từ sidebar trái của trang
  const catRes = await msg(tabId, { type: 'GET_SIDEBAR_CATS' }, 5000);
  let crawlCats = [];

  if (catRes?.cats?.length > 0) {
    log(`📋 Đọc được ${catRes.cats.length} categories từ sidebar`);
    crawlCats = catRes.cats;
    // Filter nếu user chọn specific cats
    if (selectedCats.length > 0) {
      crawlCats = crawlCats.filter(c =>
        selectedCats.some(s => c.name.toLowerCase().includes(s.toLowerCase()))
      );
    }
  } else {
    // Fallback: dùng danh sách hardcode
    log(`⚠️ Không đọc được sidebar, dùng list mặc định`);
    crawlCats = CATEGORIES.map(c => ({ name: c.name, url: c.url }));
  }

  log(`🗂 Crawl ${crawlCats.length} categories × tối đa ${maxPages} rounds`);

  // ── Crawl từng category ───────────────────────────────────────────────────
  for (const cat of crawlCats) {
    if (!state.running) break;
    state.currentCat = cat.name;
    log(`\n📁 ${cat.name}`);
    log(`   → ${cat.url}`);

    // Navigate đến URL của category
    const loaded = await goTo(tabId, cat.url);
    if (!loaded) { log(`   ❌ Load timeout, skip`); continue; }
    await sleep(3000);

    // Luôn inject lại sau navigation
    try {
      await chrome.scripting.executeScript({ target: { tabId }, files: ['content.js'] });
      await sleep(600);
    } catch {}

    // Reset session store
    await msg(tabId, { type: 'RESET_STORE' }, 3000);

    // Scroll + parse (infinite scroll)
    let prevCount  = 0;
    let stuckCount = 0;

    for (let round = 1; round <= maxPages; round++) {
      if (!state.running) break;
      state.currentPage = round;

      await msg(tabId, { type: 'SCROLL_PAGE', times: 4 }, 8000);
      await sleep(1500);

      const res = await msg(tabId, { type: 'PARSE_ONLY' }, 10000);
      if (!res) { log(`   ⚠️ round${round}: no response`); break; }

      const found = res.found || 0;
      const saved = res.saved || 0;
      state.models += saved;
      state.calls++;

      if (saved > 0) log(`   ✅ round${round}: ${found} cards → +${saved} | tổng: ${state.models}`);
      else           log(`   ↕ round${round}: ${found} loaded`);

      if (found <= prevCount + 2) {
        stuckCount++;
        if (stuckCount >= 2) { log(`   📄 Hết items`); break; }
      } else {
        stuckCount = 0;
        prevCount  = found;
      }

      await sleep(300);
    }
  }



  // Navigate về trang 3D Models chính 1 lần
  await goTo(tabId, 'https://makerworld.com/en/3d-models');
  await sleep(4000);

  // Inject content script
  try {
    await chrome.scripting.executeScript({ target: { tabId }, files: ['content.js'] });
    await sleep(800);
  } catch {}

  // ── Crawl từng category bằng cách click tab ──────────────────────────────
  for (const cat of cats) {
    if (!state.running) break;
    state.currentCat = cat.name;
    log(`\n📁 Click: ${cat.name}`);

    // Click tab category
    const clicked = await msg(tabId, { type: 'CLICK_CATEGORY', text: cat.tabText || cat.name }, 5000);
    if (!clicked?.ok) {
      // Fallback: navigate trực tiếp đến URL
      log(`   ⚠️ Không click được tab, fallback navigate...`);
      const loaded = await goTo(tabId, cat.url);
      if (!loaded) { log(`   ❌ Skip`); continue; }
      await sleep(3000);
      try {
        await chrome.scripting.executeScript({ target: { tabId }, files: ['content.js'] });
        await sleep(800);
      } catch {}
    } else {
      log(`   ✅ Clicked "${cat.name}"`);
      await sleep(2500); // Chờ content render sau khi click
    }

    // Reset session store cho category mới
    await msg(tabId, { type: 'RESET_STORE' }, 3000);

    // Scroll + parse nhiều lần (infinite scroll)
    let prevCount  = 0;
    let stuckCount = 0;

    for (let round = 1; round <= maxPages; round++) {
      if (!state.running) break;
      state.currentPage = round;

      // Scroll xuống để trigger lazy load
      await msg(tabId, { type: 'SCROLL_PAGE', times: 4 }, 8000);
      await sleep(1500);

      // Parse tất cả cards tích lũy được
      const res = await msg(tabId, { type: 'PARSE_ONLY' }, 10000);
      if (!res) { log(`   ⚠️ round${round}: no response`); break; }

      const found = res.found || 0;
      const saved = res.saved || 0;
      state.models += saved;
      state.calls++;

      if (saved > 0) log(`   ✅ round${round}: ${found} cards → +${saved} mới | tổng: ${state.models}`);
      else           log(`   ↕ round${round}: ${found} cards (đã lưu)`);

      // Phát hiện đã hết items (không load thêm)
      if (found <= prevCount + 2) {
        stuckCount++;
        if (stuckCount >= 2) { log(`   📄 Hết items → next tab`); break; }
      } else {
        stuckCount = 0;
        prevCount  = found;
      }

      await sleep(300);
    }
  }



  // Debug: kiểm tra DOM trước
  await injectIfNeeded(tabId);
  await sleep(1000);
  const debug = await msg(tabId, { type: 'DEBUG_DOM' }, 5000);
  if (debug) {
    log(`🔍 DOM check: ${debug.totalLinks} model links | title: "${debug.pageTitle?.substring(0,30)}"`);
    if (debug.sampleHrefs?.length) log(`   Sample: ${debug.sampleHrefs[0]}`);
  } else {
    log(`⚠️ Content script không phản hồi DEBUG`);
  }

  for (const cat of cats) {
    if (!state.running) break;
    state.currentCat = cat.name;
    log(`\n📁 ${cat.name}`);

    // Crawl từng page bằng cách navigate
    let totalThisCat = 0;

    // Navigate đến category một lần
    log(`   → ${cat.url}`);
    const loaded = await goTo(tabId, cat.url);
    if (!loaded) { log(`   ⚠️ Load timeout — skip`); continue; }

    await sleep(3000);

    // Inject content script
    try {
      await chrome.scripting.executeScript({ target: { tabId }, files: ['content.js'] });
      await sleep(600);
    } catch {}

    // Scroll + parse nhiều lần (infinite scroll)
    let prevCount  = 0;
    let stuckCount = 0;

    for (let round = 1; round <= maxPages; round++) {
      if (!state.running) break;
      state.currentPage = round;

      // Scroll xuống
      await msg(tabId, { type: 'SCROLL_PAGE', times: 4 }, 8000);
      await sleep(1500); // Chờ lazy load

      // Parse tất cả cards hiện có
      const res = await msg(tabId, { type: 'PARSE_ONLY' }, 10000);
      if (!res) { log(`   ⚠️ round${round}: no response`); break; }

      const found = res.found || 0;
      const saved = res.saved || 0;
      state.models += saved;
      state.calls++;

      log(`   round${round}: ${found} cards → +${saved} | tổng: ${state.models}`);

      // Kiểm tra có load thêm không
      if (found <= prevCount) {
        stuckCount++;
        if (stuckCount >= 2) {
          log(`   Đã hết items — next category`);
          break;
        }
      } else {
        stuckCount = 0;
        prevCount  = found;
      }

      await sleep(500);
    }


    log(`   📊 ${cat.name} done`);

  }

  state.running = false;
  state.currentCat = '';
  log(`\n🎉 Hoàn thành! ${state.models} models đã lưu`);
}

// ── Messages ──────────────────────────────────────────────────────────────────
chrome.runtime.onMessage.addListener((msg2, sender, sendResponse) => {
  if (msg2.type === 'MODEL_DATA_SAVED') {
    if (!state.running) {
      state.models += msg2.count || 1;
      state.calls++;
      chrome.runtime.sendMessage({ type: 'STATS_UPDATE', state }).catch(() => {});
    }
    sendResponse({ ok: true });
  }
  if (msg2.type === 'GET_STATE')   { sendResponse(state); }
  if (msg2.type === 'START_CRAWL') {
    if (state.running) { sendResponse({ ok: false }); return true; }
    state.running = true;
    state.models = 0; state.calls = 0; state.errors = 0; state.log = [];
    runCrawl(msg2.categories || [], msg2.maxPages || 8);
    sendResponse({ ok: true });
  }
  if (msg2.type === 'STOP_CRAWL') {
    state.running = false;
    log('⏹ Dừng');
    sendResponse({ ok: true });
  }
  if (msg2.type === 'RESET_STORE') {
    sessionStore.clear();
    sendResponse({ ok: true });
  }
  if (msg2.type === 'RESET') {
    state = { running:false, models:0, calls:0, errors:0, log:[], currentCat:'', currentPage:0 };
    sendResponse({ ok: true });
  }
  return true;
});

chrome.alarms.create('keepAlive', { periodInMinutes: 0.4 });
chrome.alarms.onAlarm.addListener(() => {
  if (state.running) console.log(`[MWC] ${state.currentCat} pg${state.currentPage} | saved=${state.models}`);
});
