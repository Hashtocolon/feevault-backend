import { LogOut } from 'lucide-react';
import { NAV } from '../data/nav.js';

export default function Sidebar({ page, onNavigate, open, onLogout }) {
  return (
    <aside className={`sidebar ${open ? 'open' : ''}`}>
      <div className="sidebar-brand">
        <div className="brand-mark">Z</div>
        <div>
          <div className="brand-name">ZOOPP Admin</div>
          <div className="brand-sub">Control tower · P01</div>
        </div>
      </div>

      <nav className="sidebar-scroll">
        {NAV.map((g) => (
          <div className="nav-group" key={g.group}>
            <div className="nav-group-label">{g.group}</div>
            {g.items.map(({ id, label, icon: Icon, count }) => (
              <button
                key={id}
                className={`nav-item ${page === id ? 'active' : ''}`}
                onClick={() => onNavigate(id)}
              >
                <Icon size={17} strokeWidth={2} />
                {label}
                {count != null && <span className="nav-count">{count}</span>}
              </button>
            ))}
          </div>
        ))}
      </nav>

      <div className="sidebar-foot">
        <div className="sys-status"><span className="pulse" /> System operational</div>
        <div className="phase-note">
          <b>ZOOPP LIVE NETWORK</b><br />
          Customer + Driver Sync<br />
          Real-time APIs connected
        </div>
        <button className="side-logout" onClick={onLogout}>
          <LogOut size={15} /> Log out
        </button>
      </div>
    </aside>
  );
}
