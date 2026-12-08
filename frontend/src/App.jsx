import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Routes, Route, Navigate, Outlet, useLocation, useNavigate, useParams } from 'react-router-dom';
import { AlertCircle, ArrowLeft, Building2, CalendarDays, FileText, Mail, MapPin, Package, Phone, RefreshCw, UserRound } from 'lucide-react';
import { StatusPill, money } from './components/CostCard.jsx';
import EstimatorChat from './components/EstimatorChat.jsx';
import { clearFormulaAccess, getCustomer, getEstimate } from './services/api.js';
import { EstimatorAssistantProvider, useEstimatorAssistant } from './context/EstimatorAssistantContext.jsx';

// Auth
import { AuthProvider, useAuth, PUBLIC_ACCESS } from './context/AuthContext.jsx';

// Layout
import Sidebar from './components/Sidebar.jsx';
import Navbar  from './components/Navbar.jsx';

// Public pages
import Home  from './pages/Home.jsx';
import Login from './pages/Login.jsx';

// App pages
import Dashboard     from './pages/Dashboard.jsx';
import CostEstimator from './pages/CostEstimator.jsx';
import Estimates     from './pages/Estimates.jsx';
import Customers     from './pages/Customers.jsx';
import Reports       from './pages/Reports.jsx';
import MasterConfig  from './pages/MasterConfig.jsx';
import Quotations    from './pages/Quotations.jsx';
import Proforma      from './pages/Proforma.jsx';
import Settings      from './pages/Settings.jsx';
import Users         from './pages/Users.jsx';
import AuditLog      from './pages/AuditLog.jsx';
import FormulaConfig from './pages/FormulaConfig.jsx';

// ── Protected route wrapper ──────────────────────────────────
// Redirects to /login if user is not authenticated.
function RequireAuth({ children }) {
  const { isLoggedIn } = useAuth();
  const location       = useLocation();

  if (!isLoggedIn) {
    // Preserve the URL they tried to visit so we can redirect after login
    return <Navigate to="/login" state={{ from: location }} replace />;
  }
  return children;
}

function AdministratorOnly({ children }) {
  const { user } = useAuth();
  if (PUBLIC_ACCESS && user?.role !== 'Administrator') {
    return <Navigate to="/dashboard" replace />;
  }
  return children;
}

// ── Public layout (no sidebar) ───────────────────────────────
function PublicLayout({ children }) {
  return <>{children}</>;
}

// ── App layout (sidebar + topbar) — only for authenticated users
function AppLayout() {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const activeAssistant = useEstimatorAssistant();
  const assistantProps = activeAssistant?.props || {};

  return (
    <div className="app-shell">
      <Sidebar open={mobileNavOpen} onClose={() => setMobileNavOpen(false)} />
      {mobileNavOpen && (
        <button
          className="sidebar-backdrop"
          type="button"
          aria-label="Close navigation menu"
          onClick={() => setMobileNavOpen(false)}
        />
      )}
      <div className="main-content">
        <Navbar onMenuClick={() => setMobileNavOpen(value => !value)} />
        <Outlet />
      </div>
      <EstimatorChat
        {...assistantProps}
        form={assistantProps.form || {}}
        inputs={assistantProps.inputs || {}}
        onApplyUpdates={assistantProps.onApplyUpdates || (() => {})}
        onCalculation={assistantProps.onCalculation || (() => {})}
      />
    </div>
  );
}

// ── Convenience wrapper: protected + app layout ──────────────
function AppPage() {
  return (
    <RequireAuth>
      <AppLayout />
    </RequireAuth>
  );
}

