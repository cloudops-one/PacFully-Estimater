import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ClipboardList, IndianRupee, Box, Plus,
  ArrowRight, ChevronRight, CalendarDays
} from 'lucide-react';
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell
} from 'recharts';
import { MetricCard, StatusPill, money } from '../components/CostCard';
import { applyChatUpdates } from '../components/EstimatorChat.jsx';
import { useRegisterEstimatorAssistant } from '../context/EstimatorAssistantContext.jsx';
import { calculateEstimate, extractLayout, getAnalytics, getMasterConfig } from '../services/api';

const INITIAL_ASSISTANT_FORM = {
  quantity: '',
  margin_percent: '',
  components: [],
  layout_extraction: {},
};

const CHART_COLORS = ['#FF5A3A', '#FF7A5C', '#FFB09C', '#FFC352', '#86B9EE', '#A78BFA', '#36A269', '#DCE1E5'];
const currentYearRange = () => {
  const today = new Date();
  const endDate = new Date(today.getTime() - today.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  return { start: `${endDate.slice(0, 4)}-01-01`, end: endDate };
};

const CustomTooltip = ({ active, payload, label }) => {
  if (active && payload?.length) {
    return (
      <div style={{ background: '#fff', border: '1px solid #E5E9EE', borderRadius: 8, padding: '8px 14px', fontSize: 12, boxShadow: '0 4px 12px rgba(0,0,0,0.1)' }}>
        <div style={{ fontWeight: 600, marginBottom: 4 }}>{label}</div>
        <div style={{ color: '#FF5A3A' }}>₹ {payload[0].value}L</div>
      </div>
    );
  }
  return null;
};

export default function Dashboard() {
  const navigate = useNavigate();
  const [assistantForm, setAssistantForm] = useState(INITIAL_ASSISTANT_FORM);
  const [masterRates, setMasterRates] = useState(null);
  const [assistantConfigurationError, setAssistantConfigurationError] = useState('');
  const [, setAssistantCalculation] = useState(null);
  const [analytics, setAnalytics] = useState(null);
  const [analyticsError, setAnalyticsError] = useState('');
  const [analyticsLoading, setAnalyticsLoading] = useState(true);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [initialRange] = useState(currentYearRange);
  const [startDate, setStartDate] = useState(initialRange.start);
  const [endDate, setEndDate] = useState(initialRange.end);
  const activeChart = (analytics?.monthly || []).map(row => ({
    month: row.month,
    value: row.order_value / 100000,
  }));
  const moduleData = (analytics?.modules || []).map((row, index) => ({
    name: row.name,
    value: row.share_percent,
    totalCost: row.total_cost,
    color: CHART_COLORS[index % CHART_COLORS.length],
  }));

  const formatDate = (value) => new Intl.DateTimeFormat('en-GB', {
    day: '2-digit', month: 'short', year: 'numeric',
  }).format(new Date(`${value}T00:00:00`));

  const dateRange = `${formatDate(startDate)} – ${formatDate(endDate)}`;

  useEffect(() => {
    let active = true;
    setAnalyticsLoading(true);
    setAnalyticsError('');
    getAnalytics(startDate, endDate)
      .then(data => {
        if (active) setAnalytics(data);
      })
      .catch(error => {
        if (active) setAnalyticsError(error.message || 'Unable to load dashboard analytics.');
      })
      .finally(() => {
        if (active) setAnalyticsLoading(false);
      });
    return () => { active = false; };
  }, [startDate, endDate]);

  useEffect(() => {
    let active = true;
    getMasterConfig()
      .then(({ rates }) => {
        if (!active) return;
        setMasterRates(rates);
        setAssistantForm(current => ({
          ...current,
          margin_percent: current.margin_percent !== ''
            ? current.margin_percent
            : rates.default_margin_percent ?? '',
        }));
      })
      .catch(error => {
        if (active) setAssistantConfigurationError(error.message || 'Unable to load master configuration.');
      });
    return () => { active = false; };
  }, []);

  const handleAssistantPdf = async file => {
    const extraction = await extractLayout(file);
    const extractedQuantity = Number(extraction.document_fields?.quantity?.normalized_value);
    const existingQuantity = Number(assistantForm.quantity);
    const quantity = Number.isInteger(extractedQuantity) && extractedQuantity > 0
      ? extractedQuantity
      : Number.isInteger(existingQuantity) && existingQuantity > 0 ? existingQuantity : '';
    const nextForm = {
      ...assistantForm,
      quantity,
      margin_percent: assistantForm.margin_percent !== ''
        ? assistantForm.margin_percent
        : masterRates?.default_margin_percent,
      components: extraction.components || [],
      layout_extraction: {
        document_fields: extraction.document_fields || {},
        layout_dimensions: extraction.layout_dimensions || [],
        pages: extraction.pages || [],
        source: extraction.source,
        vision_used: Boolean(extraction.vision_used),
      },
    };
    setAssistantForm(nextForm);
    const report = {
      extraction,
      calculation: null,
      masterRates,
      warning: '',
    };
    const warnings = [];
    if (!masterRates) {
      warnings.push(assistantConfigurationError
        ? 'Master configuration could not be loaded; retry after verifying saved rates.'
        : 'Master configuration is still loading; retry the calculation shortly.');
    }
    if (!nextForm.components.length) {
      warnings.push('No estimate components were identified in the PDF. Add or confirm components before calculating.');
    }
    if (!quantity) {
      warnings.push('Order quantity was not clearly extracted or provided. Set the quantity in chat before relying on an estimate.');
    }
    if (warnings.length) {
      report.warning = warnings.join(' ');
    } else {
      try {
        report.calculation = await calculateEstimate(nextForm);
        setAssistantCalculation(report.calculation);
      } catch (error) {
        report.warning = error.message || 'The PDF was extracted, but the estimate could not be calculated.';
      }
    }
    return report;
  };

  const handleAssistantUpdates = updates => {
    setAssistantForm(current => applyChatUpdates(current, updates));
  };

  useRegisterEstimatorAssistant({
    form: assistantForm,
    inputs: assistantForm,
    masterRates,
    onApplyUpdates: handleAssistantUpdates,
    onCalculation: setAssistantCalculation,
    onUploadPdf: handleAssistantPdf,
  }, [assistantForm, masterRates]);

  return (
    <div className="page-content">
      {/* ── Header ─────────────────────────────────────── */}
      <div className="page-header">
        <div className="page-header-left">
          <span className="eyebrow">Dashboard / Cost Intelligence</span>
          <h1 style={{ marginTop: 4 }}>Cost Intelligence Overview</h1>
          <p>Monitor estimates, costs and key business insights</p>
        </div>
        <div className="page-header-right" style={{ alignItems: 'center', gap: 12 }}>
          <div style={{ position: 'relative' }}>
            <button
              type="button"
              aria-expanded={calendarOpen}
              onClick={() => setCalendarOpen(value => !value)}
              style={{
                border: '1px solid var(--line)', borderRadius: 8,
                padding: '8px 12px', fontSize: 12, color: 'var(--muted)',
                background: 'var(--panel)', display: 'flex', alignItems: 'center', gap: 7,
              }}
            >
              <CalendarDays size={13} color="#6B8DD6" /> {dateRange}
            </button>
            {calendarOpen && (
              <div style={{
                position: 'absolute', right: 0, top: 'calc(100% + 8px)', zIndex: 20,
                width: 260, padding: 14, background: '#fff', border: '1px solid var(--line)',
                borderRadius: 10, boxShadow: 'var(--shadow-lg)',
              }}>
                <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 12 }}>Select date range</div>
                <div style={{ display: 'grid', gap: 10 }}>
                  <label style={{ display: 'grid', gap: 4, fontSize: 11, color: 'var(--muted)' }}>
                    From
                    <input
                      type="date" value={startDate} max={endDate}
                      onChange={event => setStartDate(event.target.value)}
                      style={{ width: '100%', height: 34, border: '1px solid var(--line)', borderRadius: 6, padding: '0 8px', fontSize: 12 }}
                    />
                  </label>
                  <label style={{ display: 'grid', gap: 4, fontSize: 11, color: 'var(--muted)' }}>
                    To
                    <input
                      type="date" value={endDate} min={startDate}
                      onChange={event => setEndDate(event.target.value)}
                      style={{ width: '100%', height: 34, border: '1px solid var(--line)', borderRadius: 6, padding: '0 8px', fontSize: 12 }}
                    />
                  </label>
                </div>
                <button
                  type="button" className="btn btn-primary btn-sm"
                  onClick={() => setCalendarOpen(false)}
                  style={{ width: '100%', justifyContent: 'center', marginTop: 12 }}
                >
                  Apply range
                </button>
              </div>
            )}
          </div>
          <button className="btn btn-primary" onClick={() => navigate('/estimator/new')}>
            <Plus size={15} /> New Estimate
          </button>
        </div>
      </div>

      {/* ── Metrics ─────────────────────────────────────── */}
      <div className="metric-grid">
        <MetricCard
          label="Total Estimates"
          value={analyticsLoading ? '…' : (analytics?.summary.estimate_count ?? 0).toLocaleString('en-IN')}
          detail="In selected date range"
          icon={ClipboardList}
          iconColor="orange"
        />
        <MetricCard
          label="Total Order Value"
          value={money(analytics?.summary.order_value ?? 0)}
          detail="In selected date range"
          icon={IndianRupee}
          iconColor="green"
        />
        <MetricCard
          label="Avg. Cost / Box"
          value={money(analytics?.summary.average_cost_per_box ?? 0)}
          detail="Across selected estimates"
          icon={Box}
          iconColor="blue"
        />
        <MetricCard
          label="Quotations Sent"
          value={(analytics?.summary.sent_quotation_count ?? 0).toLocaleString('en-IN')}
          detail="In selected date range"
          icon={ClipboardList}
          iconColor="purple"
        />
      </div>
      {analyticsError && <div role="alert" style={{ marginBottom: 16, padding: 12, border: '1px solid #FECACA', borderRadius: 8, color: '#B42318', background: '#FEF2F2' }}>{analyticsError}</div>}

      {/* ── Charts row ──────────────────────────────────── */}
      <div className="grid-col-6-4" style={{ marginBottom: 20 }}>
        {/* Bar chart */}
        <div className="panel" style={{ padding: 20 }}>
          <div className="panel-header" style={{ marginBottom: 20 }}>
            <div>
              <div className="panel-title">Monthly Order Value</div>
              <div className="panel-sub">{dateRange} · ₹ Lakhs</div>
            </div>
          </div>
          {activeChart.length ? (
            <ResponsiveContainer width="100%" height={200}>
              <BarChart data={activeChart} barSize={22}>
                <XAxis dataKey="month" axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: '#9CA3AF' }} />
                <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: '#9CA3AF' }} unit="L" />
                <Tooltip content={<CustomTooltip />} cursor={{ fill: 'rgba(255,90,58,0.06)' }} />
                <Bar dataKey="value" fill="#FF5A3A" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          ) : <div className="panel-sub" style={{ padding: 32, textAlign: 'center' }}>No estimates in this date range.</div>}
        </div>

        {/* Pie chart */}
        <div className="panel" style={{ padding: 20 }}>
          <div className="panel-header" style={{ marginBottom: 12 }}>
            <div>
              <div className="panel-title">Cost Distribution by Module</div>
              <div className="panel-sub">Saved estimate costs in the selected date range</div>
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
            <div style={{ position: 'relative', width: 140, height: 140, flexShrink: 0 }}>
              <ResponsiveContainer width={140} height={140}>
                <PieChart>
                  <Pie
                    data={moduleData} cx={65} cy={65}
                    innerRadius={42} outerRadius={65}
                    dataKey="value" paddingAngle={2}
                  >
                    {moduleData.map((entry, i) => (
                      <Cell key={i} fill={entry.color} />
                    ))}
                  </Pie>
                </PieChart>
              </ResponsiveContainer>
              <div style={{
                position: 'absolute', inset: 0,
                display: 'flex', flexDirection: 'column',
                alignItems: 'center', justifyContent: 'center',
                pointerEvents: 'none',
              }}>
                <span style={{ fontFamily: 'Manrope', fontSize: 14, fontWeight: 800 }}>{money(moduleData.reduce((sum, item) => sum + item.totalCost, 0))}</span>
                <span style={{ fontSize: 9, color: '#9CA3AF' }}>Module costs</span>
              </div>
            </div>
            <div style={{ flex: 1 }}>
              {moduleData.map(d => (
                <div key={d.name} style={{ display: 'flex', alignItems: 'center', gap: 7, marginBottom: 5, fontSize: 11 }}>
                  <div style={{ width: 8, height: 8, borderRadius: 2, background: d.color, flexShrink: 0 }} />
                  <span style={{ flex: 1, color: 'var(--muted)' }}>{d.name}</span>
                  <strong style={{ fontFamily: 'Manrope' }}>{d.value}%</strong>
                </div>
              ))}
              {!moduleData.length && <span className="panel-sub">No costing data in this date range.</span>}
            </div>
          </div>
        </div>
      </div>

      {/* ── Recent Estimates + Quick Actions ────────────── */}
      <div className="grid-col-6-4">
        {/* Table */}
        <div className="panel" style={{ padding: 0, overflow: 'hidden' }}>
          <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--line)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div>
              <div className="panel-title">Recent Estimates</div>
              <div className="panel-sub">Latest cost calculations</div>
            </div>
            <button
              className="btn btn-ghost btn-sm"
              onClick={() => navigate('/estimates')}
              style={{ display: 'flex', alignItems: 'center', gap: 4, color: 'var(--orange)' }}
            >
              View all <ChevronRight size={14} />
            </button>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>#</th>
                  <th>Customer</th>
                  <th>Product</th>
                  <th style={{ textAlign: 'right' }}>Order Qty</th>
                  <th style={{ textAlign: 'right' }}>Cost/Box</th>
                  <th>Status</th>
                  <th>Date</th>
                </tr>
              </thead>
              <tbody>
                {(analytics?.recent_estimates || []).map(r => (
                  <tr
                    key={r.id}
                    style={{ cursor: 'pointer' }}
                    onClick={() => navigate(`/estimates/${r.id}`)}
                  >
                    <td style={{ fontFamily: 'Manrope', fontWeight: 700, color: 'var(--orange)', fontSize: 11 }}>{r.estimate_number}</td>
                    <td><strong style={{ fontSize: 12 }}>{r.customer_name}</strong></td>
                    <td style={{ fontSize: 12 }}>{r.job_name}</td>
                    <td style={{ textAlign: 'right', fontFamily: 'Manrope', fontWeight: 600 }}>{r.order_quantity.toLocaleString()}</td>
                    <td style={{ textAlign: 'right', fontFamily: 'Manrope', fontWeight: 700, color: 'var(--ink-2)' }}>{money(r.cost_per_box)}</td>
                    <td><StatusPill status={r.status} /></td>
                    <td style={{ fontSize: 11, color: 'var(--muted-2)' }}>{r.created_at ? new Date(r.created_at).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'}</td>
                  </tr>
                ))}
                {!analyticsLoading && !analytics?.recent_estimates?.length && <tr><td colSpan="7" style={{ textAlign: 'center', padding: 20, color: 'var(--muted)' }}>No estimates in this date range.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>

        {/* Quick Actions */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="panel">
            <div className="panel-title" style={{ marginBottom: 14 }}>Quick Actions</div>
            {[
              { label: 'New Estimate', sub: 'Start a new packaging cost estimate', path: '/estimator/new', primary: true },
              { label: 'Manage Customers', sub: 'View and edit customer records', path: '/customers', primary: false },
              { label: 'View Reports', sub: 'Analytics and cost intelligence', path: '/reports', primary: false },
            ].map(a => (
              <button
                key={a.label}
                onClick={() => navigate(a.path)}
                style={{
                  width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                  padding: '11px 14px', borderRadius: 8, marginBottom: 8,
                  background: a.primary ? 'var(--orange-light)' : 'var(--line-2)',
                  border: `1px solid ${a.primary ? 'var(--orange-border)' : 'transparent'}`,
                  cursor: 'pointer', textAlign: 'left',
                }}
              >
                <div>
                  <div style={{ fontSize: 13, fontWeight: 600, color: a.primary ? 'var(--orange)' : 'var(--ink-2)' }}>{a.label}</div>
                  <div style={{ fontSize: 11, color: 'var(--muted-2)', marginTop: 2 }}>{a.sub}</div>
                </div>
                <ArrowRight size={14} style={{ color: a.primary ? 'var(--orange)' : 'var(--muted-2)', flexShrink: 0 }} />
              </button>
            ))}
          </div>

          {/* Top modules */}
          <div className="panel">
            <div className="panel-title" style={{ marginBottom: 14 }}>Top Cost Drivers</div>
            {moduleData.slice(0, 5).map(d => (
              <div key={d.name} className="cost-driver-row">
                <span className="cost-driver-label">{d.name}</span>
                <div className="bar-track" aria-hidden="true">
                  <div className="bar-fill" style={{ width: `${d.value}%`, background: d.color }} />
                </div>
                <span className="cost-driver-value">{money(d.totalCost)}</span>
              </div>
            ))}
            {!moduleData.length && <div className="panel-sub">No cost data in this date range.</div>}
          </div>
        </div>
      </div>
    </div>
  );
}
