import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertCircle, KeyRound, RotateCcw, Save } from 'lucide-react';
import { PUBLIC_ACCESS, useAuth } from '../context/AuthContext.jsx';
import {
  clearFormulaAccess,
  getFormulaConfig,
  saveFormulaConfig,
  unlockFormulaAccess,
} from '../services/api.js';

export default function FormulaConfig() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const isLoggedIn = Boolean(user);
  const canEdit = user?.role === 'Administrator' || (PUBLIC_ACCESS && user?.role === 'Public');
  const [accessGranted, setAccessGranted] = useState(false);
  const [accessCode, setAccessCode] = useState('');
  const [unlocking, setUnlocking] = useState(false);
  const [accessError, setAccessError] = useState('');
  const [formulaRows, setFormulaRows] = useState([]);
  const [drafts, setDrafts] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [formulaVersion, setFormulaVersion] = useState('');

  useEffect(() => {
    clearFormulaAccess();
  }, []);

  useEffect(() => {
    if (!isLoggedIn || !accessGranted) {
      setLoading(false);
      return;
    }
    let active = true;
    getFormulaConfig()
      .then(({ formulas, version }) => {
        if (!active) return;
        setFormulaVersion(version || '');
        const rows = Object.entries(formulas);
        setFormulaRows(rows);
        setDrafts(Object.fromEntries(rows.map(([key, definition]) => [key, definition.expression])));
      })
      .catch(requestError => {
        if (!active) return;
        if (/401|403/.test(requestError.message)) {
          clearFormulaAccess();
          setFormulaRows([]);
          setDrafts({});
          setAccessGranted(false);
          setAccessError('Your formula access has expired. Enter the secret code again.');
          return;
        }
        setError(requestError.message || 'Unable to load formulas');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [isLoggedIn, accessGranted]);

  const submitAccessCode = async event => {
    event.preventDefault();
    setUnlocking(true);
    setAccessError('');
    try {
      await unlockFormulaAccess(accessCode);
      setAccessCode('');
      setAccessGranted(true);
    } catch (requestError) {
      setAccessError(requestError.message || 'Unable to verify the secret code');
    } finally {
      setUnlocking(false);
    }
  };

  const saveChanges = async () => {
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const saved = await saveFormulaConfig(drafts);
      setFormulaVersion(saved.version || '');
      setFormulaRows(rows => rows.map(([key, definition]) => [key, { ...definition, expression: drafts[key] }]));
      setNotice('Formulas saved. New calculations will use these expressions.');
    } catch (saveError) {
      setError(saveError.message || 'Unable to save formulas');
    } finally {
      setSaving(false);
    }
  };

  const resetDrafts = () => {
    if (!formulaRows.length) return;
    setDrafts(Object.fromEntries(formulaRows.map(([key, definition]) => [key, definition.default_expression])));
    setNotice('Default formulas loaded. Save to apply them.');
    setError('');
  };

  if (!isLoggedIn) {
    return (
      <div className="page-content">
        <div className="warn-banner"><AlertCircle size={16} /> Sign in to manage project formulas.</div>
      </div>
    );
  }

  const formulasByGroup = formulaRows.reduce((groups, row) => {
    const [key, definition] = row;
    if (definition.visible === false) return groups;
    const group = definition.group || 'Other';
    groups[group] = [...(groups[group] || []), [key, definition]];
    return groups;
  }, {});

  return (
    <div className="page-content">
      {!accessGranted && (
        <div
          role="presentation"
          style={{
            position: 'fixed', inset: 0, zIndex: 1200, display: 'grid',
            placeItems: 'center', padding: 20, background: 'rgb(20, 24, 31)',
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="formula-access-title"
            className="panel"
            style={{ width: 'min(100%, 420px)', padding: 28, boxShadow: 'var(--shadow-lg)' }}
          >
            <div style={{
              width: 42, height: 42, display: 'grid', placeItems: 'center',
              borderRadius: 10, background: 'var(--orange-light)', color: 'var(--orange)',
              marginBottom: 16,
            }}>
              <KeyRound size={20} />
            </div>
            <h2 id="formula-access-title" style={{ marginBottom: 6 }}>Formula page is protected</h2>
            <p style={{ color: 'var(--muted)', fontSize: 13, margin: '0 0 20px' }}>
              Enter the administrator secret code to view and manage project formulas.
            </p>
            <form onSubmit={submitAccessCode}>
              <label className="form-label" htmlFor="formula-access-code">Secret code</label>
              <input
                id="formula-access-code"
                className="form-input"
                type="password"
                autoComplete="current-password"
                autoFocus
                value={accessCode}
                onChange={event => setAccessCode(event.target.value)}
                disabled={unlocking}
                style={{ width: '100%', marginTop: 6 }}
              />
              {accessError && (
                <div role="alert" className="warn-banner" style={{ marginTop: 12 }}>
                  <AlertCircle size={15} /> {accessError}
                </div>
              )}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 20 }}>
                <button type="button" className="btn btn-secondary" onClick={() => navigate('/dashboard')}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={!accessCode || unlocking}>
                  <KeyRound size={14} /> {unlocking ? 'Checking...' : 'Unlock formulas'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
      <div className="page-header">
        <div className="page-header-left">
          <span className="eyebrow">Project Configuration</span>
          <h1 style={{ marginTop: 4 }}>Formula Configuration</h1>
          <p>Saved formulas are used by future module and estimate calculations{formulaVersion ? ` · Version ${formulaVersion}` : ''} · Human-readable references explain the standard formulas.</p>
        </div>
        <div className="page-header-right">
          <button className="btn btn-secondary" onClick={resetDrafts} disabled={loading || saving || formulaRows.length === 0 || !canEdit}>
            <RotateCcw size={14} /> Reset Defaults
          </button>
          <button className="btn btn-primary" onClick={saveChanges} disabled={loading || saving || formulaRows.length === 0 || !canEdit}>
            <Save size={14} /> {saving ? 'Saving...' : 'Save Formulas'}
          </button>
        </div>
      </div>

      {error && <div className="warn-banner" style={{ marginBottom: 16 }}><AlertCircle size={15} /> {error}</div>}
      {notice && <div className="info-banner" style={{ marginBottom: 16 }}>{notice}</div>}

      {loading ? <div className="panel">Loading formulas...</div> : formulaRows.length === 0 ? (
        <div className="panel" style={{ color: 'var(--muted)' }}>
          No formulas were loaded. Confirm your account is authenticated with the backend, then reload this page.
        </div>
      ) : (
        <div className="panel" style={{ padding: 0, overflow: 'hidden' }}>
          {Object.entries(formulasByGroup).map(([group, formulas]) => (
            <section key={group} aria-labelledby={`formula-group-${group.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}`} style={{ padding: 20, borderBottom: '1px solid var(--line)' }}>
              <h2 id={`formula-group-${group.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}`} style={{ marginBottom: 4 }}>{group}</h2>
              <p className="panel-sub" style={{ margin: '0 0 14px' }}>{formulas.length} formula{formulas.length === 1 ? '' : 's'} · Edit this module’s formulas together.</p>
              {formulas.map(([key, definition]) => (
                <div key={key} className="form-grid-2" style={{ padding: '12px 0', borderTop: '1px solid var(--line-2)', alignItems: 'start' }}>
                  <div>
                    <label className="form-label">{definition.title}</label>
                    <div style={{ color: 'var(--muted)', fontSize: 12, margin: '6px 0 8px' }}>{definition.description}</div>
                    <div style={{ color: 'var(--muted-2)', fontSize: 11, lineHeight: 1.7 }}>
                      {Object.entries(definition.variables).map(([name, description]) => (
                        <div key={name}><code>{name}</code>: {description}</div>
                      ))}
                    </div>
                  </div>
                  <div>
                    <textarea
                      className="form-input"
                      aria-label={`${group} ${definition.title} formula`}
                      value={drafts[key] ?? ''}
                      readOnly={!canEdit}
                      onChange={event => setDrafts(current => ({ ...current, [key]: event.target.value }))}
                      rows={3}
                      spellCheck={false}
                      style={{ width: '100%', height: 'auto', minHeight: 76, resize: 'vertical', fontFamily: 'monospace', fontSize: 12 }}
                    />
                    {definition.human_formula && (
                      <div
                        role="note"
                        aria-label={`${group} ${definition.title} human-readable formula`}
                        style={{
                          marginTop: 10,
                          padding: '12px 14px',
                          border: '1px solid var(--orange-border)',
                          borderLeft: '3px solid var(--orange)',
                          borderRadius: 'var(--radius-sm)',
                          background: 'var(--orange-light)',
                          color: 'var(--ink-2)',
                          fontSize: 12,
                          lineHeight: 1.65,
                          overflowWrap: 'anywhere',
                        }}
                      >
                        <div style={{ marginBottom: 4, color: 'var(--orange-hover)', fontSize: 10, fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase' }}>
                          Human-readable formula
                        </div>
                        <ol style={{ margin: 0, paddingLeft: 20 }}>
                          {definition.human_formula.map((step, index) => (
                            <li key={`${key}-${index}`} style={{ paddingLeft: 4, marginBottom: index === definition.human_formula.length - 1 ? 0 : 4 }}>
                              {step}
                            </li>
                          ))}
                        </ol>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </section>
          ))}
          <div style={{ padding: 16, color: 'var(--muted)', fontSize: 12 }}>
            Formula expressions allow arithmetic, comparisons, conditional expressions, and the functions sum, min, max, abs, ceil, floor, and round. EB remains configuration-required; One Time Cost uses configured die rates and area-based formulas.
          </div>
        </div>
      )}
    </div>
  );
}