const SNAPSHOT_GROUPS = [
  { title: 'Order', keys: ['quantity', 'margin_percent'] },
  { title: 'Base Material', keys: ['kappa_material', 'kappa_thickness_mm', 'kappa_gsm_at_1mm', 'kappa_sheet_length_mm', 'kappa_sheet_width_mm', 'kappa_ups', 'kappa_wastage_percent', 'kappa_master_rate', 'kappa_override_rate'] },
  { title: 'Wrapper', keys: ['wrapper_gsm', 'wrapper_ups', 'wrapper_sheet_length_mm', 'wrapper_sheet_width_mm', 'wrapper_wastage_percent', 'wrapper_make_ready_sheets', 'wrapper_master_rate', 'wrapper_override_rate'] },
  { title: 'Printing', keys: ['print_sheet_size', 'print_master_rate', 'print_additional_rate', 'print_override_rate'] },
  { title: 'Lamination', keys: ['lamination_type', 'lamination_sheet_length_in', 'lamination_sheet_width_in', 'lam_master_rate', 'lam_override_rate'] },
  { title: 'Glue', keys: ['glue_lines'] },
  { title: 'Punching', keys: ['punching_material', 'punching_machine_rate_per_hour', 'punching_speed', 'punching_setup_hours'] },
  { title: 'Embellishments', keys: ['embellishment_type', 'embellishment_area_sq_in', 'embellishment_rate_per_sq_in', 'embellishment_setup', 'embellishment_minimum'] },
  { title: 'Accessories', keys: ['accessories'] },
  { title: 'Conversion and EB', keys: ['conversion_machine_rate', 'conversion_machine_hours', 'conversion_labour_rate', 'conversion_labour_hours', 'conversion_setup', 'eb_method', 'eb_value'] },
];

function snapshotLabel(key) {
  if (key.endsWith('_sheet_length_mm')) return 'Sheet Length (in)';
  if (key.endsWith('_sheet_width_mm')) return 'Sheet Width (in)';
  return key.replaceAll('_', ' ').replace(/\b\w/g, letter => letter.toUpperCase());
}

function snapshotValue(key, value) {
  if (value === null || value === undefined || value === '') return 'Not set';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'number') {
    if (key.endsWith('_sheet_length_mm') || key.endsWith('_sheet_width_mm')) return `${(value / 25.4).toFixed(2)} in`;
    if (key.includes('percent')) return `${value}%`;
    if (key.includes('rate') || key.includes('cost') || key.includes('setup') || key === 'eb_value') return money(value);
    return value.toLocaleString();
  }
  return String(value);
}

