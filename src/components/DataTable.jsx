import { useMemo, useState } from 'react';
import { Search, Download } from 'lucide-react';
import { Button } from './ui.jsx';
import { downloadCSV } from '../lib/csv.js';

/**
 * Generic table with optional search, single-column filter and CSV export.
 *
 * columns: [{ key, label, render?(row), className?, csv?(row), noExport? }]
 * filter:  { key, label, options: string[] }   — exact match on row[key]
 */
export default function DataTable({
  title, subtitle, columns, rows, rowKey = 'id',
  search, filter, exportName, headerExtra, rowClass,
}) {
  const [q, setQ] = useState('');
  const [f, setF] = useState('');

  const visible = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return rows.filter((r) => {
      if (filter && f && r[filter.key] !== f) return false;
      if (!needle) return true;
      return Object.values(r).some((v) => typeof v === 'string' && v.toLowerCase().includes(needle));
    });
  }, [rows, q, f, filter]);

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
            {visible.map((r) => (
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
    </section>
  );
}
