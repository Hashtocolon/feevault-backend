import { useState } from 'react';
import { Info, TrendingUp } from 'lucide-react';

export function Button({ variant, size, icon: Icon, children, className = '', ...rest }) {
  const cls = ['btn', variant && `btn-${variant}`, size && `btn-${size}`, className].filter(Boolean).join(' ');
  return (
    <button className={cls} {...rest}>
      {Icon && <Icon size={14} strokeWidth={2.2} />}
      {children}
    </button>
  );
}

export const Badge = ({ tone, plain, children }) => (
  <span className={`badge ${tone || ''} ${plain ? 'plain' : ''}`}>{children}</span>
);

export function Temp({ value, state = 'ok' }) {
  return <span className={`temp ${state}`}>{value}</span>;
}

export function PageHeader({ eyebrow, title, description, children }) {
  return (
    <div className="page-head">
      <div>
        <div className="eyebrow">{eyebrow}</div>
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {children && <div className="head-actions">{children}</div>}
    </div>
  );
}

export function Card({ title, subtitle, actions, footer, children, pad = true, className = '' }) {
  return (
    <section className={`card ${className}`}>
      {(title || actions) && (
        <div className="card-head">
          <div>
            {title && <h3>{title}</h3>}
            {subtitle && <div className="sub">{subtitle}</div>}
          </div>
          {actions}
        </div>
      )}
      {pad ? <div className="card-body">{children}</div> : children}
      {footer && (
        <div className="card-foot">
          <Info size={14} />
          <span>{footer}</span>
        </div>
      )}
    </section>
  );
}

export function Progress({ value, tone }) {
  return (
    <div className={`progress ${tone || ''}`}>
      <span style={{ width: `${Math.min(100, value)}%` }} />
    </div>
  );
}

export function StatCard({ label, value, sub, trend, icon: Icon, tone, progress }) {
  return (
    <div className="card stat">
      <div className="stat-top">
        <span className="stat-label">{label}</span>
        {Icon && (
          <span className={`stat-icon ${tone ? `tone-${tone}` : ''}`}>
            <Icon size={16} />
          </span>
        )}
      </div>
      <div className="stat-value">{value}</div>
      {trend && (
        <div className="stat-sub up">
          <TrendingUp size={13} /> {trend}
        </div>
      )}
      {sub && <div className="stat-sub">{sub}</div>}
      {progress != null && <Progress value={progress} tone="accent" />}
    </div>
  );
}

export const Stats = ({ items }) => (
  <div className="grid stats">
    {items.map((s) => <StatCard key={s.label} {...s} />)}
  </div>
);

export function KV({ label, children }) {
  return (
    <div className="kv">
      <span>{label}</span>
      <b>{children}</b>
    </div>
  );
}

export function Note({ children }) {
  return (
    <div className="note">
      <Info size={14} />
      <span>{children}</span>
    </div>
  );
}

// Tabs: items = [{ id, label, count }]; children(activeId) render-prop
export function Tabs({ items, children }) {
  const [active, setActive] = useState(items[0].id);
  return (
    <>
      <div className="tabs" role="tablist">
        {items.map((t) => (
          <button
            key={t.id}
            role="tab"
            className={`tab ${active === t.id ? 'active' : ''}`}
            onClick={() => setActive(t.id)}
          >
            {t.label}
            {t.count != null && <span className="n">{t.count}</span>}
          </button>
        ))}
      </div>
      {children(active)}
    </>
  );
}

export function FormField({ field, defaultValue }) {
  const { label, type, placeholder, options, full } = field;
  let control;
  if (type === 'select') {
    control = (
      <select defaultValue={defaultValue}>
        {options.map((o) => <option key={o}>{o}</option>)}
      </select>
    );
  } else if (type === 'textarea') {
    control = <textarea placeholder={placeholder} defaultValue={defaultValue} />;
  } else {
    control = <input type={type} placeholder={placeholder} defaultValue={defaultValue} />;
  }
  return (
    <div className={`field ${full ? 'full' : ''}`}>
      <label>{label}</label>
      {control}
    </div>
  );
}
