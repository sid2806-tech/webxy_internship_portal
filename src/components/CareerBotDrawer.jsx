import React, { useEffect, useState } from 'react';
import { Bot, Send, Sparkles, TrendingUp, Scale, X, ArrowUpRight, Search } from 'lucide-react';
import { api } from '../auth.js';
import { FormattedText } from './FormattedText.jsx';

const QUICK_COMMANDS = [
  { cmd: '/evaluate', label: 'Evaluate Role' },
  { cmd: '/research', label: 'Research Job' },
  { cmd: '/ats', label: 'Keywords & Writing' },
  { cmd: '/cover', label: 'Cover Note' },
  { cmd: '/outreach', label: 'Recruiter DM' },
  { cmd: '/interview', label: 'Interview Prep' },
  { cmd: '/upskill', label: 'Skill Gap Radar' },
  { cmd: '/compare', label: 'Compare Roles' },
];

export function CareerBotDrawer({ open, onClose, jobs, selectedCompareIds, profile, onOpenEval, autoAction, notify }) {
  const [input, setInput] = useState('');
  const [customTitle, setCustomTitle] = useState('');
  const [customCompany, setCustomCompany] = useState('');
  const [selectedJobId, setSelectedJobId] = useState('');
  const [busy, setBusy] = useState(false);
  const [messages, setMessages] = useState([
    {
      role: 'bot',
      title: 'Career Assistant ready',
      text: 'Pick a listing below or paste any job description to check role fit, research the company, draft a cover note, or prep for interviews.',
    },
  ]);

  async function runSkill(forcedCmd = '') {
    const commandText = (forcedCmd || input).trim();
    const targetJob = jobs.find((j) => j.id === selectedJobId) || null;
    const isGlobalSkill = /^\/?(upskill|compare|ofertas|help)\b/i.test(commandText);

    if (!commandText && !targetJob) {
      notify?.('Select a listing or paste a JD to run a Career Bot skill.');
      return;
    }

    const userLabel = commandText || `Evaluate ${targetJob?.title || 'selected role'}`;
    setMessages((cur) => [...cur, { role: 'user', text: userLabel }]);
    if (!forcedCmd) setInput('');
    setBusy(true);

    try {
      const payload = {
        message: commandText || '/evaluate',
        skill: forcedCmd ? forcedCmd.replace('/', '') : '',
        job:
          targetJob ||
          (commandText.length > 100 && !commandText.startsWith('/')
            ? {
                title: customTitle || 'Pasted Internship Posting',
                company: customCompany || 'Target Company',
                description: commandText,
              }
            : null),
        jobIds: isGlobalSkill
          ? selectedCompareIds.length > 0
            ? selectedCompareIds
            : jobs.slice(0, 5).map((j) => j.id)
          : [],
        profile,
      };

      const res = await api('/bot/skill', {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      setMessages((cur) => [...cur, { role: 'bot', result: res, title: res.title }]);
    } catch (e) {
      setMessages((cur) => [...cur, { role: 'bot', title: 'Could not run skill', text: e.message }]);
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (open && autoAction?.cmd) {
      runSkill(autoAction.cmd);
    }
  }, [open, autoAction?.nonce]);

  if (!open) return null;

  return (
    <div className="bot-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <aside className="bot-drawer" aria-label="Career Bot Copilot">
        <div className="bot-header">
          <div className="bot-brand">
            <span className="brand-mark"><Bot size={17} /></span>
            <div>
              <strong>Career Assistant</strong>
              <small>Role fit · Research · Drafts · Prep</small>
            </div>
          </div>
          <button className="modal-close" onClick={onClose} aria-label="Close Career Bot">
            <X size={18} />
          </button>
        </div>

        <div className="bot-context-bar">
          <label>
            Target listing (optional)
            <select value={selectedJobId} onChange={(e) => setSelectedJobId(e.target.value)}>
              <option value="">Or paste any external JD / ask a question below…</option>
              {jobs.slice(0, 40).map((j) => (
                <option key={j.id} value={j.id}>
                  {j.title} · {j.company}
                </option>
              ))}
            </select>
          </label>
          {!selectedJobId && (
            <div className="bot-custom-meta">
              <input
                value={customTitle}
                onChange={(e) => setCustomTitle(e.target.value)}
                placeholder="Role title (optional)"
              />
              <input
                value={customCompany}
                onChange={(e) => setCustomCompany(e.target.value)}
                placeholder="Company (optional)"
              />
            </div>
          )}
        </div>

        <div className="bot-chips">
          {QUICK_COMMANDS.map((c) => (
            <button key={c.cmd} onClick={() => runSkill(c.cmd)} disabled={busy}>
              {c.cmd === '/research' ? <Search size={11} /> : <Sparkles size={11} />} {c.label}
            </button>
          ))}
        </div>

        <div className="bot-messages">
          {messages.map((m, idx) => (
            <div key={idx} className={`bot-msg ${m.role}`}>
              {m.title && <h4>{m.title}</h4>}
              {m.text && <p>{m.text}</p>}

              {m.result?.markdown && <FormattedText text={m.result.markdown} />}

              {m.result?.evaluation && m.result.skill !== 'research' && (
                <div className="bot-eval-card">
                  <div className="bot-eval-top">
                    <span className="score-pill-sm">
                      {m.result.evaluation.score.global.toFixed(1)}/5 · {m.result.evaluation.score.band}
                    </span>
                    <span>Legitimacy: {m.result.evaluation.postingSignals.tier}</span>
                    <span>ATS: {m.result.evaluation.ats.coveragePct ?? '—'}%</span>
                  </div>
                  {m.result.evaluation.requirements.rows.slice(0, 5).map((r, rIdx) => (
                    <div key={rIdx} className="bot-req-mini">
                      <b>{r.match.toUpperCase()}</b>
                      <span>{r.requirement}</span>
                      <small>{r.importance}</small>
                    </div>
                  ))}
                  {m.result.evaluation.job && (
                    <button
                      className="retry-button"
                      onClick={() =>
                        onOpenEval({
                          ...m.result.evaluation.job,
                          description: m.result.evaluation.job.cleanDescription,
                        })
                      }
                    >
                      Open full requirement workspace <ArrowUpRight size={13} />
                    </button>
                  )}
                </div>
              )}

              {m.result?.ats && (
                <div className="bot-eval-card">
                  <p>
                    <strong>Coverage:</strong> {m.result.ats.coveragePct ?? '—'}% ({m.result.ats.presentCount}/
                    {m.result.ats.totalKeywords})
                  </p>
                  {m.result.ats.missing.length > 0 && (
                    <p><strong>Missing keywords:</strong> {m.result.ats.missing.join(', ')}</p>
                  )}
                </div>
              )}

              {m.result?.drafts && (
                <div className="bot-eval-card">
                  <p><strong>Cover Note:</strong></p>
                  <pre className="bot-pre">{m.result.drafts.coverNote}</pre>
                  <p><strong>Outreach DM:</strong></p>
                  <pre className="bot-pre">{m.result.drafts.outreachDm}</pre>
                </div>
              )}

              {m.result?.prep && (
                <div className="bot-eval-card">
                  {m.result.prep.questions.slice(0, 4).map((q, qIdx) => (
                    <div key={qIdx} className="bot-req-mini">
                      <b>{q.badge}</b>
                      <span>{q.question}</span>
                    </div>
                  ))}
                </div>
              )}

              {m.result?.radar && (
                <div className="bot-eval-card">
                  <p className="bot-subline">
                    <TrendingUp size={13} /> Scanned {m.result.radar.evaluatedCount} active listings
                  </p>
                  {m.result.radar.gaps.length === 0 ? (
                    <p>No skill gaps found across active listings.</p>
                  ) : (
                    m.result.radar.gaps.slice(0, 8).map((g) => (
                      <div key={g.skill} className="bot-req-mini">
                        <b>{g.tier}</b>
                        <span>{g.skill}</span>
                        <small>{g.count} roles</small>
                      </div>
                    ))
                  )}
                </div>
              )}

              {m.result?.comparison && (
                <div className="bot-eval-card">
                  <p className="bot-subline">
                    <Scale size={13} /> Ranked {m.result.comparison.length} internships
                  </p>
                  {m.result.comparison.map((c) => (
                    <div key={c.id} className="bot-req-mini">
                      <b>{c.globalScore.toFixed(1)}/5</b>
                      <span>{c.title} · {c.company}</span>
                      <small>{c.band}</small>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>

        <form
          className="bot-composer"
          onSubmit={(e) => {
            e.preventDefault();
            runSkill();
          }}
        >
          <textarea
            rows={2}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask a question or paste a job description…"
          />
          <button className="search-submit" type="submit" disabled={busy}>
            {busy ? 'Running…' : <><Send size={15} /> Run</>}
          </button>
        </form>
      </aside>
    </div>
  );
}
