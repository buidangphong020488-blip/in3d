// popup.js

const CATS = [
  'Trending','Newest','Household','Toys & Games','Tools',
  'Hobby & DIY','3D Printer','Art','Miniatures',
  'Props & Cosplay','Fashion','Vehicles','Educational',
  'Science','Architecture',
];

let selectedCats = [];
let pollTimer = null;

// ── Category buttons ───────────────────────────────────────────────────────────
const catsEl = document.getElementById('cats');
CATS.forEach(name => {
  const btn = document.createElement('button');
  btn.className = 'cat-btn';
  btn.textContent = name;
  btn.onclick = () => {
    const idx = selectedCats.indexOf(name);
    if (idx === -1) { selectedCats.push(name); btn.classList.add('sel'); }
    else            { selectedCats.splice(idx, 1); btn.classList.remove('sel'); }
  };
  catsEl.appendChild(btn);
});

// ── Check receiver ─────────────────────────────────────────────────────────────
async function checkServer() {
  try {
    const r = await fetch('http://localhost:3014/health', { signal: AbortSignal.timeout(2000) });
    if (r.ok) {
      const data = await r.json().catch(() => ({}));
      document.getElementById('serverDot').className = 'server-dot ok';
      document.getElementById('serverTxt').textContent = `✅ Receiver running — DB: ${data.totalInDB || 0} models`;
      return true;
    }
  } catch {}
  document.getElementById('serverDot').className = 'server-dot err';
  document.getElementById('serverTxt').textContent = '❌ Chưa chạy — mở terminal: node scripts/receiver.js';
  return false;
}

// ── Update UI from state ───────────────────────────────────────────────────────
function updateUI(s) {
  if (!s) return;

  document.getElementById('statModels').textContent = s.models || 0;
  document.getElementById('statCalls').textContent  = s.calls  || 0;
  document.getElementById('statErrors').textContent = s.errors || 0;

  const dot = document.getElementById('runDot');
  const txt = document.getElementById('runTxt');

  if (s.running) {
    dot.className = 'status-dot on';
    txt.textContent = `${s.currentCat || '...'} — page ${s.currentPage || 0}`;
    document.getElementById('btnStart').style.display = 'none';
    document.getElementById('btnStop').style.display  = '';
  } else {
    dot.className = 'status-dot';
    txt.textContent = s.models > 0 ? `Done — ${s.models} models saved` : 'Sẵn sàng crawl';
    document.getElementById('btnStart').style.display = '';
    document.getElementById('btnStop').style.display  = 'none';
  }

  // Log
  if (s.log?.length > 0) {
    const box = document.getElementById('logBox');
    box.innerHTML = s.log.map(l => {
      const cls = l.includes('✅') || l.includes('🎉') ? 'ok'
                : l.includes('❌') || l.includes('⚠️') ? 'err'
                : l.includes('📁') || l.includes('🚀') ? 'info' : '';
      return `<div class="log-entry ${cls}">${l}</div>`;
    }).join('');
  }
}

// ── Poll stats every second ────────────────────────────────────────────────────
function startPoll() {
  pollTimer = setInterval(() => {
    chrome.runtime.sendMessage({ type: 'GET_STATE' }, s => {
      if (chrome.runtime.lastError) return;
      updateUI(s);
    });
    checkServer();
  }, 1500);
}

// ── Buttons ────────────────────────────────────────────────────────────────────
document.getElementById('btnStart').onclick = async () => {
  const ok = await checkServer();
  if (!ok) {
    alert('❌ Receiver server chưa chạy!\n\nMở terminal mới và chạy:\nnode scripts/receiver.js\n\nSau đó thử lại.');
    return;
  }

  const maxPages = parseInt(document.getElementById('maxPages')?.value || '10');

  chrome.runtime.sendMessage({
    type: 'START_CRAWL',
    categories: selectedCats,
    maxPages,
  }, res => {
    if (res?.ok) {
      document.getElementById('btnStart').style.display = 'none';
      document.getElementById('btnStop').style.display  = '';
      document.getElementById('runDot').className = 'status-dot on';
      document.getElementById('runTxt').textContent = 'Starting...';
    }
  });
};

document.getElementById('btnStop').onclick = () => {
  chrome.runtime.sendMessage({ type: 'STOP_CRAWL' }, () => {
    document.getElementById('btnStart').style.display = '';
    document.getElementById('btnStop').style.display  = 'none';
    document.getElementById('runDot').className = 'status-dot';
    document.getElementById('runTxt').textContent = 'Stopped';
  });
};

document.getElementById('btnReset').onclick = () => {
  chrome.runtime.sendMessage({ type: 'RESET' });
  document.getElementById('statModels').textContent = '0';
  document.getElementById('statCalls').textContent  = '0';
  document.getElementById('statErrors').textContent = '0';
  document.getElementById('logBox').innerHTML = '<div class="log-entry info">Reset ✓</div>';
};

// ── Init ───────────────────────────────────────────────────────────────────────
checkServer();
startPoll();
// Get initial state
chrome.runtime.sendMessage({ type: 'GET_STATE' }, s => {
  if (s) updateUI(s);
});