function SnapshotGroup({ title, keys, snapshot }) {
  const fields = keys.filter(key => Object.hasOwn(snapshot, key));
  if (!fields.length) return null;
  return (
    <section className="panel" style={{ marginBottom: 0 }}>
      <h3 className="panel-title" style={{ marginBottom: 12 }}>{title}</h3>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '12px 20px' }}>
        {fields.map(key => (
          <div key={key} style={{ minWidth: 0 }}>
            <div className="form-label">{snapshotLabel(key)}</div>
            {Array.isArray(snapshot[key]) ? (
              <div style={{ display: 'grid', gap: 6, marginTop: 5 }}>
                {snapshot[key].map((item, index) => (
                  <div key={`${key}-${index}`} style={{ borderTop: '1px solid var(--line-2)', paddingTop: 6, fontSize: 12 }}>
                    {Object.entries(item).map(([itemKey, itemValue]) => (
                      <div key={itemKey} style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                        <span style={{ color: 'var(--muted)' }}>{snapshotLabel(itemKey)}</span>
                        <strong style={{ textAlign: 'right' }}>{snapshotValue(itemKey, itemValue)}</strong>
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            ) : <strong style={{ display: 'block', marginTop: 4, fontSize: 13, overflowWrap: 'anywhere' }}>{snapshotValue(key, snapshot[key])}</strong>}
          </div>
        ))}
      </div>
    </section>
  );
}

function EstimateDetail() {
  const { id } = useParams();
  const [estimate, setEstimate] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setEstimate(await getEstimate(id));
    } catch (err) {
      setEstimate(null);
      setError(err.message || 'Unable to load this estimate');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { load(); }, [load, reloadKey]);

  if (loading) return <div className="page-content"><div className="panel">Loading estimate details...</div></div>;
  if (error) return (
    <div className="page-content">
      <div className="warn-banner"><AlertCircle size={15} /><span>{error}</span></div>
      <button className="btn btn-secondary" style={{ marginTop: 12 }} onClick={() => setReloadKey(key => key + 1)}><RefreshCw size={14} /> Retry</button>
    </div>
  );

  const snapshot = estimate.input_snapshot || {};
  const formatTimestamp = value => value ? new Date(value).toLocaleString() : '—';

  return (
    <div className="page-content">
      <div className="page-header">
        <div className="page-header-left">
          <span className="eyebrow">Estimates › Detail</span>
          <h1 style={{ marginTop: 4 }}>{estimate.estimate_number}</h1>
          <p>{estimate.customer_name} · {estimate.job_name}</p>
        </div>
        <div className="page-header-right" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <StatusPill status={estimate.status} />
          <button className="btn btn-secondary btn-sm" onClick={() => setReloadKey(key => key + 1)} title="Refresh estimate"><RefreshCw size={14} /></button>
          <button className="btn btn-secondary btn-sm" onClick={() => window.history.back()}><ArrowLeft size={14} /> Back</button>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 12, marginBottom: 16 }}>
        {[
          ['Order Quantity', Number(estimate.order_quantity || 0).toLocaleString()],
          ['Manufacturing Cost', money(estimate.total_manufacturing_cost)],
          ['Cost per Box', money(estimate.cost_per_box)],
          ['Margin', `${Number(estimate.margin_percent || 0).toFixed(2)}%`],
          ['Selling Price / Box', money(estimate.selling_price_per_box)],
          ['Order Value', money(estimate.order_value)],
        ].map(([label, value]) => (
          <div className="panel" key={label} style={{ padding: 16 }}>
            <div className="form-label">{label}</div>
            <strong style={{ display: 'block', marginTop: 6, fontFamily: 'Manrope', fontSize: 17 }}>{value}</strong>
          </div>
        ))}
      </div>

      <section className="panel" style={{ padding: 0, overflow: 'hidden', marginBottom: 16 }}>
        <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--line)' }}>
          <h2 className="panel-title">Module Cost Breakdown</h2>
          <p className="panel-sub">Saved calculation lines and their calculation traces</p>
        </div>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Module</th><th style={{ textAlign: 'right' }}>Total Cost</th><th style={{ textAlign: 'right' }}>Cost / Box</th><th style={{ textAlign: 'right' }}>Weightage</th><th>Status</th><th>Calculation Trace</th></tr></thead>
            <tbody>
              {(estimate.cost_lines || []).map(line => (
                <tr key={line.module}>
                  <td><strong>{line.module}</strong></td>
                  <td style={{ textAlign: 'right' }}>{money(line.total_cost)}</td>
                  <td style={{ textAlign: 'right' }}>{money(line.cost_per_box)}</td>
                  <td style={{ textAlign: 'right' }}>{Number(line.weightage_percent || 0).toFixed(1)}%</td>
                  <td><StatusPill status={line.status || 'OK'} /></td>
                  <td>
                    {line.trace?.length ? <details>
                      <summary style={{ cursor: 'pointer', color: 'var(--orange)', fontSize: 12 }}>View trace</summary>
                      <div style={{ minWidth: 230, paddingTop: 8 }}>
                        {line.trace.map((item, index) => (
                          <div key={`${line.module}-${index}`} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: 11, padding: '3px 0' }}>
                            <span style={{ color: 'var(--muted)' }}>{item.label}</span><strong style={{ textAlign: 'right' }}>{item.value}</strong>
                          </div>
                        ))}
                        {line.component_lines?.length > 0 && (
                          <div style={{ marginTop: 10, borderTop: '1px solid var(--line-2)', paddingTop: 8 }}>
                            <strong style={{ fontSize: 11 }}>Component + Material Cost Lines</strong>
                            {line.component_lines.map((componentLine, index) => (
                              <div key={`${componentLine.component_label}-${componentLine.process}-${index}`} style={{ display: 'grid', gridTemplateColumns: 'minmax(150px, 1.5fr) 1fr auto auto', gap: 10, padding: '5px 0', fontSize: 10 }}>
                                <span>{componentLine.component_label}</span>
                                <span style={{ color: 'var(--muted)' }}>{componentLine.process}</span>
                                <strong>{money(componentLine.total_cost)}</strong>
                                <span>{Number(componentLine.weightage_percent || 0).toFixed(1)}%</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </details> : '—'}
                  </td>
                </tr>
              ))}
              {!estimate.cost_lines?.length && <tr><td colSpan={6} style={{ textAlign: 'center', padding: 24, color: 'var(--muted)' }}>No module cost lines were saved with this estimate.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      <section style={{ marginBottom: 16 }}>
        <h2 style={{ fontSize: 16, marginBottom: 10 }}>Input Snapshot</h2>
        <div style={{ display: 'grid', gap: 12 }}>
          {SNAPSHOT_GROUPS.map(group => <SnapshotGroup key={group.title} {...group} snapshot={snapshot} />)}
        </div>
      </section>

      <section className="panel">
        <h2 className="panel-title" style={{ marginBottom: 12 }}>Document History</h2>
        {(estimate.quotations || []).length ? (
          <div style={{ display: 'grid', gap: 8 }}>
            {estimate.quotations.map(quotation => (
              <div key={quotation.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, borderTop: '1px solid var(--line-2)', paddingTop: 8, fontSize: 12 }}>
                <div><strong>{quotation.quotation_number}</strong><span style={{ marginLeft: 8, color: 'var(--muted)' }}>{quotation.doc_type}</span></div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><StatusPill status={quotation.status} /><strong>{money(quotation.grand_total)}</strong><span style={{ color: 'var(--muted-2)' }}>{formatTimestamp(quotation.created_at)}</span></div>
              </div>
            ))}
          </div>
        ) : <p style={{ fontSize: 12, color: 'var(--muted)' }}>No quotations or proforma invoices are linked to this estimate yet.</p>}
        <div style={{ marginTop: 12, fontSize: 11, color: 'var(--muted-2)' }}>
          Created {formatTimestamp(estimate.created_at)}{estimate.finalized_at ? ` · Finalized ${formatTimestamp(estimate.finalized_at)}` : ''}
        </div>
      </section>
    </div>
  );
}

function CustomerDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [customer, setCustomer] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setCustomer(await getCustomer(id));
    } catch (err) {
      setCustomer(null);
      setError(err.message || 'Unable to load this customer');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { load(); }, [load, reloadKey]);

  if (loading) return <div className="page-content"><div className="panel">Loading customer details...</div></div>;
  if (error) return (
    <div className="page-content">
      <div className="warn-banner"><AlertCircle size={15} /><span>{error}</span></div>
      <button className="btn btn-secondary" style={{ marginTop: 12 }} onClick={() => setReloadKey(key => key + 1)}>
        <RefreshCw size={14} /> Retry
      </button>
      <button className="btn btn-secondary" style={{ margin: '12px 0 0 8px' }} onClick={() => navigate('/customers')}>
        <ArrowLeft size={14} /> Customers
      </button>
    </div>
  );

  const estimates = customer.estimates || [];
  const orderValue = estimates.reduce((total, estimate) => total + Number(estimate.order_value || 0), 0);
  const totalQuantity = estimates.reduce((total, estimate) => total + Number(estimate.order_quantity || 0), 0);
  const formatDate = value => value ? new Date(value).toLocaleDateString() : '—';

  return (
    <div className="page-content">
      <div className="page-header">
        <div className="page-header-left">
          <span className="eyebrow">Customers › Profile</span>
          <h1 style={{ marginTop: 4 }}>{customer.name}</h1>
          <p>Customer details, orders, products, and document history</p>
        </div>
        <div className="page-header-right">
          <button className="btn btn-secondary" onClick={() => setReloadKey(key => key + 1)} title="Refresh customer">
            <RefreshCw size={14} />
          </button>
          <button className="btn btn-secondary" onClick={() => navigate('/customers')}>
            <ArrowLeft size={14} /> Back to Customers
          </button>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 12, marginBottom: 16 }}>
        {[
          ['Orders / Estimates', estimates.length.toLocaleString()],
          ['Total Order Quantity', totalQuantity.toLocaleString()],
          ['Total Order Value', money(orderValue)],
        ].map(([label, value]) => (
          <div className="panel" key={label} style={{ padding: 16 }}>
            <div className="form-label">{label}</div>
            <strong style={{ display: 'block', marginTop: 6, fontFamily: 'Manrope', fontSize: 17 }}>{value}</strong>
          </div>
        ))}
      </div>

      <section className="panel" style={{ marginBottom: 16 }}>
        <h2 className="panel-title" style={{ marginBottom: 14 }}>Customer Information</h2>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 14 }}>
          {[
            [Building2, 'Company', customer.name],
            [UserRound, 'Contact person', customer.contact],
            [Mail, 'Email', customer.email],
            [Phone, 'Phone', customer.phone],
            [MapPin, 'Location', [customer.city, customer.state].filter(Boolean).join(', ')],
            [FileText, 'GST number', customer.gst_number],
            [Building2, 'Address', customer.address],
            [CalendarDays, 'Customer since', formatDate(customer.created_at)],
          ].map(([Icon, label, value]) => (
            <div key={label} style={{ minWidth: 0 }}>
              <div className="form-label" style={{ display: 'flex', alignItems: 'center', gap: 5 }}><Icon size={12} />{label}</div>
              <div style={{ marginTop: 4, fontSize: 13, overflowWrap: 'anywhere' }}>{value || '—'}</div>
            </div>
          ))}
        </div>
      </section>

      <section className="panel" style={{ padding: 0, overflow: 'hidden' }}>
        <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--line)' }}>
          <h2 className="panel-title">Order & Product History</h2>
          <p className="panel-sub">All estimates, product specifications, and related quotations or proforma invoices</p>
        </div>
        {estimates.length ? (
          <div style={{ display: 'grid', gap: 0 }}>
            {estimates.map(estimate => {
              const snapshot = estimate.input_snapshot || {};
              const components = Array.isArray(snapshot.components) ? snapshot.components : [];
              return (
                <article key={estimate.id} style={{ padding: '16px 20px', borderBottom: '1px solid var(--line)' }}>
                  <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
                    <div style={{ minWidth: 180 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <strong style={{ fontSize: 14 }}>{estimate.job_name || 'Packaging order'}</strong>
                        <StatusPill status={estimate.status} />
                      </div>
                      <div style={{ marginTop: 5, fontSize: 12, color: 'var(--muted)' }}>
                        {estimate.estimate_number} · Created {formatDate(estimate.created_at)}
                      </div>
                    </div>
                    <button className="btn btn-secondary btn-sm" onClick={() => navigate(`/estimates/${estimate.id}`)}>
                      View estimate
                    </button>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(145px, 1fr))', gap: 12, marginTop: 14 }}>
                    {[
                      ['Order quantity', Number(estimate.order_quantity || 0).toLocaleString()],
                      ['Cost per box', money(estimate.cost_per_box)],
                      ['Selling price / box', money(estimate.selling_price_per_box)],
                      ['Order value', money(estimate.order_value)],
                    ].map(([label, value]) => (
                      <div key={label}>
                        <div className="form-label">{label}</div>
                        <strong style={{ display: 'block', marginTop: 3, fontSize: 13 }}>{value}</strong>
                      </div>
                    ))}
                  </div>

                  <details style={{ marginTop: 12 }}>
                    <summary style={{ cursor: 'pointer', color: 'var(--orange)', fontSize: 12, fontWeight: 600 }}>
                      <Package size={13} style={{ verticalAlign: 'middle', marginRight: 5 }} />
                      Product details & document history
                    </summary>
                    <div style={{ display: 'grid', gap: 14, padding: '12px 0 0 18px' }}>
                      <div>
                        <strong style={{ fontSize: 12 }}>Products / components</strong>
                        {components.length ? (
                          <div style={{ display: 'grid', gap: 7, marginTop: 7 }}>
                            {components.map((component, index) => {
                              const processes = Object.entries(component.processes || {})
                                .filter(([, enabled]) => enabled === true)
                                .map(([name]) => name.replaceAll('_', ' '));
                              return (
                                <div key={`${component.component_name || 'component'}-${index}`} style={{ fontSize: 12, borderTop: '1px solid var(--line-2)', paddingTop: 7 }}>
                                  <strong>{component.component_name || `Component ${index + 1}`}</strong>
                                  {component.material && <span style={{ color: 'var(--muted)' }}> · {component.material}</span>}
                                  {processes.length > 0 && <div style={{ marginTop: 3, color: 'var(--muted)' }}>Processes: {processes.join(', ')}</div>}
                                </div>
                              );
                            })}
                          </div>
                        ) : (
                          <div style={{ marginTop: 5, fontSize: 12, color: 'var(--muted)' }}>
                            Product specification is available in the estimate details.
                          </div>
                        )}
                      </div>
                      <div>
                        <strong style={{ fontSize: 12 }}>Quotation / proforma history</strong>
                        {estimate.documents?.length ? (
                          <div style={{ display: 'grid', gap: 7, marginTop: 7 }}>
                            {estimate.documents.map(document => (
                              <div key={document.id} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, fontSize: 12 }}>
                                <FileText size={13} style={{ color: 'var(--muted)' }} />
                                <strong>{document.number}</strong>
                                <span style={{ color: 'var(--muted)' }}>{document.type} · {formatDate(document.created_at)}</span>
                                <StatusPill status={document.status} />
                                <strong style={{ marginLeft: 'auto' }}>{money(document.order_value)}</strong>
                              </div>
                            ))}
                          </div>
                        ) : <div style={{ marginTop: 5, fontSize: 12, color: 'var(--muted)' }}>No quotation or proforma has been created for this order.</div>}
                        {estimate.finalized_at && (
                          <div style={{ marginTop: 8, fontSize: 11, color: 'var(--muted-2)' }}>Estimate finalized {formatDate(estimate.finalized_at)}</div>
                        )}
                      </div>
                    </div>
                  </details>
                </article>
              );
            })}
          </div>
        ) : (
          <div style={{ textAlign: 'center', padding: 36, color: 'var(--muted-2)', fontSize: 13 }}>
            No estimates or product history are linked to this customer yet.
          </div>
        )}
      </section>
    </div>
  );
}

