import React, { useEffect, useState } from 'react';
import { Download, TrendingUp, Users, BarChart3, Activity } from 'lucide-react';
import {
  BarChart, Bar, LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell, CartesianGrid
} from 'recharts';
import { MetricCard } from '../components/CostCard';
import { downloadCsv } from '../services/downloadCsv.js';
import { getAnalytics } from '../services/api';

const CHART_COLORS = ['#FF5A3A', '#FF7A5C', '#FFB09C', '#FFC352', '#86B9EE', '#A78BFA', '#36A269', '#DCE1E5'];

const TABS = ['Summary', 'Cost Analysis', 'Customer Analysis', 'Module Analysis', 'Trend Analysis'];

const CustomTooltip = ({ active, payload, label }) => {
  if (active && payload?.length) {
    return (
      <div style={{ background: '#fff', border: '1px solid #E5E9EE', borderRadius: 8, padding: '8px 14px', fontSize: 12, boxShadow: '0 4px 12px rgba(0,0,0,0.1)' }}>
        <div style={{ fontWeight: 600, marginBottom: 4 }}>{label}</div>
        {payload.map((p, i) => (
          <div key={i} style={{ color: p.color }}>
            {p.name === 'value' ? `₹ ${p.value}L` : `${p.value} estimates`}
          </div>
        ))}
      </div>
    );
  }
  return null;
};

function reportExportRows(analytics, activeTab) {
  const summary = analytics?.summary || {};
  const rows = [
    ['Summary', 'Total Estimates', summary.estimate_count ?? 0, 'estimates'],
    ['Summary', 'Total Order Value', summary.order_value ?? 0, 'INR'],
    ['Summary', 'Average Cost per Box', summary.average_cost_per_box ?? 0, 'INR'],
    ['Summary', 'Accepted Quotations', summary.accepted_quotation_count ?? 0, 'quotations'],
    ...(analytics?.monthly || []).flatMap(row => [
      ['Trend Analysis', `${row.month} Order Value`, row.order_value, 'INR'],
      ['Trend Analysis', `${row.month} Estimates`, row.estimate_count, 'estimates'],
    ]),
    ...(analytics?.modules || []).map(row => ['Cost Analysis', `${row.name} Total Cost`, row.total_cost, 'INR']),
    ...(analytics?.modules || []).map(row => ['Module Analysis', `${row.name} Share`, row.share_percent, 'percent']),
    ...(analytics?.top_customers || []).map(row => ['Customer Analysis', `${row.name} Order Value`, row.order_value, 'INR']),
    ...(analytics?.top_customers || []).map(row => ['Customer Analysis', `${row.name} Share`, row.share_percent, 'percent']),
  ];
  return activeTab === 'Summary' ? rows : rows.filter(row => row[0] === activeTab);
}

