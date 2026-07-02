'use client';
import { useState } from 'react';
import Link from 'next/link';
import ModelCard from '../../../components/ModelCard';

function fmt(n) {
  if(!n) return '0'; n=Number(n);
  if(n>=1e6) return (n/1e6).toFixed(1).replace('.0','')+'M';
  if(n>=1000) return (n/1000).toFixed(1).replace('.0','')+'k';
  return String(n);
}

const PTABS = ['All','P2S','P1S','X1E','P1P','X2D','X1','H2C','H2D','A2L'];

export default function ModelDetailClient({ model, images, printProfiles, related }) {
  const [selImg, setSelImg]   = useState(0);
  const [pTab, setPTab]       = useState('All');
  const [showAll, setShowAll] = useState(false);
  const [liked, setLiked]     = useState(false);
  const [boosted, setBoosted] = useState(false);
  const [showDl, setShowDl]   = useState(false);

  // URL gốc trên MakerWorld
  const mwId  = model.makerworld_id || model.id;
  const mwUrl = `https://makerworld.com/en/models/${mwId}`;

  // Link download trực tiếp (yêu cầu đăng nhập MakerWorld)
  // Dùng API download của MakerWorld — browser tự tải file
  const dlUrl3mf = `https://makerworld.com/api/v1/design-biz/${mwId}/downloadDesign?type=3mf`;
  const dlUrlStl = `https://makerworld.com/api/v1/design-biz/${mwId}/downloadDesign?type=stl`;
  const dlUrlAll = `https://makerworld.com/api/v1/design-biz/${mwId}/downloadDesign`;

  const filtered = pTab==='All' ? printProfiles : printProfiles.filter(p=>p.printer_type===pTab);
  const visible  = showAll ? filtered : filtered.slice(0,4);

  // Lọc ra images hợp lệ (phải là URL http/https)
  const validImages = (images || []).filter(img => {
    const u = img?.url || img;
    return typeof u === 'string' && (u.startsWith('http://') || u.startsWith('https://'));
  });
  // Fallback: dùng thumbnail_url nếu không có images
  const displayImages = validImages.length > 0
    ? validImages
    : (model.thumbnail_url ? [{ url: model.thumbnail_url }] : []);

  const cats   = (model.category_path||'').split('>').map(s=>s.trim()).filter(Boolean);
  const init   = model.designer_name?.[0]?.toUpperCase() || '?';
  const relDate = model.released_at ? new Date(model.released_at).toISOString().split('T')[0] : null;

  return (
    <div className="detail-wrap">

      {/* ── Header ── */}
      <div className="detail-hd">
        <div className="detail-hd-l">
          <h1 className="detail-title">{model.title||'Untitled'}</h1>
          <div className="detail-designer">
            {model.designer_avatar_url
              ? <img className="detail-ava" src={model.designer_avatar_url} alt={model.designer_name} onError={e=>e.currentTarget.style.display='none'}/>
              : <div className="detail-ava-ph">{init}</div>
            }
            <span className="detail-dname">{model.designer_name||'Unknown'}</span>
            <button className="btn-follow">Follow</button>
          </div>
        </div>

        <div className="detail-hd-r">
          {cats.length>0 && (
            <div className="breadcrumb">
              {cats.map((c,i)=>(
                <span key={i} style={{display:'flex',alignItems:'center',gap:4}}>
                  {i>0&&<span className="bc-sep">›</span>}
                  <span className="bc-link">{c}</span>
                </span>
              ))}
            </div>
          )}
          <button className="detail-act-btn">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
            </svg>
            IP Report
          </button>
          <button className="detail-act-btn" style={{padding:'5px 8px'}}>⋮</button>
        </div>
      </div>

      {/* ── Body ── */}
      <div className="detail-body">

        {/* Left: Images */}
        <div style={{minWidth:0}}>
          <div className="detail-main-img">
            {displayImages[selImg]
              ? <img
                  src={displayImages[selImg].url || displayImages[selImg]}
                  alt={model.title}
                  onError={e => { e.currentTarget.style.display='none'; }}
                />
              : <div style={{width:'100%',height:'100%',display:'flex',alignItems:'center',
                  justifyContent:'center',fontSize:72,color:'#ccc'}}>🖨️</div>
            }
          </div>

          {displayImages.length > 1 && (
            <div className="detail-thumbs">
              {displayImages.map((img, i) => (
                <div key={i} className={`detail-thumb${i===selImg?' sel':''}`} onClick={()=>setSelImg(i)}>
                  <img
                    src={img.url || img}
                    alt={`view ${i}`}
                    onError={e => e.currentTarget.parentElement.style.display='none'}
                  />
                </div>
              ))}
            </div>
          )}

          {model.description&&(
            <div className="detail-desc">
              <div className="detail-desc-h">Description</div>
              <div className="detail-desc-t">{model.description}</div>
            </div>
          )}
        </div>

        {/* Right: Print Profiles */}
        <div>
          <div className="print-box">
            <div className="print-box-hd">
              Print Profile{printProfiles.length>0?` (${printProfiles.length})`:''}
            </div>

            {/* Printer tabs */}
            <div className="printer-tabs">
              <button className="printer-tabs-arrow">‹</button>
              {PTABS.map(t=>(
                <button key={t} className={`printer-tab${pTab===t?' on':''}`} onClick={()=>setPTab(t)}>{t}</button>
              ))}
              <button className="printer-tabs-arrow">›</button>
            </div>

            {/* List */}
            <div className="profile-list">
              {visible.length===0
                ? <div style={{padding:'20px',textAlign:'center',fontSize:13,color:'#bbb'}}>No print profiles</div>
                : visible.map((p,i)=>(
                  <div key={i} className="profile-item">
                    {p.thumbnail_url
                      ? <img className="profile-thumb" src={p.thumbnail_url} alt={p.name} onError={e=>e.currentTarget.style.opacity=0}/>
                      : <div className="profile-thumb-ph"/>
                    }
                    <div className="profile-info">
                      <div className="profile-name">{p.name||`Profile ${i+1}`}</div>
                      <div className="profile-meta">
                        {p.is_designer_profile&&<span className="profile-badge">Designer</span>}
                        {p.print_time_mins>0&&(
                          <span className="profile-mi">
                            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
                            {p.print_time_mins} min
                          </span>
                        )}
                        <span className="profile-mi">
                          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="2" y="3" width="20" height="14" rx="2"/></svg>
                          {p.plate_count||1} plate
                        </span>
                        {Number(p.rating)>0&&(
                          <span className="profile-rating">⭐ {Number(p.rating).toFixed(1)}<span className="profile-rc">({p.rating_count||0})</span></span>
                        )}
                      </div>
                    </div>
                  </div>
                ))
              }
              {filtered.length>4&&(
                <div className="see-more" onClick={()=>setShowAll(!showAll)}>
                  {showAll?'Show less ∧':'Click to see more ∨'}
                </div>
              )}
            </div>

            {/* Bambu button */}
            <div className="bambu-btn">
              <a
                href={mwUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="bambu-main"
              >
                Open in Bambu Studio
              </a>

              <button
                className="bambu-arrow"
                onClick={() => setShowDl(v => !v)}
                title="Download options"
              >∨</button>

              {showDl && (
                <>
                  <div style={{position:'fixed',inset:0,zIndex:998}} onClick={() => setShowDl(false)}/>
                  <div className="bambu-dropdown">

                    {/* Tải 3MF trực tiếp */}
                    <a
                      href={dlUrl3mf}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="bambu-dl-item"
                      onClick={() => setShowDl(false)}
                    >
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#2563eb" strokeWidth="2">
                        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                        <polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>
                      </svg>
                      <div>
                        <div style={{fontWeight:600}}>Tải file 3MF</div>
                        <div style={{fontSize:11,color:'#888'}}>Dùng với Bambu Studio</div>
                      </div>
                    </a>

                    {/* Tải STL */}
                    <a
                      href={dlUrlStl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="bambu-dl-item"
                      onClick={() => setShowDl(false)}
                    >
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#7c3aed" strokeWidth="2">
                        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                        <polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>
                      </svg>
                      <div>
                        <div style={{fontWeight:600}}>Tải file STL</div>
                        <div style={{fontSize:11,color:'#888'}}>Dùng với slicer khác</div>
                      </div>
                    </a>

                    {/* Tải tất cả */}
                    <a
                      href={dlUrlAll}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="bambu-dl-item"
                      onClick={() => setShowDl(false)}
                    >
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#059669" strokeWidth="2">
                        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                        <polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>
                      </svg>
                      <div>
                        <div style={{fontWeight:600}}>Tải tất cả file</div>
                        <div style={{fontSize:11,color:'#888'}}>3MF + STL + project</div>
                      </div>
                    </a>

                    <div style={{padding:'8px 16px',fontSize:11,color:'#aaa',borderTop:'1px solid #f3f4f6',textAlign:'center'}}>
                      ⚠️ Cần đăng nhập MakerWorld
                    </div>
                  </div>
                </>
              )}

            </div>


            {/* Action bar */}
            <div className="action-bar">
              <button className="btn-boost" onClick={()=>setBoosted(!boosted)} style={boosted?{background:'#f5f3ff'}:{}}>
                <svg width="13" height="13" viewBox="0 0 24 24" fill={boosted?'#7c3aed':'none'} stroke="#7c3aed" strokeWidth="2">
                  <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>
                </svg>
                Boost
              </button>
              <button className="btn-s" onClick={()=>setLiked(!liked)} style={liked?{borderColor:'#ef4444',color:'#ef4444'}:{}}>
                <svg width="13" height="13" viewBox="0 0 24 24" fill={liked?'#ef4444':'none'} stroke={liked?'#ef4444':'currentColor'} strokeWidth="2">
                  <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>
                </svg>
                {fmt((model.like_count||0)+(liked?1:0))}
              </button>
              <button className="btn-s">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/>
                </svg>
                {fmt(model.make_count)}
              </button>
              <button className="btn-s">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
                </svg>
                {fmt(model.comment_count)}
              </button>
              <button className="btn-share">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/>
                  <line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/>
                  <line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/>
                </svg>
              </button>
            </div>

            {/* Bottom stats */}
            <div className="bottom-stats">
              {model.boost_count>0&&(
                <span className="bstat">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#7c3aed" strokeWidth="2"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>
                  {fmt(model.boost_count)}
                </span>
              )}
              {model.download_count>0&&(
                <span className="bstat">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
                  {fmt(model.download_count)}
                </span>
              )}
              {model.print_count>0&&(
                <span className="bstat">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg>
                  {fmt(model.print_count)}
                </span>
              )}
              {relDate&&<span className="bstat bstat-rel">Released {relDate}</span>}
            </div>
          </div>
        </div>
      </div>

      {/* Related */}
      {related.length>0&&(
        <div className="related">
          <div className="related-h">More Models</div>
          <div className="model-grid">
            {related.map(m=><ModelCard key={m.id} model={m}/>)}
          </div>
        </div>
      )}
    </div>
  );
}
