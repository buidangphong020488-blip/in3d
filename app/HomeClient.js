'use client';
import { useRouter } from 'next/navigation';
import ModelCard from '../components/ModelCard';

const TABS = [
  { name:'For You', slug:'for-you' },
  { name:'Trending', slug:'trending' },
  { name:'World Cup', slug:'world-cup', icon:'🌍' },
  { name:'Household', slug:'household' },
  { name:'Toys & Games', slug:'toys-games' },
  { name:'Tools', slug:'tools' },
  { name:'Hobby & DIY', slug:'hobby-diy' },
  { name:'3D Printer', slug:'3d-printer' },
  { name:'Art', slug:'art' },
  { name:'Miniatures', slug:'miniatures' },
  { name:'Props & Cosplays', slug:'props-cosplays' },
  { name:'Fashion', slug:'fashion' },
  { name:'Generative 3D Model', slug:'generative-3d-model' },
];

export default function HomeClient({ models, activeTab, total, pages, currentPage, isDemo }) {
  const router = useRouter();
  const go = (slug) => router.push(`/?tab=${slug}&page=1`);
  const pg  = (p)    => router.push(`/?tab=${activeTab}&page=${p}`);

  return (
    <>
      {/* ── Filter Tabs ── */}
      <div className="tabs-bar">
        <div className="tabs-inner">
          {TABS.map(t => (
            <button
              key={t.slug}
              className={`tab${activeTab === t.slug ? ' on' : ''}`}
              onClick={() => go(t.slug)}
            >
              {t.icon && <span style={{fontSize:13}}>{t.icon}</span>}
              {t.name}
            </button>
          ))}
        </div>
      </div>

      {/* ── Grid ── */}
      <div className="home-wrap">
        {isDemo && (
          <div className="demo-banner">
            ⚠️ Đang hiển thị dữ liệu demo. Chạy crawler để có dữ liệu thực:&nbsp;
            <code>node scripts/crawl.js --limit 100 --headful</code>
          </div>
        )}

        {models.length === 0 ? (
          <div className="model-grid">
            <div className="empty">
              <div className="empty-icon">🖨️</div>
              <div className="empty-title">No models found</div>
              <div className="empty-sub">Run the crawler to populate data</div>
              <div className="empty-code">node scripts/crawl.js --limit 100 --headful</div>
            </div>
          </div>
        ) : (
          <>
            <div className="model-grid">
              {models.map(m => <ModelCard key={m.id} model={m} />)}
            </div>

            {pages > 1 && (
              <div className="pagination">
                <button className="pg-btn" onClick={() => pg(currentPage-1)} disabled={currentPage<=1}>‹</button>
                {buildPages(currentPage, pages).map((p,i) =>
                  p === '…'
                    ? <span key={`e${i}`} style={{padding:'0 4px',color:'#ccc',fontSize:14}}>…</span>
                    : <button key={p} className={`pg-btn${p===currentPage?' on':''}`} onClick={()=>pg(p)}>{p}</button>
                )}
                <button className="pg-btn" onClick={() => pg(currentPage+1)} disabled={currentPage>=pages}>›</button>
              </div>
            )}

            {!isDemo && (
              <p style={{textAlign:'center',marginTop:12,fontSize:12,color:'#ccc'}}>
                {total.toLocaleString()} models total
              </p>
            )}
          </>
        )}
      </div>
    </>
  );
}

function buildPages(cur, total) {
  const max = Math.min(total, 50);
  const d = 2; const r = [];
  for (let i=Math.max(1,cur-d); i<=Math.min(max,cur+d); i++) r.push(i);
  if (r[0]>2) r.unshift('…');
  if (r[0]>1) r.unshift(1);
  if (r[r.length-1]<max-1) r.push('…');
  if (r[r.length-1]<max) r.push(max);
  return r;
}