// ── Root App ─────────────────────────────────────────────────
// AuthProvider wraps everything so Login can call login() and
// protected routes can call isLoggedIn — both need BrowserRouter
// context from main.jsx.
export default function App() {
  const location = useLocation();
  const previousPath = useRef(location.pathname);

  useEffect(() => {
    const blurNumberInputOnWheel = event => {
      const input = event.target;
      if (input instanceof HTMLInputElement && input.type === 'number' && input === document.activeElement) {
        input.blur();
      }
    };

    document.addEventListener('wheel', blurNumberInputOnWheel, true);
    return () => document.removeEventListener('wheel', blurNumberInputOnWheel, true);
  }, []);

  useEffect(() => {
    if (previousPath.current === '/formulas' && location.pathname !== '/formulas') {
      clearFormulaAccess();
    }
    previousPath.current = location.pathname;
  }, [location.pathname]);

  return (
    <AuthProvider>
      <EstimatorAssistantProvider>
      <Routes>
        {/* ── Public ── */}
        <Route path="/" element={PUBLIC_ACCESS ? <Navigate to="/dashboard" replace /> : <PublicLayout><Home /></PublicLayout>} />
        <Route path="/login" element={PUBLIC_ACCESS ? <Navigate to="/dashboard" replace /> : <PublicLayout><Login /></PublicLayout>} />

        {/* ── Protected app pages ── */}
        <Route element={<AppPage />}>
          <Route path="/dashboard"     element={<Dashboard />} />
          <Route path="/estimator/*"   element={<CostEstimator />} />
          <Route path="/estimates"     element={<Estimates />} />
          <Route path="/estimates/:id" element={<EstimateDetail />} />
          <Route path="/customers"     element={<Customers />} />
          <Route path="/customers/:id" element={<CustomerDetail />} />
          <Route path="/reports"       element={<Reports />} />
          <Route path="/master-config" element={<MasterConfig />} />
          <Route path="/quotations"    element={<Quotations />} />
          <Route path="/proforma"      element={<Proforma />} />
          <Route path="/settings"      element={<AdministratorOnly><Settings /></AdministratorOnly>} />
          <Route path="/users"         element={<AdministratorOnly><Users /></AdministratorOnly>} />
          <Route path="/audit-log"     element={<AdministratorOnly><AuditLog /></AdministratorOnly>} />
          <Route path="/formulas"      element={<FormulaConfig />} />
        </Route>

        {/* ── Catch-all ── */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      </EstimatorAssistantProvider>
    </AuthProvider>
  );
}
