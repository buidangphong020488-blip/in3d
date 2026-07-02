import Link from 'next/link';

function fmt(n) {
  if (!n) return '0';
  n = Number(n);
  if (n >= 1000000) return (n/1000000).toFixed(1).replace('.0','') + 'M';
  if (n >= 1000) return (n/1000).toFixed(1).replace('.0','') + 'k';
  return String(n);
}

export default function ModelCard({ model }) {
  const { id, title, thumbnail_url, has_mw_badge, download_count, like_count, designer_name, designer_avatar_url, is_verified } = model;
  const init = designer_name ? designer_name[0].toUpperCase() : '?';

  return (
    <Link href={`/models/${id}`} className="card" prefetch={false}>

      {/* Image */}
      <div className="card-img">
        {thumbnail_url ? (
          <img src={thumbnail_url} alt={title || ''} loading="lazy"
            onError={e => { e.currentTarget.style.display='none'; }} />
        ) : (
          <div className="card-img-ph">🖨️</div>
        )}
        {has_mw_badge && (
          <div className="card-mw-badge">
            <svg width="13" height="13" viewBox="0 0 13 13" fill="white">
              <path d="M.5 1h2.8L6.5 6.8 9.7 1H12.5V12H10V5.5L6.5 10.2 3 5.5V12H.5V1z"/>
            </svg>
          </div>
        )}
      </div>

      {/* Body */}
      <div className="card-body">
        {/* Title */}
        <div className="card-title">{title || 'Untitled'}</div>

        {/* Designer */}
        <div className="card-designer">
          {designer_avatar_url
            ? <img className="card-avatar" src={designer_avatar_url} alt={designer_name} onError={e => e.currentTarget.style.display='none'} />
            : <div className="card-avatar-ph">{init}</div>
          }
          <span className="card-dname">{designer_name || 'Unknown'}</span>
          {is_verified && <span className="card-dot" />}
        </div>

        {/* Stats */}
        <div className="card-stats">
          <span className="card-stat">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
              <polyline points="7 10 12 15 17 10"/>
              <line x1="12" y1="15" x2="12" y2="3"/>
            </svg>
            {fmt(download_count)}
          </span>
          <span className="card-stat">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>
            </svg>
            {fmt(like_count)}
          </span>
        </div>
      </div>
    </Link>
  );
}
