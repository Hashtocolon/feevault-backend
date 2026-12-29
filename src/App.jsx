import { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { AppContext } from './context/AppContext.jsx';
import { getSession, signOut } from './lib/auth.js';
import { pageById } from './data/nav.js';

import AuthScreen from './components/AuthScreen.jsx';
import Sidebar from './components/Sidebar.jsx';
import Topbar from './components/Topbar.jsx';
import Modal from './components/Modal.jsx';

import { Dashboard, Live, Dispatch } from './pages/Operations.jsx';
import { Customers, Partners } from './pages/Compliance.jsx';
import { Alerts, Claims } from './pages/Quality.jsx';
import { Finance, Expenses, CustomerPayments } from './pages/Finance.jsx';
import { Dedicated } from './pages/Dedicated.jsx';

const PAGES = {
  dashboard: Dashboard, live: Live, dispatch: Dispatch,
  customers: Customers, partners: Partners, dedicated: Dedicated,
  alerts: Alerts, claims: Claims,
  'customer-payments': CustomerPayments, finance: Finance, expenses: Expenses,
};

// Page is kept in the URL hash (#/alerts) so refresh and back/forward work.
const readHash = () => {
  const id = window.location.hash.replace(/^#\/?/, '');
  return PAGES[id] ? id : 'dashboard';
};

export default function App() {
  const [user, setUser] = useState(getSession);
  const [page, setPage] = useState(readHash);
  const [menuOpen, setMenuOpen] = useState(false);
  const [modal, setModal] = useState(null);
  const [toasts, setToasts] = useState([]);

  useEffect(() => {
    const onHash = () => setPage(readHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    document.title = `${pageById(page)?.label ?? 'Admin'} · Zoopp Control Tower`;
  }, [page]);

  const toast = useCallback((message) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, message }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 2800);
  }, []);

  const go = useCallback((id) => {
    window.location.hash = `/${id}`;
    setPage(id);
    setMenuOpen(false);
    window.scrollTo({ top: 0 });
  }, []);

  const logout = useCallback(() => {
    signOut();
    setUser(null);
    setModal(null);
    toast('Logged out');
  }, [toast]);

  const ctx = useMemo(() => ({
    go,
    toast,
    openForm: (kind) => setModal({ type: 'form', kind }),
    openReview: (subject) => setModal({ type: 'review', subject: `Review · ${subject}` }),
    openDetail: (id) => setModal({ type: 'detail', id }),
    openClaim: (id) => setModal({ type: 'claim', id }),
    closeModal: () => setModal(null),
  }), [go, toast]);

  const Page = PAGES[page];

  return (
    <AppContext.Provider value={ctx}>
      {!user ? (
        <AuthScreen onAuth={(s) => { setUser(s); toast(`Welcome, ${s.name.split(' ')[0]}`); }} />
      ) : (
        <div className="shell">
          <Sidebar page={page} onNavigate={go} open={menuOpen} onLogout={logout} />
          <div className={`scrim ${menuOpen ? 'show' : ''}`} onClick={() => setMenuOpen(false)} />
          <div className="main">
            <Topbar page={page} user={user} onMenu={() => setMenuOpen(true)} onNavigate={go} toast={toast} />
            <main className="content" key={page}>
              <Page />
            </main>
          </div>
          <Modal modal={modal} />
        </div>
      )}

      <div className="toasts" aria-live="polite">
        {toasts.map((t) => (
          <div className="toast" key={t.id}>
            <CheckCircle2 size={16} /> {t.message}
          </div>
        ))}
      </div>
    </AppContext.Provider>
  );
}
