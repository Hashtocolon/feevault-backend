import { useEffect, useMemo, useState } from 'react';
import { Search, Download, ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from './ui.jsx';
import { downloadCSV } from '../lib/csv.js';

/**
 * Generic table with optional search, single-column filter, pagination, and CSV export.
 *
 * columns: [{ key, label, render?(row), className?, csv?(row), noExport? }]
 * filter:  { key, label, options: string[] }   — exact match on row[key]
 */
export default function DataTable({
  title, subtitle, columns, rows, rowKey = 'id',
  search, filter, exportName, headerExtra, rowClass, pageSize = 20,
}) {
  const [q, setQ] = useState('');
  const [f, setF] = useState('');
  const [page, setPage] = useState(1);

  useEffect(() => {
    setPage(1);
  }, [q, f, rows.length]);

  const visible = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return rows.filter((r) => {
      if (filter && f && r[filter.key] !== f) return false;
      if (!needle) return true;
      return Object.values(r).some((v) => typeof v === 'string' && v.toLowerCase().includes(needle));
    });
  }, [rows, q, f, filter]);

  const totalPages = Math.max(1, Math.ceil(visible.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const startIdx = (safePage - 1) * pageSize;
  const pagedRows = useMemo(
    () => visible.slice(startIdx, startIdx + pageSize),
    [visible, startIdx, pageSize],
  );

  const hasTools = search || filter || exportName || headerExtra;

  return (
    <section className="card">
      {(title || hasTools) && (
        <div className="card-head">
          <div>
            {title && <h3>{title}</h3>}
            {subtitle && <div className="sub">{subtitle}</div>}
          </div>
          <div className="table-tools">
            {headerExtra}
            {search && (
              <div className="input-search">
                <Search size={14} />
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={search} />
              </div>
            )}
            {filter && (
              <select className="select" value={f} onChange={(e) => setF(e.target.value)}>
                <option value="">{filter.label}</option>
                {filter.options.map((o) => <option key={o}>{o}</option>)}
              </select>
            )}
            {exportName && (
              <Button size="sm" icon={Download} onClick={() => downloadCSV(exportName, columns, visible)}>
                CSV
              </Button>
            )}
          </div>
        </div>
      )}
      <div className="table-wrap">
        <table>
          <thead>
            <tr>{columns.map((c) => <th key={c.label}>{c.label}</th>)}</tr>
          </thead>
          <tbody>
            {pagedRows.map((r) => (
              <tr key={r[rowKey]} className={rowClass ? rowClass(r) : ''}>
                {columns.map((c) => (
                  <td key={c.label} className={c.className}>
                    {c.render ? c.render(r) : r[c.key]}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {visible.length === 0 && <div className="table-empty">No records match your search.</div>}
      </div>
      {visible.length > pageSize && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '12px 16px',
            borderTop: '1px solid var(--line)',
            fontSize: 12.5,
          }}
        >
          <span className="muted">
            Showing {startIdx + 1}–{Math.min(startIdx + pageSize, visible.length)} of {visible.length}
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Button
              size="sm"
              icon={ChevronLeft}
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              Prev
            </Button>
            <span className="mono" style={{ padding: '0 6px' }}>
              Page {safePage} / {totalPages}
            </span>
            <Button
              size="sm"
              icon={ChevronRight}
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            >
              Next
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