export default function Reports() {
  const [activeTab, setActiveTab] = useState('Summary');
  const today = new Date();
  const currentDate = new Date(today.getTime() - today.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const [startDate, setStartDate] = useState(`${currentDate.slice(0, 4)}-01-01`);
  const [endDate, setEndDate] = useState(currentDate);
  const [analytics, setAnalytics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const monthlyData = (analytics?.monthly || []).map(row => ({
    month: row.month,
    value: row.order_value / 100000,
    estimates: row.estimate_count,
  }));
  const modules = (analytics?.modules || []).map((row, index) => ({
    name: row.name,
    value: row.share_percent,
    totalCost: row.total_cost,
    color: CHART_COLORS[index % CHART_COLORS.length],
  }));
  const customers = (analytics?.top_customers || []).map((row, index) => ({
    name: row.name,
    value: row.share_percent,
    orderValue: row.order_value,
    color: CHART_COLORS[index % CHART_COLORS.length],
  }));
  const dateFormat = { day: '2-digit', month: 'short', year: 'numeric' };
  const dateRange = `${new Date(`${startDate}T00:00:00`).toLocaleDateString('en-GB', dateFormat)} – ${new Date(`${endDate}T00:00:00`).toLocaleDateString('en-GB', dateFormat)}`;

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    getAnalytics(startDate, endDate)
      .then(data => {
        if (active) setAnalytics(data);
      })
      .catch(requestError => {
        if (active) setError(requestError.message || 'Unable to load reports.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [startDate, endDate]);

  return (
    <div className="page-content">
      {/* Header */}
      <div className="page-header">
        <div className="page-header-left">
          <span className="eyebrow">Reports & Analytics</span>
          <h1 style={{ marginTop: 4 }}>Reports & Analytics</h1>
          <p>Business insights and detailed reports</p>
        </div>
        <div className="page-header-right">
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, border: '1px solid var(--line)', borderRadius: 8, padding: '5px 8px', background: 'var(--panel)' }}>
            <label style={{ fontSize: 10, color: 'var(--muted)' }}>From</label>
            <input aria-label="Report start date" type="date" value={startDate} max={endDate} onChange={event => setStartDate(event.target.value)} style={{ border: 0, background: 'transparent', fontSize: 11, width: 118 }} />
            <label style={{ fontSize: 10, color: 'var(--muted)' }}>To</label>
            <input aria-label="Report end date" type="date" value={endDate} min={startDate} onChange={event => setEndDate(event.target.value)} style={{ border: 0, background: 'transparent', fontSize: 11, width: 118 }} />
          </div>
          <button className="btn btn-secondary" onClick={() => downloadCsv(
            `pacfully-${activeTab.toLowerCase().replaceAll(' ', '-')}-report.csv`,
            ['Report', 'Metric', 'Value', 'Unit'],
            reportExportRows(analytics, activeTab),
          )}>
            <Download size={14} /> Export
          </button>
        </div>
      </div>
      <div className="panel-sub" style={{ marginBottom: 14 }}>Showing saved project data for {dateRange}.</div>
      {error && <div role="alert" style={{ marginBottom: 16, padding: 12, border: '1px solid #FECACA', borderRadius: 8, color: '#B42318', background: '#FEF2F2' }}>{error}</div>}

      {/* Tabs */}
      <div className="tabs-bar" role="tablist" aria-label="Report categories">
        {TABS.map(t => (
          <button key={t} role="tab" aria-selected={activeTab === t} className={`tab-btn ${activeTab === t ? 'active' : ''}`} onClick={() => setActiveTab(t)}>{t}</button>
        ))}
      </div>

      {/* Metrics */}
      <div className="metric-grid" style={{ marginBottom: 20, display: activeTab === 'Summary' ? undefined : 'none' }}>
        <MetricCard label="Total Estimates" value={loading ? '…' : (analytics?.summary.estimate_count ?? 0).toLocaleString('en-IN')} detail="In selected date range" icon={BarChart3} iconColor="orange" />
        <MetricCard label="Total Order Value" value={`₹ ${Number(analytics?.summary.order_value ?? 0).toLocaleString('en-IN')}`} detail="In selected date range" icon={TrendingUp} iconColor="green" />
        <MetricCard label="Avg. Cost / Box" value={`₹ ${Number(analytics?.summary.average_cost_per_box ?? 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`} detail="Across selected estimates" icon={Activity} iconColor="blue" />
        <MetricCard label="Accepted Quotations" value={(analytics?.summary.accepted_quotation_count ?? 0).toLocaleString('en-IN')} detail={`${analytics?.summary.conversion_rate ?? 0}% of quotations`} icon={Users} iconColor="purple" />
      </div>

      {/* Charts row 1 */}
      <div className="grid-col-6-4" style={{ marginBottom: 20, display: ['Summary', 'Customer Analysis', 'Trend Analysis'].includes(activeTab) ? undefined : 'none' }}>
        {/* Bar: Estimate Trend */}
        <div className="panel" style={{ display: ['Summary', 'Trend Analysis'].includes(activeTab) ? undefined : 'none' }}>
          <div className="panel-header">
            <div>
              <div className="panel-title">Estimate Trend</div>
              <div className="panel-sub">Monthly estimate count & order value (₹ Lakhs)</div>
            </div>
          </div>
          {monthlyData.length ? <ResponsiveContainer width="100%" height={200}>
            <BarChart data={monthlyData} barSize={18} barGap={4}>
              <XAxis dataKey="month" axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: '#9CA3AF' }} />
              <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: '#9CA3AF' }} />
              <Tooltip content={<CustomTooltip />} cursor={{ fill: 'rgba(255,90,58,0.06)' }} />
              <Bar dataKey="value" name="value" fill="#FF5A3A" radius={[4, 4, 0, 0]} />
              <Bar dataKey="estimates" name="estimates" fill="#FFB09C" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer> : <div className="panel-sub" style={{ padding: 28, textAlign: 'center' }}>No estimates in this date range.</div>}
        </div>

        {/* Pie: Top Customers */}
        <div className="panel" style={{ display: ['Summary', 'Customer Analysis'].includes(activeTab) ? undefined : 'none' }}>
          <div className="panel-header">
            <div>
              <div className="panel-title">Top Customers</div>
              <div className="panel-sub">By order value share</div>
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
            <ResponsiveContainer width={130} height={130}>
              <PieChart>
                <Pie data={customers} cx={60} cy={60} innerRadius={38} outerRadius={60} dataKey="value" paddingAngle={2}>
                  {customers.map((e, i) => <Cell key={i} fill={e.color} />)}
                </Pie>
              </PieChart>
            </ResponsiveContainer>
            <div style={{ flex: 1 }}>
              {customers.map(c => (
                <div key={c.name} style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                  <div style={{ width: 8, height: 8, borderRadius: 2, background: c.color, flexShrink: 0 }} />
                  <span style={{ flex: 1, fontSize: 12, color: 'var(--muted)' }}>{c.name}</span>
                  <strong style={{ fontFamily: 'Manrope', fontSize: 12 }}>{c.value}%</strong>
                </div>
              ))}
              {!customers.length && <span className="panel-sub">No customer order data in this date range.</span>}
            </div>
          </div>
        </div>
      </div>

      {/* Charts row 2 */}
      <div className="grid-col-6-4" style={{ marginBottom: 20, display: ['Summary', 'Cost Analysis', 'Module Analysis', 'Trend Analysis'].includes(activeTab) ? undefined : 'none' }}>
        {/* Pie: Cost Distribution */}
        <div className="panel" style={{ display: ['Summary', 'Cost Analysis', 'Module Analysis'].includes(activeTab) ? undefined : 'none' }}>
          <div className="panel-header">
            <div>
              <div className="panel-title">Cost Distribution by Module</div>
              <div className="panel-sub">Saved estimate costs in the selected date range</div>
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 24 }}>
            <div style={{ position: 'relative', flexShrink: 0 }}>
              <ResponsiveContainer width={150} height={150}>
                <PieChart>
                  <Pie data={modules} cx={70} cy={70} innerRadius={45} outerRadius={68} dataKey="value" paddingAngle={2}>
                    {modules.map((e, i) => <Cell key={i} fill={e.color} />)}
                  </Pie>
                </PieChart>
              </ResponsiveContainer>
              <div style={{
                position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column',
                alignItems: 'center', justifyContent: 'center', pointerEvents: 'none',
              }}>
                <span style={{ fontFamily: 'Manrope', fontSize: 18, fontWeight: 800 }}>₹{Number(analytics?.summary.average_cost_per_box ?? 0).toFixed(2)}</span>
                <span style={{ fontSize: 10, color: 'var(--muted-2)' }}>Avg Cost</span>
              </div>
            </div>
            <div style={{ flex: 1 }}>
              {modules.map(d => (
                <div key={d.name} style={{ marginBottom: 8 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 3, fontSize: 12 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <div style={{ width: 8, height: 8, borderRadius: 2, background: d.color }} />
                      <span style={{ color: 'var(--muted)' }}>{d.name}</span>
                    </div>
                    <strong style={{ fontFamily: 'Manrope' }}>{d.value}%</strong>
                  </div>
                  <div className="bar-track" style={{ height: 5 }}>
                    <div className="bar-fill" style={{ width: `${d.value}%`, background: d.color }} />
                  </div>
                </div>
              ))}
              {!modules.length && <span className="panel-sub">No costing data in this date range.</span>}
            </div>
          </div>
        </div>

        {/* Line: Order Value Trend */}
        <div className="panel" style={{ display: ['Summary', 'Trend Analysis'].includes(activeTab) ? undefined : 'none' }}>
          <div className="panel-header">
            <div>
              <div className="panel-title">Order Value Trend</div>
              <div className="panel-sub">Monthly (₹ Lakhs)</div>
            </div>
          </div>
          {monthlyData.length ? <ResponsiveContainer width="100%" height={180}>
            <LineChart data={monthlyData}>
              <XAxis dataKey="month" axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: '#9CA3AF' }} />
              <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: '#9CA3AF' }} unit="L" />
              <Tooltip
                formatter={(v) => [`₹ ${v}L`, 'Order Value']}
                contentStyle={{ borderRadius: 8, fontSize: 12 }}
              />
              <CartesianGrid strokeDasharray="3 3" stroke="#F0F2F5" vertical={false} />
              <Line type="monotone" dataKey="value" stroke="#FF5A3A" strokeWidth={2.5} dot={{ r: 4, fill: '#FF5A3A' }} activeDot={{ r: 6 }} />
            </LineChart>
          </ResponsiveContainer> : <div className="panel-sub" style={{ padding: 28, textAlign: 'center' }}>No estimates in this date range.</div>}
        </div>
      </div>

      <div className="panel" style={{ display: ['Summary', 'Module Analysis'].includes(activeTab) ? undefined : 'none' }}>
        <div className="panel-header">
          <div className="panel-title">Module Performance Analytics</div>
          <div className="panel-sub">Actual costs from saved estimates in the selected date range</div>
        </div>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Module</th><th style={{ textAlign: 'right' }}>Total Cost</th><th style={{ textAlign: 'right' }}>Share</th></tr></thead>
            <tbody>
              {modules.map(module => (
                <tr key={module.name}>
                  <td>{module.name}</td>
                  <td style={{ textAlign: 'right' }}>₹ {module.totalCost.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                  <td style={{ textAlign: 'right' }}>{module.value}%</td>
                </tr>
              ))}
              {!modules.length && <tr><td colSpan="3" style={{ textAlign: 'center', padding: 20, color: 'var(--muted)' }}>No module costs in this date range.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
