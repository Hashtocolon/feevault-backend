import { useEffect, useMemo, useRef, useState } from 'react';
import { Menu, Search, Bell, ChevronRight, CornerDownLeft } from 'lucide-react';
import { ALL_PAGES, pageById } from '../data/nav.js';
import { initials } from '../lib/auth.js';
import { adminApi } from '../lib/api.js';

// Quick-jump search: type to filter modules, Enter / click to open. Ctrl/⌘+K focuses.
function QuickSearch({ onNavigate }) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [hl, setHl] = useState(0);
  const ref = useRef(null);

  const results = useMemo(() => {
    const n = q.trim().toLowerCase();
    return ALL_PAGES.filter((p) => !n || p.label.toLowerCase().includes(n) || p.group.toLowerCase().includes(n)).slice(0, 7);
  }, [q]);

  useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        ref.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const pick = (id) => {
    onNavigate(id);
    setQ('');
    setOpen(false);
    ref.current?.blur();
  };

  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setHl((h) => Math.min(h + 1, results.length - 1)); }
    if (e.key === 'ArrowUp') { e.preventDefault(); setHl((h) => Math.max(h - 1, 0)); }
    if (e.key === 'Enter' && results[hl]) pick(results[hl].id);
    if (e.key === 'Escape') ref.current?.blur();
  };

  return (
    <div className="topbar-search">
      <Search size={15} />
      <input
        ref={ref}
        value={q}
        placeholder="Jump to module…"
        onChange={(e) => { setQ(e.target.value); setHl(0); }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 120)}
        onKeyDown={onKeyDown}
      />
      {!open && <span className="kbd">Ctrl K</span>}
      {open && (
        <div className="search-results">
          {results.length === 0 && <div className="empty">No modules match “{q}”.</div>}
          {results.map((p, i) => (
            <button key={p.id} className={i === hl ? 'hl' : ''} onMouseDown={() => pick(p.id)} onMouseEnter={() => setHl(i)}>
              <p.icon size={15} />
              {p.label}
              {i === hl && <CornerDownLeft size={13} style={{ marginLeft: 'auto', opacity: 0.5 }} />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export default function Topbar({ page, user, onMenu, onNavigate, toast }) {
  const current = pageById(page);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifs, setNotifs] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    let active = true;
    const loadNotifs = async () => {
      try {
        const res = await adminApi.notifications();
        if (!active) return;
        setNotifs(res?.notifications || []);
        setUnreadCount(res?.unreadCount || 0);
      } catch {
        // Ignore transient network errors
      }
    };
    loadNotifs();
    const timer = setInterval(loadNotifs, 15000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  return (
    <header className="topbar">
      <button className="icon-btn menu-btn" onClick={onMenu} aria-label="Open menu">
        <Menu size={18} />
      </button>
      <div className="crumbs">
        <span className="crumb-root">Control tower</span>
        <ChevronRight size={14} className="crumb-root" />
        <b>{current?.label}</b>
      </div>
      <QuickSearch onNavigate={onNavigate} />
      <div style={{ position: 'relative' }}>
        <button
          className="icon-btn"
          onClick={() => setNotifOpen((o) => !o)}
          aria-label="Notifications"
        >
          <Bell size={17} />
          {unreadCount > 0 && <span className="dot" />}
        </button>
        {notifOpen && (
          <div
            style={{
              position: 'absolute',
              right: 0,
              top: 44,
              width: 320,
              maxHeight: 380,
              overflowY: 'auto',
              background: 'var(--surface)',
              border: '1px solid var(--line-strong)',
              borderRadius: 14,
              boxShadow: 'var(--shadow-lg)',
              zIndex: 900,
              padding: 10,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '4px 6px 8px', borderBottom: '1px solid var(--line)' }}>
              <b style={{ fontSize: 13, color: 'var(--ink)' }}>Control Tower Alerts ({unreadCount})</b>
              <button
                style={{ fontSize: 11, color: 'var(--accent-ink)', background: 'none', border: 'none', cursor: 'pointer', fontWeight: 700 }}
                onClick={() => { setNotifOpen(false); toast('Alerts refreshed'); }}
              >
                Close
              </button>
            </div>
            {notifs.length === 0 ? (
              <div style={{ padding: 18, textAlign: 'center', fontSize: 12.5, color: 'var(--muted)' }}>
                All clear — no pending alerts.
              </div>
            ) : (
              notifs.map((n) => (
                <button
                  key={n.id}
                  onClick={() => {
                    setNotifOpen(false);
                    if (n.page) onNavigate(n.page);
                  }}
                  style={{
                    display: 'block',
                    width: '100%',
                    textAlign: 'left',
                    background: 'transparent',
                    border: 'none',
                    borderBottom: '1px solid var(--line)',
                    padding: '9px 8px',
                    cursor: 'pointer',
                    borderRadius: 8,
                  }}
                >
                  <div style={{ fontSize: 12.5, fontWeight: 700, color: n.tone === 'red' ? '#f43f5e' : 'var(--ink)' }}>
                    {n.title}
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 2 }}>
                    {n.message}
                  </div>
                </button>
              ))
            )}
          </div>
        )}
      </div>
      <div className="user-chip">
        <div className="avatar">{initials(user.name)}</div>
        <div className="user-meta">
          <b>{user.name}</b>
          <span>{user.email}</span>
        </div>
      </div>
    </header>
  );
}
