'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';

export default function Navbar() {
  const pathname = usePathname();
  const [q, setQ] = useState('');

  const onKeyDown = (e) => {
    if (e.key === 'Enter' && q.trim()) {
      window.location.href = `/models?q=${encodeURIComponent(q.trim())}`;
    }
  };

  return (
    <nav className="nav">
      {/* Logo */}
      <Link href="/" className="nav-logo">
        <div className="nav-logo-box">
          <svg width="15" height="15" viewBox="0 0 15 15" fill="white">
            <path d="M1 1.5h3L7.5 8 11 1.5H14V13.5h-2.5V6L7.5 11.5 4 6v7.5H1V1.5z"/>
          </svg>
        </div>
        MakerWorld
      </Link>

      {/* Nav links — LEFT, ngay sau logo */}
      <Link href="/" className={`nav-link${pathname === '/' ? ' on' : ''}`}>Home</Link>
      <Link href="/models" className={`nav-link${pathname.startsWith('/models') ? ' on' : ''}`}>Models</Link>

      {/* Search */}
      <div className="nav-search">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
        </svg>
        <input
          type="text"
          placeholder="Search models, users, collections, and posts"
          value={q}
          onChange={e => setQ(e.target.value)}
          onKeyDown={onKeyDown}
        />
        <span className="nav-search-emoji">🙂</span>
      </div>

      {/* Right — globe icon */}
      <div className="nav-right">
        <button className="nav-globe" aria-label="Language">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
            <circle cx="12" cy="12" r="10"/>
            <line x1="2" y1="12" x2="22" y2="12"/>
            <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>
          </svg>
        </button>
      </div>
    </nav>
  );
}
