import React, { useEffect, useRef, useState } from 'react';
import { Bot, LoaderCircle, MessageSquarePlus, Paperclip, Send, Sparkles, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { chatWithEstimator } from '../services/api';

const INITIAL_MESSAGE = {
  role: 'assistant',
  content: 'Hi! I can answer questions about customers, estimates, and quotations in the project, review your current estimate, or change a clearly identified input. I’ll ask if a material, unit, or requested value is unclear.',
};

const formatMoney = value => `₹${Number(value || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function loadChat(storageKey) {
  try {
    const saved = localStorage.getItem(storageKey);
    if (!saved) return { messages: [INITIAL_MESSAGE], error: '' };
    const messages = JSON.parse(saved);
    if (
      !Array.isArray(messages)
      || messages.some(message => !message || !['assistant', 'user'].includes(message.role) || typeof message.content !== 'string')
    ) {
      return { messages: [INITIAL_MESSAGE], error: '' };
    }
    return { messages, error: '' };
  } catch {
    return { messages: [INITIAL_MESSAGE], error: 'Could not load the saved chat from this browser.' };
  }
}

export function applyChatUpdates(form, updates) {
  const next = { ...form };
  for (const { path, value } of updates) {
    const parts = path.slice(1).split('/').map(part => part.replaceAll('~1', '/').replaceAll('~0', '~'));
    let node = next;
    for (const part of parts.slice(0, -1)) {
      const key = Array.isArray(node) ? Number(part) : part;
      const child = node[key];
      node[key] = Array.isArray(child) ? [...child] : { ...child };
      node = node[key];
    }
    const finalPart = parts.at(-1);
    node[Array.isArray(node) ? Number(finalPart) : finalPart] = value;
  }
  return next;
}

export default function EstimatorChat({
  form,
  inputs,
  customer,
  jobName,
  masterRates,
  onApplyUpdates,
  onCalculation,
  onUploadPdf,
  disabled = false,
}) {
  const { user } = useAuth();
  const storageKey = `pacfully_estimator_chat_${user?.id ?? user?.email ?? 'anonymous'}`;
  const [open, setOpen] = useState(false);
  const [conversation, setConversation] = useState(() => ({
    key: storageKey,
    ...loadChat(storageKey),
  }));
  const [error, setError] = useState(conversation.error);
  const messages = conversation.key === storageKey ? conversation.messages : [INITIAL_MESSAGE];
  const setMessages = update => {
    setConversation(current => {
      const currentMessages = current.key === storageKey ? current.messages : [INITIAL_MESSAGE];
      return {
        key: storageKey,
        messages: typeof update === 'function' ? update(currentMessages) : update,
      };
    });
  };
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [uploading, setUploading] = useState(false);
  const endRef = useRef(null);
  const fileRef = useRef(null);

  useEffect(() => {
    if (conversation.key !== storageKey) {
      const loaded = loadChat(storageKey);
      setConversation({ key: storageKey, ...loaded });
      setError(loaded.error);
    }
  }, [conversation.key, storageKey]);

  useEffect(() => {
    if (conversation.key !== storageKey) return;
    try {
      localStorage.setItem(storageKey, JSON.stringify(conversation.messages.slice(-100)));
    } catch {
      setError('Could not save the chat in this browser. Your conversation may be lost when you leave this page.');
    }
  }, [conversation, storageKey]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, sending]);

  const startNewChat = () => {
    if (sending || uploading) return;
    setMessages([INITIAL_MESSAGE]);
    setDraft('');
    setError('');
  };

  const send = async (event) => {
    event?.preventDefault();
    const text = draft.trim();
    if (!text || sending || disabled) return;

    const nextMessages = [...messages, { role: 'user', content: text }];
    const requestMessages = nextMessages.slice(-20);
    while (requestMessages.length > 1 && requestMessages.reduce((total, message) => total + message.content.length, 0) > 12000) {
      requestMessages.shift();
    }
    setMessages(nextMessages);
    setDraft('');
    setSending(true);
    setError('');
    try {
      const response = await chatWithEstimator({
        messages: requestMessages,
        form: { ...form, customer_name: customer, job_name: jobName },
        inputs: { ...inputs, customer_name: customer, job_name: jobName },
      });
      if (response.updates?.length && response.calculation) {
        onApplyUpdates(response.updates, response.calculation);
      } else if (response.calculation) {
        onCalculation(response.calculation);
      }
      let reply = response.reply;
      if (response.updates?.length && response.calculation) {
        reply += `\n\nRecalculated: manufacturing cost ${formatMoney(response.calculation.cost_per_box)} per box; selling price ${formatMoney(response.calculation.selling_price_per_box)} per box. These changes are not saved.`;
      }
      setMessages(current => [...current, { role: 'assistant', content: reply }].slice(-100));
    } catch (requestError) {
      setError(requestError.message || 'The assistant could not respond. Please try again.');
    } finally {
      setSending(false);
    }
  };

  const uploadPdf = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.pdf')) {
      setError('Choose a PDF layout file.');
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      setError('Layout file exceeds the 20 MB limit.');
      return;
    }
    setUploading(true);
    setError('');
    try {
      const report = await onUploadPdf(file);
      setMessages(current => [...current, {
        role: 'assistant',
        content: report.calculation
          ? 'PDF extracted and calculated with the active master configuration and costing formulas. Review the extracted values and calculation details below; anything marked as unconfirmed needs review.'
          : 'PDF extracted. Review the extracted values below; the estimate could not be fully calculated until the listed requirements are resolved.',
        report: {
          filename: file.name,
          extraction: report.extraction,
          calculation: report.calculation,
          masterRates: report.masterRates || masterRates,
          warning: report.warning,
        },
      }].slice(-100));
    } catch (uploadError) {
      setError(uploadError.message || 'Unable to extract the PDF layout.');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div style={{ position: 'fixed', right: 24, bottom: 22, zIndex: 220 }}>
      {open && (
        <section
          aria-label="Estimator AI assistant"
          style={{
            width: 'min(400px, calc(100vw - 32px))',
            height: 'min(590px, calc(100vh - 112px))',
            marginBottom: 12,
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
            background: '#fff',
            border: '1px solid var(--line)',
            borderRadius: 14,
            boxShadow: 'var(--shadow-lg)',
          }}
        >
          <header style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '14px 16px', background: 'var(--ink-2)', color: '#fff' }}>
            <div style={{ width: 34, height: 34, borderRadius: 10, display: 'grid', placeItems: 'center', background: 'rgba(255,255,255,.12)' }}>
              <Sparkles size={17} />
            </div>
            <div style={{ flex: 1 }}>
              <strong style={{ display: 'block', fontSize: 13 }}>Estimator Assistant</strong>
              <span style={{ fontSize: 10, color: 'rgba(255,255,255,.72)' }}>Answers from project records and your current estimate</span>
            </div>
            <button type="button" onClick={startNewChat} disabled={sending || uploading} title="Clear this conversation and start a new chat" aria-label="Start a new chat" style={{ display: 'flex', alignItems: 'center', gap: 5, border: 0, background: 'transparent', color: '#fff', padding: 5, fontSize: 10, opacity: sending || uploading ? 0.55 : 1 }}>
              <MessageSquarePlus size={15} /> New chat
            </button>
            <button type="button" onClick={() => setOpen(false)} aria-label="Close assistant" style={{ border: 0, background: 'transparent', color: '#fff', padding: 5 }}>
              <X size={17} />
            </button>
          </header>

          <div style={{ flex: 1, overflowY: 'auto', padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
            {messages.map((message, index) => (
              <div
                key={`${index}-${message.role}`}
                style={{ alignSelf: message.role === 'user' ? 'flex-end' : 'stretch', maxWidth: message.report ? '100%' : '88%' }}
              >
                <div
                  style={{
                    padding: '10px 12px',
                    borderRadius: 12,
                    background: message.role === 'user' ? 'var(--orange-light)' : 'var(--line-2)',
                    color: 'var(--ink)',
                    fontSize: 12,
                    lineHeight: 1.55,
                    whiteSpace: 'pre-wrap',
                    overflowWrap: 'anywhere',
                  }}
                >
                  {message.content}
                </div>
                {message.report && <EstimateReport report={message.report} />}
              </div>
            ))}
            {sending && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 7, color: 'var(--muted)', fontSize: 12 }}>
                <LoaderCircle size={14} className="spin" /> Thinking…
              </div>
            )}
            <div ref={endRef} />
          </div>

          <div style={{ padding: '9px 14px', borderTop: '1px solid var(--line-2)', color: 'var(--muted)', fontSize: 10, lineHeight: 1.4 }}>
            Relevant project summaries, master rates, and estimate details are sent to OpenRouter. Your conversation is saved in this browser; estimate changes remain unsaved until you use the estimator controls.
          </div>
          {error && <div role="alert" style={{ padding: '6px 14px', color: '#B42318', fontSize: 11 }}>{error}</div>}
          <form onSubmit={send} style={{ display: 'flex', alignItems: 'center', gap: 7, padding: '10px 12px 12px' }}>
            <input ref={fileRef} type="file" accept="application/pdf,.pdf" onChange={uploadPdf} style={{ display: 'none' }} />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              disabled={!onUploadPdf || uploading || sending || disabled}
              title="Extract a PDF layout"
              aria-label="Upload PDF layout"
              style={{ border: '1px solid var(--line)', background: '#fff', color: 'var(--muted)', borderRadius: 8, height: 38, width: 38, display: 'grid', placeItems: 'center', flexShrink: 0 }}
            >
              {uploading ? <LoaderCircle size={15} className="spin" /> : <Paperclip size={15} />}
            </button>
            <input
              value={draft}
              onChange={event => setDraft(event.target.value)}
              placeholder="Ask about the project or this estimate…"
              aria-label="Message the estimator assistant"
              maxLength={4000}
              disabled={disabled || sending}
              style={{ minWidth: 0, flex: 1, height: 38, padding: '0 10px', border: '1px solid var(--line)', borderRadius: 8, outlineColor: 'var(--orange)', fontSize: 12 }}
            />
            <button
              type="submit"
              disabled={disabled || sending || !draft.trim()}
              aria-label="Send message"
              style={{ border: 0, background: 'var(--orange)', color: '#fff', borderRadius: 8, height: 38, width: 38, display: 'grid', placeItems: 'center', flexShrink: 0, opacity: disabled || sending || !draft.trim() ? .55 : 1 }}
            >
              <Send size={15} />
            </button>
          </form>
        </section>
      )}
      <button
        type="button"
        onClick={() => setOpen(value => !value)}
        aria-expanded={open}
        aria-label={open ? 'Close estimator assistant' : 'Open estimator assistant'}
        style={{
          marginLeft: 'auto',
          minHeight: 46,
          padding: '0 16px',
          border: 0,
          borderRadius: 24,
          display: 'flex',
          alignItems: 'center',
          gap: 9,
          background: 'var(--orange)',
          color: '#fff',
          boxShadow: 'var(--shadow-orange)',
          fontSize: 12,
          fontWeight: 700,
        }}
      >
        {open ? <X size={17} /> : <Bot size={18} />}
        {open ? 'Close assistant' : 'Ask AI'}
      </button>
    </div>
  );
}

function EstimateReport({ report }) {
  const { extraction, calculation, masterRates, filename, warning } = report;
  const documentFields = extraction?.document_fields || {};
  const components = extraction?.components || [];
  const extractedRows = Object.entries(documentFields)
    .filter(([, field]) => field?.value != null && field.value !== '')
    .map(([key, field]) => [key.replaceAll('_', ' '), field.value, field.review_status]);

  return (
    <section style={{ marginTop: 8, padding: 11, border: '1px solid var(--line)', borderRadius: 10, background: '#fff', fontSize: 11, lineHeight: 1.45 }}>
      <strong style={{ display: 'block', marginBottom: 8, overflowWrap: 'anywhere' }}>PDF estimate · {filename}</strong>
      <details open>
        <summary style={{ cursor: 'pointer', fontWeight: 700, color: 'var(--ink-2)', marginBottom: 7 }}>
          Extracted values and components ({extractedRows.length} fields · {components.length} components)
        </summary>
        {extractedRows.length > 0 && (
          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(75px, 1fr) minmax(100px, 2fr)', gap: '5px 8px', marginBottom: 9 }}>
            {extractedRows.map(([label, value, status]) => (
              <React.Fragment key={label}>
                <span style={{ color: 'var(--muted)', textTransform: 'capitalize' }}>{label}</span>
                <strong style={{ overflowWrap: 'anywhere' }}>{String(value)}{status && status !== 'Confirmed' ? ` · ${status}` : ''}</strong>
              </React.Fragment>
            ))}
          </div>
        )}
        {components.map((component, index) => {
          const fields = Object.entries(component.extracted_fields || {})
            .filter(([, field]) => field?.value != null && field.value !== '');
          const routes = Object.entries(component.processes || {})
            .filter(([, enabled]) => enabled !== null);
          return (
            <div key={`${component.component_name}-${index}`} style={{ padding: '8px 0', borderTop: '1px solid var(--line-2)' }}>
              <strong>{component.component_name} · {component.material}</strong>
              {routes.length > 0 && <div style={{ color: 'var(--muted)', marginTop: 3 }}>Processes: {routes.map(([name, enabled]) => `${name} ${enabled ? 'YES' : 'NO'}`).join(' · ')}</div>}
              {fields.map(([name, field]) => (
                <div key={name} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, marginTop: 2 }}>
                  <span style={{ color: 'var(--muted)' }}>{name.replaceAll('_', ' ')}</span>
                  <span style={{ textAlign: 'right' }}>{String(field.value)}{field.review_status ? ` · ${field.review_status}` : ''}</span>
                </div>
              ))}
            </div>
          );
        })}
        {extractedRows.length === 0 && components.length === 0 && (
          <p style={{ color: 'var(--muted)' }}>No document fields or components were identified. Add or confirm them before relying on a calculation.</p>
        )}
      </details>

      <div style={{ marginTop: 9, paddingTop: 8, borderTop: '1px solid var(--line)' }}>
        <strong>Calculation · saved master rates and active formulas</strong>
        {masterRates && (
          <>
            <div style={{ color: 'var(--muted)', marginTop: 3 }}>
              Master rates loaded · default margin {masterRates.default_margin_percent ?? '—'}%
            </div>
            <details style={{ marginTop: 4 }}>
              <summary style={{ cursor: 'pointer', color: 'var(--muted)' }}>View master configuration values</summary>
              {Object.entries(masterRates).filter(([, value]) => value != null).map(([key, value]) => (
                <div key={key} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, borderTop: '1px solid var(--line-2)', paddingTop: 3, marginTop: 3 }}>
                  <span style={{ color: 'var(--muted)' }}>{key.replaceAll('_', ' ')}</span>
                  <span>{String(value)}</span>
                </div>
              ))}
            </details>
          </>
        )}
        {calculation ? (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginTop: 8 }}>
              {[
                ['Quantity', Number(calculation.order_quantity || 0).toLocaleString('en-IN')],
                ['Manufacturing total', formatMoney(calculation.total_manufacturing_cost)],
                ['Manufacturing / box', formatMoney(calculation.cost_per_box)],
                ['Margin', `${calculation.margin_percent}%`],
                ['Selling / box', formatMoney(calculation.selling_price_per_box)],
                ['Order value', formatMoney(calculation.order_value)],
              ].map(([label, value]) => (
                <div key={label} style={{ padding: 7, borderRadius: 7, background: 'var(--line-2)' }}>
                  <span style={{ display: 'block', color: 'var(--muted)', fontSize: 9 }}>{label}</span>
                  <strong>{value}</strong>
                </div>
              ))}
            </div>
            {(calculation.configuration_required?.length > 0 || calculation.configuration_details?.length > 0) && (
              <div style={{ marginTop: 7, padding: 7, borderRadius: 7, color: '#8A4B08', background: '#FFF7E8' }}>
                Configuration/review required: {[...(calculation.configuration_required || []), ...(calculation.configuration_details || []).map(item => item.detail)].filter(Boolean).join(' · ')}
              </div>
            )}
            <details style={{ marginTop: 8 }}>
              <summary style={{ cursor: 'pointer', fontWeight: 700 }}>Full module calculation trace ({calculation.lines?.length || 0} modules)</summary>
              {(calculation.lines || []).map((line, index) => (
                <details key={`${line.module}-${index}`} style={{ padding: '7px 0', borderTop: '1px solid var(--line-2)' }}>
                  <summary style={{ cursor: 'pointer', fontWeight: 600 }}>
                    {line.module}: {formatMoney(line.total_cost)} total · {formatMoney(line.cost_per_box)} / box
                    {line.unit_label ? ` · ${formatMoney(line.unit_cost)} / ${line.unit_label}` : ''}
                  </summary>
                  {line.formula && <div style={{ color: 'var(--muted)', marginTop: 4 }}>Formula: {line.formula}</div>}
                  {(line.trace || []).map((item, traceIndex) => (
                    <div key={`${item.label}-${traceIndex}`} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, paddingTop: 3 }}>
                      <span style={{ color: 'var(--muted)' }}>{item.label}</span>
                      <span style={{ textAlign: 'right', overflowWrap: 'anywhere' }}>{String(item.value)}</span>
                    </div>
                  ))}
                  {(line.component_lines || []).map((item, rowIndex) => (
                    <div key={`${item.component_label || item.component_name}-${rowIndex}`} style={{ paddingTop: 6, marginTop: 5, borderTop: '1px dashed var(--line)' }}>
                      <strong>{item.component_label || item.component_name || 'Component detail'}</strong>
                      {Object.entries(item).filter(([key, value]) => !['component_label', 'component_name'].includes(key) && value != null && typeof value !== 'object')
                        .map(([key, value]) => (
                          <div key={key} style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                            <span style={{ color: 'var(--muted)' }}>{key.replaceAll('_', ' ')}</span>
                            <span>{String(value)}</span>
                          </div>
                        ))}
                    </div>
                  ))}
                </details>
              ))}
            </details>
          </>
        ) : <p style={{ color: 'var(--muted)', marginTop: 6 }}>{warning || 'A complete estimate calculation is not available yet.'}</p>}
      </div>
      {warning && <p style={{ marginTop: 7, color: '#8A4B08' }}>{warning}</p>}
    </section>
  );
}
