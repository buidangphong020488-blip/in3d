'use client';
import { useRouter } from 'next/navigation';
import ModelCard from '../../components/ModelCard';

const SORTS = [
  { v:'trending',   l:'🔥 Trending' },
  { v:'latest',     l:'🆕 Latest' },
  { v:'downloaded', l:'⬇️ Most Downloaded' },
  { v:'liked',      l:'❤️ Most Liked' },
  { v:'printed',    l:'🖨️ Most Printed' },
];

export default function ModelsClient({ categories, models, total, pages, currentPage, activeCategoryId, activeSort, searchQuery }) {
  const router = useRouter();

  const nav = (p) => {
    const merged = {
      cat: activeCategoryId||'', sort: activeSort,
      q: searchQuery||'', page: 1, ...p
    };
    const qs = Object.entries(merged).filter(([,v])=>v!==''&&v!=null).map(([k,v])=>`${k}=${encodeURIComponent(v)}`).join('&');
    router.push(`/models${qs?'?'+qs:''}`);
  };

  const activeCat = categories.find(c=>String(c.id)===String(activeCategoryId));

  return (
    <div className="models-layout">

      {/* ── Sidebar ── */}
      <aside className="sidebar">
        <div className="sidebar-sec">
          <div className="sidebar-head">Categories</div>

          <button
            className={`sidebar-item${!activeCategoryId?' on':''}`}
            onClick={() => nav({cat:'',page:1})}
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/>
              <rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/>
            </svg>
            All Models
            <span className="sidebar-cnt">{total.toLocaleString()}</span>
          </button>

          {categories.map(cat => (
            <button
              key={cat.id}
              className={`sidebar-item${String(cat.id)===String(activeCategoryId)?' on':''}`}
              onClick={() => nav({cat:cat.id,page:1})}
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>
              </svg>
              {cat.name}
              {Number(cat.model_count)>0 && <span className="sidebar-cnt">{Number(cat.model_count).toLocaleString()}</span>}
            </button>
          ))}
        </div>
      </aside>

      {/* ── Main ── */}
      <div className="models-main">
        {/* Topbar */}
        <div className="models-topbar">
          <h1 className="models-h1">
            {activeCat ? activeCat.name : '3D Models'}
            <span className="models-cnt">{total.toLocaleString()} models</span>
          </h1>

          <div className="m-search">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#bbb" strokeWidth="2" strokeLinecap="round">
              <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
            </svg>
            <input type="text" placeholder="Search..." defaultValue={searchQuery}
              onKeyDown={e=>{ if(e.key==='Enter') nav({q:e.target.value,page:1}); }} />
          </div>

          <select className="m-sort" value={activeSort} onChange={e=>nav({sort:e.target.value,page:1})}>
            {SORTS.map(s=><option key={s.v} value={s.v}>{s.l}</option>)}
          </select>
        </div>

        {/* Grid */}
        {models.length===0 ? (
          <div className="model-grid">
            <div className="empty">
              <div className="empty-icon">🔍</div>
              <div className="empty-title">{searchQuery?`No results for "${searchQuery}"`:'No models found'}</div>
              {!searchQuery && <>
                <div className="empty-sub">Run the crawler to populate data</div>
                <div className="empty-code">node scripts/crawl.js --limit 100 --headful</div>
              </>}
            </div>
          </div>
        ) : (
          <>
            <div className="model-grid">
              {models.map(m=><ModelCard key={m.id} model={m}/>)}
            </div>

            {pages>1 && (
              <div className="pagination">
                <button className="pg-btn" onClick={()=>nav({page:currentPage-1})} disabled={currentPage<=1}>‹</button>
                {buildPages(currentPage,Math.min(pages,50)).map((p,i)=>
                  p==='…'
                    ? <span key={`e${i}`} style={{padding:'0 4px',color:'#ccc',fontSize:14}}>…</span>
                    : <button key={p} className={`pg-btn${p===currentPage?' on':''}`} onClick={()=>nav({page:p})}>{p}</button>
                )}
                <button className="pg-btn" onClick={()=>nav({page:currentPage+1})} disabled={currentPage>=pages}>›</button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function buildPages(cur, total) {
  const d=2; const r=[];
  for(let i=Math.max(1,cur-d);i<=Math.min(total,cur+d);i++) r.push(i);
  if(r[0]>2) r.unshift('…');
  if(r[0]>1) r.unshift(1);
  if(r[r.length-1]<total-1) r.push('…');
  if(r[r.length-1]<total) r.push(total);
  return r;
}
