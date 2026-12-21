import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Bot,
  Check,
  CheckCircle2,
  Copy,
  FileText,
  MessageSquare,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Target,
  X,
} from 'lucide-react';
import { api } from '../auth.js';
import { FormattedText } from './FormattedText.jsx';

const MATCH_BADGE = {
  strong: { label: 'Strong', cls: 'badge-strong' },
  partial: { label: 'Partial', cls: 'badge-partial' },
  missing: { label: 'Missing', cls: 'badge-missing' },
};

const IMP_BADGE = {
  critical: 'imp-critical',
  high: 'imp-high',
  meaningful: 'imp-meaningful',
  preferred: 'imp-preferred',
};

export function EvaluationModal({ job, profile, onClose, onTrack, onOpenProfile, notify }) {
  const [tab, setTab] = useState('requirements');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [data, setData] = useState(null);
  const [draftCheckText, setDraftCheckText] = useState('');
  const [atsResult, setAtsResult] = useState(null);
  const [checkingEcho, setCheckingEcho] = useState(false);
  const [researchData, setResearchData] = useState(null);
  const [researchBusy, setResearchBusy] = useState(false);
  const [polishing, setPolishing] = useState(false);
  const [draftsState, setDraftsState] = useState(null);
  const [draftsSource, setDraftsSource] = useState('');
  const [copiedKey, setCopiedKey] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    setResearchData(null);
    api('/bot/evaluate', {
      method: 'POST',
      body: JSON.stringify({ job, profile }),
    })
      .then((res) => {
        if (!active) return;
        setData(res);
        setDraftsState(res.drafts || null);
        setAtsResult(res.evaluation?.ats || null);
        setDraftCheckText(res.drafts?.coverNote || '');
      })
      .catch((e) => {
        if (active) setError(e.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [job, profile]);

  async function runResearch() {
    setResearchBusy(true);
    try {
      const res = await api('/bot/research', {
        method: 'POST',
        body: JSON.stringify({ job, profile }),
      });
      setResearchData(res);
    } catch (e) {
      notify?.(e.message);
    } finally {
      setResearchBusy(false);
    }
  }

  async function polishDrafts() {
    setPolishing(true);
    try {
      const res = await api('/bot/polish', {
        method: 'POST',
        body: JSON.stringify({ job, profile }),
      });
      if (res.drafts) {
        setDraftsState(res.drafts);
        setDraftCheckText(res.drafts.coverNote || '');
        setDraftsSource('');
        notify?.('Drafts enhanced with AI');
      }
    } catch (e) {
      notify?.(e.message);
    } finally {
      setPolishing(false);
    }
  }

  async function runEchoCheck() {
    setCheckingEcho(true);
    try {
      const res = await api('/bot/ats', {
        method: 'POST',
        body: JSON.stringify({
          job,
          profile,
          draftText: draftCheckText,
        }),
      });
      setAtsResult(res.ats);
    } catch (e) {
      notify?.(e.message);
    } finally {
      setCheckingEcho(false);
    }
  }

  function copyText(key, text) {
    navigator.clipboard?.writeText(text);
    setCopiedKey(key);
    notify?.('Copied to clipboard');
    setTimeout(() => setCopiedKey(''), 2000);
  }

  const ev = data?.evaluation;
  const drafts = draftsState || data?.drafts;
  const prep = data?.prep;

  return (
    <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal modal-wide eval-modal">
        <button className="modal-close" onClick={onClose} aria-label="Close evaluation">
          <X size={18} />
        </button>

        <div className="eval-head">
          <div>
            <div className="eyebrow"><Bot size={12} /> ROLE FIT &amp; PREP</div>
            <h2>{job.title}</h2>
            <p className="eval-sub">
              {job.company} · {job.location || 'Not specified'} · {job.workMode || 'Not specified'} · {job.stipend || 'Not specified'}
            </p>
          </div>
          {ev && (
            <div className="eval-score-box">
              <div className={`score-pill score-${ev.score.decision.toLowerCase().replace(/\s+/g, '-')}`}>
                <strong>{ev.score.global.toFixed(1)}</strong>
                <span>/ 5</span>
              </div>
              <div className="score-meta">
                <b>{ev.score.band}</b>
                <small>Confidence: {ev.score.confidence}</small>
              </div>
            </div>
          )}
        </div>

        {loading && (
          <div className="loading-state">
            <span className="spinner" />
            <p>Extracting JD requirements, running posting guard, and scoring fit…</p>
          </div>
        )}

        {error && <div className="form-error">{error}</div>}

        {!loading && ev && (
          <>
            <div className="eval-alerts">
              <span className={`signal-badge ${ev.postingSignals.tier === 'High Confidence' ? 'sig-good' : ev.postingSignals.tier === 'Suspicious' ? 'sig-danger' : 'sig-warn'}`}>
                {ev.postingSignals.tier === 'High Confidence' ? <ShieldCheck size={13} /> : <ShieldAlert size={13} />}
                Legitimacy: {ev.postingSignals.tier}
              </span>
              {ev.postingSignals.geoMismatch && (
                <span className="signal-badge sig-danger">
                  <AlertTriangle size={13} /> Geo-mismatch detected
                </span>
              )}
              {ev.postingSignals.eligibilityFlag?.quote && (
                <span className="signal-badge sig-info">
                  Eligibility: {ev.postingSignals.eligibilityFlag.status}
                </span>
              )}
              {(!profile?.skills?.length && !profile?.cvText) && (
                <button className="signal-action" onClick={onOpenProfile}>
                  Add your skills/CV for exact match →
                </button>
              )}
            </div>

            <div className="eval-tabs" role="tablist">
              <button className={tab === 'requirements' ? 'active' : ''} onClick={() => setTab('requirements')}>
                <Target size={14} /> Requirements ({ev.requirements.rows.length})
              </button>
              <button
                className={tab === 'research' ? 'active' : ''}
                onClick={() => {
                  setTab('research');
                  if (!researchData && !researchBusy) runResearch();
                }}
              >
                <Search size={14} /> Job Research
              </button>
              <button className={tab === 'ats' ? 'active' : ''} onClick={() => setTab('ats')}>
                <Sparkles size={14} /> Keywords ({atsResult?.coveragePct ?? '—'}%)
              </button>
              <button className={tab === 'drafts' ? 'active' : ''} onClick={() => setTab('drafts')}>
                <FileText size={14} /> Drafts (Cover / DM)
              </button>
              <button className={tab === 'interview' ? 'active' : ''} onClick={() => setTab('interview')}>
                <MessageSquare size={14} /> Interview Prep ({prep?.questions?.length || 0})
              </button>
            </div>

            {tab === 'requirements' && (
              <div className="eval-body">
                <div className="dim-grid">
                  {Object.entries({
                    'CV / Skills': ev.score.dimensions.cvMatch,
                    'Role Alignment': ev.score.dimensions.roleAlignment,
                    'Stipend & Value': ev.score.dimensions.compensation,
                    'Work Mode': ev.score.dimensions.culture,
                    'Legitimacy': ev.score.dimensions.legitimacy,
                  }).map(([label, val]) => (
                    <div key={label} className="dim-card">
                      <small>{label}</small>
                      <b>{val.toFixed(1)}/5</b>
                    </div>
                  ))}
                </div>

                <div className="levers-grid">
                  <div>
                    <h4>Top strengths</h4>
                    {ev.levers.strengths.length ? (
                      <ul>{ev.levers.strengths.map((s) => <li key={s}><CheckCircle2 size={13} /> {s}</li>)}</ul>
                    ) : (
                      <p className="muted-note">Add matching skills or CV text to surface strengths.</p>
                    )}
                  </div>
                  <div>
                    <h4>Gaps &amp; verification checks</h4>
                    {ev.levers.holding.length + ev.levers.close.length + ev.levers.verify.length > 0 ? (
                      <ul>
                        {ev.levers.holding.map((x) => <li key={x} className="lever-hold"><AlertTriangle size={13} /> {x}</li>)}
                        {ev.levers.close.map((x) => <li key={x} className="lever-close">• {x}</li>)}
                        {ev.levers.verify.map((x) => <li key={x} className="lever-verify">? {x}</li>)}
                      </ul>
                    ) : (
                      <p className="muted-note">No major blockers detected.</p>
                    )}
                  </div>
                </div>

                <h4 className="section-subhead">Role Requirements</h4>
                {ev.requirements.rows.length === 0 ? (
                  <p className="muted-note">No structured requirements could be extracted from this short listing description.</p>
                ) : (
                  <div className="req-table-wrap">
                    <table className="req-table">
                      <thead>
                        <tr>
                          <th>Requirement</th>
                          <th>Importance</th>
                          <th>Match</th>
                          <th>Evidence / Gap</th>
                        </tr>
                      </thead>
                      <tbody>
                        {ev.requirements.rows.map((r, idx) => {
                          const mb = MATCH_BADGE[r.match] || MATCH_BADGE.partial;
                          return (
                            <tr key={`${idx}-${r.requirement.slice(0, 20)}`}>
                              <td>
                                <strong>{r.requirement}</strong>
                                {r.jdSignal && r.jdSignal !== '—' && <small className="jd-signal">Signal: {r.jdSignal}</small>}
                              </td>
                              <td>
                                <span className={`imp-pill ${IMP_BADGE[r.importance] || ''}`}>
                                  {r.importance} ({r.tier})
                                </span>
                              </td>
                              <td>
                                <span className={`match-pill ${mb.cls}`}>{mb.label}</span>
                              </td>
                              <td className="evidence-cell">{r.evidence}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}

                {ev.requirements.gaps.length > 0 && (
                  <>
                    <h4 className="section-subhead">Gap Mitigation &amp; Interview Risk</h4>
                    <div className="gaps-list">
                      {ev.requirements.gaps.map((g, i) => (
                        <div key={i} className="gap-item">
                          <div className="gap-top">
                            <b>{g.requirement}</b>
                            <span className={`imp-pill ${IMP_BADGE[g.importance] || ''}`}>{g.importance}</span>
                          </div>
                          <p><small>Risk:</small> {g.interviewRisk}</p>
                          <p><small>Plan:</small> {g.mitigation}</p>
                        </div>
                      ))}
                    </div>
                  </>
                )}

                {ev.postingSignals.signals.length > 0 && (
                  <>
                    <h4 className="section-subhead">Role &amp; Safety Checks</h4>
                    <div className="signals-list">
                      {ev.postingSignals.signals.map((s, idx) => (
                        <div key={idx} className={`signal-row sig-${s.level}`}>
                          <b>{s.label}:</b> <span>{s.detail}</span>
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </div>
            )}

            {tab === 'research' && (
              <div className="eval-body">
                <div className="ats-summary">
                  <div>
                    <h4 className="section-subhead">Role &amp; Company Research</h4>
                    <p className="muted-note">
                      Key responsibilities, required skills, positioning tips, and checklist for this opening.
                    </p>
                  </div>
                  <button className="retry-button" onClick={runResearch} disabled={researchBusy}>
                    {researchBusy ? 'Researching…' : 'Refresh Research'}
                  </button>
                </div>
                {researchBusy ? (
                  <div className="loading-state">
                    <span className="spinner" />
                    <p>Researching role details…</p>
                  </div>
                ) : researchData ? (
                  <div className="draft-box">
                    <FormattedText text={researchData.markdown} />
                  </div>
                ) : null}
              </div>
            )}

            {tab === 'ats' && atsResult && (
              <div className="eval-body">
                <div className="ats-summary">
                  <div className="ats-pct">
                    <strong>{atsResult.coveragePct === null ? '—' : `${atsResult.coveragePct}%`}</strong>
                    <span>{atsResult.presentCount} of {atsResult.totalKeywords} JD keywords matched</span>
                  </div>
                  <p className="muted-note">{atsResult.note}</p>
                </div>

                <div className="kw-columns">
                  <div>
                    <h4>Present in your profile ({atsResult.present.length})</h4>
                    <div className="kw-chips">
                      {atsResult.present.length ? atsResult.present.map((k) => <span key={k} className="kw-chip kw-ok">{k}</span>) : <span className="muted-note">None matched yet.</span>}
                    </div>
                  </div>
                  <div>
                    <h4>Missing from profile ({atsResult.missing.length})</h4>
                    <div className="kw-chips">
                      {atsResult.missing.length ? atsResult.missing.map((k) => <span key={k} className="kw-chip kw-miss">{k}</span>) : <span className="muted-note">All extracted keywords covered.</span>}
                    </div>
                  </div>
                </div>

                <h4 className="section-subhead">Application Writing Check</h4>
                <p className="muted-note">Paste your cover letter or answer draft below to check for copied phrasing and generic buzzwords.</p>
                <textarea
                  className="bot-textarea"
                  rows={5}
                  value={draftCheckText}
                  onChange={(e) => setDraftCheckText(e.target.value)}
                  placeholder="Paste your application draft here..."
                />
                <div className="eval-inline-actions">
                  <button className="retry-button" onClick={runEchoCheck} disabled={checkingEcho}>
                    {checkingEcho ? 'Checking…' : 'Check draft writing'}
                  </button>
                </div>
                {atsResult.echoTraps?.length > 0 ? (
                  <div className="gaps-list">
                    {atsResult.echoTraps.map((t, i) => (
                      <div key={i} className="gap-item">
                        <b>{t.type}: "{t.phrase}"</b>
                        <p>{t.advice}</p>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="muted-note">No copied phrasing or buzzwords flagged in your draft.</p>
                )}
              </div>
            )}

            {tab === 'drafts' && drafts && (
              <div className="eval-body">
                <div className="ats-summary">
                  <p className="muted-note">
                    Tailored to your saved skills, degree, and projects. Review before sending.
                  </p>
                  <button className="retry-button" onClick={polishDrafts} disabled={polishing}>
                    <Sparkles size={13} /> {polishing ? 'Improving…' : 'Improve with AI'}
                  </button>
                </div>
                {[
                  { key: 'cover', title: 'Tailored Cover Note', text: drafts.coverNote },
                  { key: 'email', title: 'Formal Application Email', text: drafts.emailDraft },
                  { key: 'dm', title: 'Recruiter / Hiring Manager DM', text: drafts.outreachDm },
                ].map((item) => (
                  <div key={item.key} className="draft-box">
                    <div className="draft-head">
                      <h4>{item.title}</h4>
                      <button className="copy-btn" onClick={() => copyText(item.key, item.text)}>
                        {copiedKey === item.key ? <><Check size={13} /> Copied</> : <><Copy size={13} /> Copy</>}
                      </button>
                    </div>
                    <pre>{item.text}</pre>
                  </div>
                ))}
              </div>
            )}

            {tab === 'interview' && prep && (
              <div className="eval-body">
                <h4 className="section-subhead">Likely Screening &amp; Technical Questions</h4>
                <ol className="prep-list">
                  {prep.questions.map((q, idx) => (
                    <li key={idx} className="prep-item">
                      <div className="prep-top">
                        <strong>{q.question}</strong>
                        <span className={`match-pill ${MATCH_BADGE[q.match]?.cls || ''}`}>{q.badge}</span>
                      </div>
                      <small>{q.requirement} · {q.importance}</small>
                      <p>{q.tip}</p>
                    </li>
                  ))}
                </ol>

                <h4 className="section-subhead">Questions to Ask the Interviewer (Red-Flag Check)</h4>
                <ul className="redflag-qs">
                  {prep.redFlagQuestions.map((rq, i) => (
                    <li key={i}>{rq}</li>
                  ))}
                </ul>
              </div>
            )}

            <div className="eval-footer">
              {onTrack && job.id && job.id !== 'custom' && (
                <button className="filter-toggle" onClick={() => onTrack(job)}>
                  Track application
                </button>
              )}
              {job.applyUrl && (
                <a className="search-submit" href={job.applyUrl} target="_blank" rel="noreferrer">
                  Apply on original site <ArrowUpRight size={15} />
                </a>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
