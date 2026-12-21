import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  ArrowRight,
  ArrowUpRight,
  Bookmark,
  Bot,
  BriefcaseBusiness,
  Building2,
  CalendarDays,
  Check,
  ChevronDown,
  Clock3,
  Code2,
  Filter,
  FlaskConical,
  Globe2,
  GraduationCap,
  MapPin,
  Menu,
  Scale,
  Search,
  Share2,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  UserRound,
  X,
} from 'lucide-react';
import { api, clearSession, getSession, signIn, signUp } from './auth.js';
import { EvaluationModal } from './components/EvaluationModal.jsx';
import { CareerBotDrawer } from './components/CareerBotDrawer.jsx';
import { SourcesModal } from './components/SourcesModal.jsx';
import { ResumeStudioModal } from './components/ResumeStudioModal.jsx';
import {
  computeQuickCardFit,
  fileToBase64,
  loadLocalProfile,
  loadLocalSaved,
  loadLocalTracker,
  saveLocalProfile,
  saveLocalTrackerStatus,
  toggleLocalSaved,
} from './lib/studentWorkspace.js';
import './styles.css';

const cats = [
  'Software Development',
  'Java Full Stack Development',
  'AI / ML',
  'Data Analytics',
  'Data Science',
  'Web Development',
  'Cybersecurity',
  'Cloud Computing',
  'UI/UX Design',
  'Digital Marketing',
  'Business & Finance',
  'HR',
  'Core Engineering',
  'Pharmacy',
  'Government',
];

const groups = [
  {
    name: 'Engineering',
    icon: Code2,
    tone: 'blue',
    subs: [
      'Software Development',
      'Java Full Stack Development',
      'AI / ML',
      'Data Analytics',
      'Data Science',
      'Web Development',
      'Cybersecurity',
      'Cloud Computing',
      'UI/UX Design',
      'Core Engineering',
    ],
  },
  {
    name: 'Pharmacy',
    icon: FlaskConical,
    tone: 'purple',
    subs: ['B.Pharm', 'M.Pharm', 'Pharm.D', 'Clinical Research', 'Pharmacovigilance'],
  },
  {
    name: 'Government',
    icon: Building2,
    tone: 'amber',
    subs: ['PM Internship Scheme', 'AICTE Internships', 'Other Government Internships'],
  },
];

function App() {
  const jobsCount = useRef(0);
  const [jobs, setJobs] = useState([]);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [location, setLocation] = useState('');
  const [mode, setMode] = useState('all');
  const [skill, setSkill] = useState('');
  const [minStipend, setMinStipend] = useState('');
  const [duration, setDuration] = useState('');
  const [verified, setVerified] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [total, setTotal] = useState(0);
  const [dataSourceMeta, setDataSourceMeta] = useState({ source: 'Firestore', firestoreReady: true, notice: '' });
  const [health, setHealth] = useState(null);
  const [session, setSession] = useState(getSession());
  const [role, setRole] = useState('student');
  const [studentProfile, setStudentProfile] = useState(() => loadLocalProfile());
  const [saved, setSaved] = useState(() => loadLocalSaved());
  const [localTracker, setLocalTracker] = useState(() => loadLocalTracker());
  const [compareIds, setCompareIds] = useState([]);
  const [panel, setPanel] = useState('');
  const [evalJob, setEvalJob] = useState(null);
  const [botOpen, setBotOpen] = useState(false);
  const [botAutoAction, setBotAutoAction] = useState(null);
  const [sourcesOpen, setSourcesOpen] = useState(false);
  const [resumeOpen, setResumeOpen] = useState(false);
  const [toast, setToast] = useState('');
  const [mobile, setMobile] = useState(false);

  const notify = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3400);
  };

  const loadJobs = useCallback(
    async (append = false, overrides = {}) => {
      const filters = { query, category, location, mode, skill, minStipend, duration, verified, ...overrides };
      setLoading(true);
      setError('');
      try {
        const p = new URLSearchParams();
        if (filters.query) p.set('q', filters.query);
        if (filters.category) p.set('category', filters.category);
        if (filters.location) p.set('location', filters.location);
        if (filters.mode !== 'all') p.set('mode', filters.mode);
        if (filters.skill) p.set('skill', filters.skill);
        if (filters.minStipend) p.set('minStipend', filters.minStipend);
        if (filters.duration) p.set('duration', filters.duration);
        if (filters.verified) p.set('verified', 'true');
        p.set('limit', '40');
        p.set('offset', append ? String(jobsCount.current) : '0');
        const data = await api(`/internships?${p}`);
        jobsCount.current = append ? jobsCount.current + (data.jobs || []).length : (data.jobs || []).length;
        setJobs((cur) => (append ? [...cur, ...(data.jobs || [])] : data.jobs || []));
        setTotal(data.total || 0);
        setDataSourceMeta({
          source: data.source || 'Firestore',
          firestoreReady: data.firestoreReady !== false,
          notice: data.firestoreNotice || '',
        });
      } catch (e) {
        setError(e.message);
        setJobs([]);
      } finally {
        setLoading(false);
      }
    },
    [query, category, location, mode, skill, minStipend, duration, verified]
  );

  useEffect(() => {
    api('/health').then(setHealth).catch(() => setHealth({ firestore: false }));
    loadJobs();
  }, []);

  useEffect(() => {
    if (!session?.uid) return;
    let active = true;
    api('/session')
      .then((d) => {
        if (!active) return;
        setRole(d.role);
        setSession({ ...session, ...d });
        const merged = saveLocalProfile({ ...loadLocalProfile(), ...d });
        setStudentProfile(merged);
      })
      .catch(() => {
        if (active) {
          clearSession();
          setSession(null);
        }
      });
    api('/internships/saved')
      .then((d) => {
        if (active) setSaved(d.saved || []);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [session?.uid]);

  const effectiveProfile = useMemo(
    () => ({ ...studentProfile, ...(session ? { name: studentProfile.name || session.name } : {}) }),
    [studentProfile, session]
  );

  const recommendations = useMemo(() => {
    const skills = (effectiveProfile?.skills || []).map((x) => x.toLowerCase());
    if (skills.length === 0) return [];
    return jobs
      .filter((j) =>
        skills.some(
          (s) =>
            (j.skills || []).join(' ').toLowerCase().includes(s) ||
            `${j.title} ${j.cleanDescription || j.description || ''}`.toLowerCase().includes(s)
        )
      )
      .slice(0, 3);
  }, [jobs, effectiveProfile]);

  async function toggleSave(job) {
    if (!session) {
      const res = toggleLocalSaved(job.id);
      setSaved(res.saved);
      notify(res.isNowSaved ? 'Internship saved locally' : 'Removed from saved');
      return;
    }
    try {
      const next = !saved.includes(job.id);
      await api(`/internships/${job.id}/saved`, { method: 'PUT', body: JSON.stringify({ saved: next }) });
      setSaved((cur) => (next ? [...cur, job.id] : cur.filter((id) => id !== job.id)));
      notify(next ? 'Internship saved' : 'Removed from saved');
    } catch (e) {
      notify(e.message);
    }
  }

  async function trackJob(job) {
    if (session) {
      try {
        await api(`/applications/${job.id}`, { method: 'POST', body: JSON.stringify({ status: 'interested' }) });
        notify('Added to application tracker');
        return;
      } catch (e) {
        notify(e.message);
        return;
      }
    }
    const next = saveLocalTrackerStatus(job.id, 'interested');
    setLocalTracker(next);
    notify('Saved to your local application tracker');
  }

  function toggleCompare(jobId) {
    setCompareIds((cur) => {
      if (cur.includes(jobId)) return cur.filter((id) => id !== jobId);
      if (cur.length >= 6) {
        notify('You can compare up to 6 internships at once');
        return cur;
      }
      return [...cur, jobId];
    });
  }

  async function applyClick(job) {
    if (session) api(`/internships/${job.id}/view`, { method: 'POST', body: '{}' }).catch(() => {});
  }

  async function doLogout() {
    clearSession();
    setSession(null);
    setRole('student');
    setSaved([]);
    setPanel('');
    notify('You are signed out');
  }

  async function saveProfileBoth(nextProfile) {
    const savedLocal = saveLocalProfile(nextProfile);
    setStudentProfile(savedLocal);
    if (session) {
      try {
        const p = await api('/profile', { method: 'PUT', body: JSON.stringify(savedLocal) });
        setSession({ ...session, ...p.profile });
      } catch (e) {
        notify(`Saved locally (${e.message})`);
        return;
      }
    }
    notify('Profile & CV context saved — card fit scores updated');
  }

  return (
    <>
      <header className="nav">
        <a className="brand" href="#home">
          <span className="brand-mark"><Sparkles size={18} /></span>
          <span>webxy<span className="brand-light">studio</span></span>
        </a>

        <nav className={mobile ? 'nav-links open' : 'nav-links'}>
          <a className="active" href="#home" onClick={() => setMobile(false)}>Home</a>
          <a href="#listings" onClick={() => setMobile(false)}>Internships</a>
          <a
            href="#categories"
            onClick={() => {
              setCategory('Core Engineering');
              loadJobs(false, { category: 'Core Engineering' });
              setMobile(false);
            }}
          >
            Engineering
          </a>
          <a
            href="#categories"
            onClick={() => {
              setCategory('Pharmacy');
              loadJobs(false, { category: 'Pharmacy' });
              setMobile(false);
            }}
          >
            Pharmacy
          </a>
          <a
            href="#categories"
            onClick={() => {
              setCategory('Government');
              loadJobs(false, { category: 'Government' });
              setMobile(false);
            }}
          >
            Government
          </a>
        </nav>

        <div className="nav-actions">
          <button className="nav-bot" onClick={() => setBotOpen(true)}>
            <Bot size={15} />
            <span>Career Bot</span>
          </button>
          <button className="nav-company" onClick={() => setResumeOpen(true)}>
            <BriefcaseBusiness size={14} /> Resume
          </button>
          <button className="nav-company" onClick={() => setPanel('submit')}>
            For companies <ArrowUpRight size={14} />
          </button>
          <button className="nav-account" onClick={() => setPanel(session ? (role === 'admin' ? 'admin' : 'student') : 'student')}>
            <UserRound size={16} />
            <span>{session ? (role === 'admin' ? 'Admin' : 'My profile') : 'Profile'}</span>
          </button>
          {!session && (
            <button className="nav-account" onClick={() => setPanel('auth')}>
              <span>Sign in</span>
            </button>
          )}
        </div>

        <button className="menu-toggle" onClick={() => setMobile(!mobile)} aria-label="Toggle menu">
          {mobile ? <X /> : <Menu />}
        </button>
      </header>

      <main id="home">
        <section className="hero wrap">
          <div className="hero-copy">
            <div className="eyebrow">
              <span className="eyebrow-dot" /> OPPORTUNITIES FROM ACROSS INDIA
            </div>
            <h1>Find your perfect<br /><span>internship.</span></h1>
            <p className="hero-sub">
              Discover opportunities from trusted sources, build your resume, and start your career.
            </p>
            <form
              className="search-box"
              onSubmit={(e) => {
                e.preventDefault();
                loadJobs();
                document.getElementById('listings')?.scrollIntoView({ behavior: 'smooth' });
              }}
            >
              <Search className="search-icon" size={20} />
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Role, company, skill" aria-label="Search roles" />
              <span className="search-divider" />
              <MapPin size={19} className="location-icon" />
              <input className="location-input" value={location} onChange={(e) => setLocation(e.target.value)} placeholder="City or remote" aria-label="Location" />
              <button className="search-submit" type="submit" disabled={loading}>
                {loading ? 'Searching' : <>Search internships <ArrowRight size={17} /></>}
              </button>
            </form>
          </div>

          <div className="hero-art" aria-hidden="true">
            <div className="art-orbit orbit-one" />
            <div className="art-orbit orbit-two" />
            <div className="art-glow" />
            <div className="art-card art-card-main">
              <div className="art-card-top">
                <span className="art-tag"><span />YOUR NEXT STEP</span>
                <ArrowUpRight size={17} />
              </div>
              <div className="art-avatar"><GraduationCap size={24} /></div>
              <h3>Make your<br />next move.</h3>
              <p>Find a role that fits your future.</p>
              <div className="art-card-foot">
                <span><Globe2 size={13} /> Across India</span>
                <span>Explore roles</span>
              </div>
            </div>
            <div className="float-chip chip-one">
              <span className="chip-icon"><BriefcaseBusiness size={15} /></span>
              <span><strong>One search</strong><small>Multiple sources</small></span>
            </div>
            <div className="float-chip chip-two">
              <span className="chip-check"><ShieldCheck size={16} /></span>
              <span><strong>Reviewed roles</strong><small>Clearly labeled</small></span>
            </div>
            <div className="art-spark spark-one">✳</div>
            <div className="art-spark spark-two">✧</div>
          </div>
        </section>

        <section className="trust-strip">
          <div className="wrap trust-inner">
            <span>SEARCH ACROSS</span>
            <b>Job Boards</b><i />
            <b>Company Pages</b><i />
            <b>Verified Roles</b><i />
            <b>Resume Builder</b>
          </div>
        </section>

        <section className="category-section wrap" id="categories">
          <div className="section-head">
            <div>
              <div className="eyebrow">EXPLORE YOUR FIELD</div>
              <h2>Where do you want to <span>grow?</span></h2>
              <p>Choose a path and browse internships collected from enabled sources.</p>
            </div>
            <a
              className="text-link"
              href="#listings"
              onClick={() => {
                setCategory('');
                loadJobs(false, { category: '' });
              }}
            >
              Browse all roles <ArrowRight size={16} />
            </a>
          </div>
          <div className="category-grid">
            {groups.map((c) => (
              <article className={`category-card ${c.tone} ${category === c.name ? 'selected' : ''}`} key={c.name}>
                <div className="category-top">
                  <span className="category-icon"><c.icon size={21} /></span>
                  <span className="category-kicker">Explore opportunities</span>
                  <button
                    className="category-arrow"
                    onClick={() => {
                      setCategory(c.name);
                      loadJobs(false, { category: c.name });
                    }}
                    aria-label={`Browse ${c.name}`}
                  >
                    <ArrowUpRight size={17} />
                  </button>
                </div>
                <h3>{c.name}<br />internships</h3>
                <p>
                  {c.name === 'Engineering'
                    ? 'Software, data, AI and core engineering.'
                    : c.name === 'Pharmacy'
                    ? 'Clinical, research and pharmaceutical roles.'
                    : 'Public sector and national student programs.'}
                </p>
                <div className="specialties">
                  {c.subs.map((s) => (
                    <button
                      key={s}
                      onClick={() => {
                        setCategory(s);
                        loadJobs(false, { category: s });
                      }}
                    >
                      {s}
                      <ArrowUpRight size={12} />
                    </button>
                  ))}
                </div>
                <button
                  className="category-cta"
                  onClick={() => {
                    setCategory(c.name);
                    loadJobs(false, { category: c.name });
                  }}
                >
                  Explore {c.name.toLowerCase()} <ArrowRight size={15} />
                </button>
              </article>
            ))}
          </div>
        </section>

        {recommendations.length > 0 && (
          <section className="recommend-section wrap">
            <div className="eyebrow">MATCHED TO YOUR SKILLS</div>
            <h2>Recommended for you</h2>
            <div className="recommend-row">
              {recommendations.map((j) => (
                <a href="#listings" key={j.id} onClick={() => setEvalJob(j)}>
                  <Sparkles size={15} />
                  <span>
                    <b>{j.title}</b>
                    <small>{j.company} · Analyze fit</small>
                  </span>
                  <ArrowRight size={15} />
                </a>
              ))}
            </div>
          </section>
        )}

        <section className="listing-section" id="listings">
          <div className="wrap">
            <div className="section-head listing-heading">
              <div>
                <div className="eyebrow">INTERNSHIPS</div>
                <h2>Opportunities worth <span>exploring.</span></h2>
                <p>Browse active internships and check how your skills match each role.</p>
              </div>
              <div className="listing-actions">
                <button className="filter-toggle" onClick={() => setSourcesOpen(true)}>
                  <Globe2 size={16} /> Sources
                </button>
                <button className="filter-toggle" onClick={() => setBotOpen(true)}>
                  <Bot size={16} /> Career Bot
                </button>
                <button className="filter-toggle" onClick={() => document.getElementById('filters')?.classList.toggle('show')}>
                  <Filter size={16} /> Filters <ChevronDown size={15} />
                </button>
                <button
                  className="filter-toggle"
                  onClick={() => setPanel(session ? (role === 'admin' ? 'admin' : 'student') : 'student')}
                >
                  <UserRound size={16} />
                  {role === 'admin' && session ? 'Admin panel' : 'Profile'}
                </button>
              </div>
            </div>

            <div className="quick-chips">
              {[
                { label: 'All live', apply: () => { setCategory(''); setMode('all'); setVerified(false); loadJobs(false, { category: '', mode: 'all', verified: false }); }, active: !category && mode === 'all' && !verified },
                { label: 'Remote', apply: () => { setMode('Remote'); loadJobs(false, { mode: 'Remote' }); }, active: mode === 'Remote' },
                { label: 'Software / AI', apply: () => { setCategory('Software Development'); loadJobs(false, { category: 'Software Development' }); }, active: category === 'Software Development' },
                { label: 'Pharmacy', apply: () => { setCategory('Pharmacy'); loadJobs(false, { category: 'Pharmacy' }); }, active: category === 'Pharmacy' },
                { label: 'Government', apply: () => { setCategory('Government'); loadJobs(false, { category: 'Government' }); }, active: category === 'Government' },
                { label: 'Verified only', apply: () => { const next = !verified; setVerified(next); loadJobs(false, { verified: next }); }, active: verified },
              ].map((chip) => (
                <button key={chip.label} className={`qchip ${chip.active ? 'active' : ''}`} onClick={chip.apply}>
                  {chip.label}
                </button>
              ))}
              <button
                className="qchip qchip-bot"
                onClick={() => {
                  setBotOpen(true);
                  setBotAutoAction({ cmd: '/upskill', nonce: Date.now() });
                }}
              >
                <TrendingUp size={13} /> Skill Gap Radar
              </button>
            </div>

            <div className="filter-panel" id="filters">
              <label>
                Category
                <select value={category} onChange={(e) => setCategory(e.target.value)}>
                  <option value="">All categories</option>
                  {cats.map((c) => <option key={c}>{c}</option>)}
                </select>
              </label>
              <label>
                Work mode
                <select value={mode} onChange={(e) => setMode(e.target.value)}>
                  <option value="all">Any mode</option>
                  <option>Remote</option>
                  <option>Hybrid</option>
                  <option>On-site</option>
                </select>
              </label>
              <label>
                Skills
                <input value={skill} onChange={(e) => setSkill(e.target.value)} placeholder="e.g. Python" />
              </label>
              <label>
                Location
                <input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="City / remote" />
              </label>
              <label>
                Minimum stipend
                <input type="number" value={minStipend} onChange={(e) => setMinStipend(e.target.value)} placeholder="₹ per month" />
              </label>
              <label>
                Duration
                <input value={duration} onChange={(e) => setDuration(e.target.value)} placeholder="e.g. 3 months" />
              </label>
              <label className="check-filter">
                <input type="checkbox" checked={verified} onChange={(e) => setVerified(e.target.checked)} /> Admin verified only
              </label>
              <button className="retry-button" onClick={() => loadJobs()}>
                Apply filters <ArrowRight size={15} />
              </button>
            </div>

            {error ? (
              <div className="empty-state">
                <span className="empty-icon"><Globe2 size={25} /></span>
                <h3>{health?.firestore === false ? 'Firebase setup needed' : 'Could not load listings'}</h3>
                <p>{error}</p>
                <button className="retry-button" onClick={() => loadJobs()}>
                  Try again <ArrowRight size={15} />
                </button>
              </div>
            ) : loading ? (
              <div className="loading-state">
                <span className="spinner" />
                <p>Searching the internship database…</p>
              </div>
            ) : jobs.length === 0 ? (
              <div className="empty-state">
                <span className="empty-icon"><Search size={25} /></span>
                <h3>No internships matched your current filter</h3>
                <p>Try clearing filters, or use the Career Bot to evaluate any external JD you paste.</p>
                <div className="empty-actions">
                  <button
                    className="retry-button"
                    onClick={() => {
                      setQuery('');
                      setCategory('');
                      setLocation('');
                      setMode('all');
                      setSkill('');
                      setVerified(false);
                      loadJobs(false, { query: '', category: '', location: '', mode: 'all', skill: '', verified: false });
                    }}
                  >
                    Reset filters <ArrowRight size={15} />
                  </button>
                  <button className="retry-button" onClick={() => setBotOpen(true)}>
                    Evaluate custom JD <Bot size={15} />
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="results-row">
                  <span>
                    <strong>{total}</strong> live opportunities <span className="result-dot" /> Inactive and expired listings are excluded
                  </span>
                  <span className="results-controls">
                    <button className="refresh-link" onClick={() => loadJobs()}>
                      <ArrowRight size={14} /> Refresh
                    </button>
                    {compareIds.length >= 2 && (
                      <button
                        className="refresh-link"
                        onClick={() => {
                          setBotOpen(true);
                          setBotAutoAction({ cmd: '/compare', nonce: Date.now() });
                        }}
                      >
                        <Scale size={14} /> Compare ({compareIds.length})
                      </button>
                    )}
                    <button
                      className="refresh-link"
                      onClick={() => {
                        const next = !verified;
                        setVerified(next);
                        loadJobs(false, { verified: next });
                      }}
                    >
                      <ShieldCheck size={14} />
                      {verified ? 'All listings' : 'Verified only'}
                    </button>
                  </span>
                </div>

                <div className="jobs-grid">
                  {jobs.map((j) => {
                    const quickFit = computeQuickCardFit(j, effectiveProfile);
                    const isCompared = compareIds.includes(j.id);
                    return (
                      <article className="job-card" key={j.id}>
                        <div className="job-top">
                          <div className="company-logo">
                            {j.companyLogo ? (
                              <img src={j.companyLogo} alt="" />
                            ) : (
                              <span>{String(j.company || '?').slice(0, 1).toUpperCase()}</span>
                            )}
                          </div>
                          <div className="job-badges">
                            {quickFit && (
                              <span className={`fit-badge ${quickFit.score >= 4 ? 'fit-high' : quickFit.score >= 3 ? 'fit-mid' : 'fit-low'}`}>
                                {quickFit.score.toFixed(1)}/5 · {quickFit.band}
                              </span>
                            )}
                            <span className={j.verificationStatus === 'verified' ? 'verified-pill' : 'source-pill'}>
                              {j.verificationStatus === 'verified' ? (
                                <>
                                  <ShieldCheck size={12} /> VERIFIED
                                </>
                              ) : (
                                'OPEN ROLE'
                              )}
                            </span>
                          </div>
                        </div>

                        <div className="job-category">{j.category || 'Internship'}</div>
                        <h3>{j.title}</h3>
                        <div className="job-company">{j.company}</div>

                        {j.skills?.length > 0 && (
                          <div className="card-skills">
                            {j.skills.slice(0, 4).map((sk) => (
                              <span key={sk}>{sk}</span>
                            ))}
                            {j.skills.length > 4 && <span>+{j.skills.length - 4}</span>}
                          </div>
                        )}

                        <div className="job-details">
                          <span><MapPin size={14} />{j.location}</span>
                          <span><Globe2 size={14} />{j.workMode || 'Not specified'}</span>
                          <span><BriefcaseBusiness size={14} />{j.stipend || 'Not specified'}</span>
                          <span><Clock3 size={14} />{j.duration || 'Not specified'}</span>
                          <span>
                            <CalendarDays size={14} />
                            {j.postedAt ? new Date(j.postedAt).toLocaleDateString() : 'Date not listed'}
                          </span>
                        </div>

                        <div className="job-footer">
                          <div className="job-actions">
                            <button
                              className="analyze-btn"
                              title="Analyze role requirements and fit"
                              onClick={() => setEvalJob(j)}
                            >
                              <Bot size={13} /> Analyze
                            </button>
                            <button
                              aria-label="Compare internship"
                              title="Select to compare"
                              onClick={() => toggleCompare(j.id)}
                              className={isCompared ? 'saved' : ''}
                            >
                              <Scale size={14} />
                            </button>
                            <button
                              aria-label="Save internship"
                              onClick={() => toggleSave(j)}
                              className={saved.includes(j.id) ? 'saved' : ''}
                            >
                              <Bookmark size={14} fill={saved.includes(j.id) ? 'currentColor' : 'none'} />
                            </button>
                            <button
                              aria-label="Share internship"
                              onClick={() => {
                                navigator.clipboard?.writeText(j.applyUrl);
                                notify('Application link copied');
                              }}
                            >
                              <Share2 size={14} />
                            </button>
                            <button className="track-btn" title="Add to application tracker" onClick={() => trackJob(j)}>
                              Track
                            </button>
                            <a href={j.applyUrl} target="_blank" rel="noreferrer" onClick={() => applyClick(j)}>
                              Apply <ArrowUpRight size={14} />
                            </a>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>

                {jobs.length < total && (
                  <button className="load-more" disabled={loading} onClick={() => loadJobs(true)}>
                    {loading ? 'Loading…' : 'Load more internships'} <ArrowRight size={15} />
                  </button>
                )}
              </>
            )}
          </div>
        </section>

        <section className="bottom-cta wrap">
          <div className="cta-icon"><Building2 size={22} /></div>
          <div>
            <div className="eyebrow">FOR EMPLOYERS</div>
            <h2>Share an internship opening.</h2>
            <p>Company submissions stay pending until an admin reviews them.</p>
          </div>
          <button className="cta-button" onClick={() => setPanel('submit')}>
            Submit a role <ArrowRight size={16} />
          </button>
          <div className="cta-decoration" />
        </section>
      </main>

      <footer>
        <div className="wrap footer-top">
          <a className="brand" href="#home">
            <span className="brand-mark"><Sparkles size={18} /></span>
            <span>webxy<span className="brand-light">studio</span></span>
          </a>
          <p>Opportunities from trusted sources, in one place.</p>
          <nav>
            <a href="#home">About</a>
            <a href="mailto:hello@webxystudio.com">Contact</a>
            <a href="#privacy">Privacy</a>
            <a href="#terms">Terms</a>
          </nav>
        </div>
        <div className="wrap footer-bottom">
          <span>© 2026 Webxy Studio. All rights reserved.</span>
          <span className="footer-note"><span className="eyebrow-dot" /> Built for your next beginning</span>
        </div>
      </footer>

      {toast && <div className="toast">{toast}</div>}

      {evalJob && (
        <EvaluationModal
          job={evalJob}
          profile={effectiveProfile}
          onClose={() => setEvalJob(null)}
          onTrack={trackJob}
          onOpenProfile={() => {
            setEvalJob(null);
            setPanel('student');
          }}
          notify={notify}
        />
      )}

      <CareerBotDrawer
        open={botOpen}
        onClose={() => setBotOpen(false)}
        jobs={jobs}
        selectedCompareIds={compareIds}
        profile={effectiveProfile}
        autoAction={botAutoAction}
        onOpenEval={(jobObj) => {
          setBotOpen(false);
          setEvalJob(jobObj);
        }}
        notify={notify}
      />

      {sourcesOpen && (
        <SourcesModal
          onClose={() => setSourcesOpen(false)}
          onRefreshed={() => loadJobs()}
          notify={notify}
        />
      )}

      {resumeOpen && (
        <ResumeStudioModal
          profile={effectiveProfile}
          jobs={jobs}
          onApplyProfile={(next) => saveProfileBoth(next)}
          onClose={() => setResumeOpen(false)}
          notify={notify}
        />
      )}

      {panel && (
        <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) setPanel(''); }}>
          <div className="modal">
            <button className="modal-close" onClick={() => setPanel('')}>
              <X size={18} />
            </button>
            {panel === 'auth' ? (
              <AuthForm
                onDone={async (s) => {
                  setSession(s);
                  try {
                    const me = await api('/session');
                    setRole(me.role);
                    setSession({ ...s, ...me });
                    notify('Welcome to Webxy Studio');
                    setPanel('');
                  } catch (e) {
                    notify(e.message);
                  }
                }}
              />
            ) : panel === 'submit' ? (
              <CompanyForm
                onDone={(msg) => {
                  notify(msg);
                  setPanel('');
                }}
              />
            ) : panel === 'student' ? (
              <StudentPanel
                session={session}
                profileData={effectiveProfile}
                jobs={jobs}
                saved={saved}
                localTracker={localTracker}
                onSave={saveProfileBoth}
                onOpenResumeStudio={() => {
                  setPanel('');
                  setResumeOpen(true);
                }}
                onOpenAuth={() => setPanel('auth')}
                onLogout={doLogout}
                notify={notify}
              />
            ) : panel === 'admin' ? (
              <AdminPanel notify={notify} />
            ) : null}
          </div>
        </div>
      )}
    </>
  );
}

function AuthForm({ onDone }) {
  const [mode, setMode] = useState('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  return (
    <form
      className="modal-form"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError('');
        try {
          const s = mode === 'signup' ? await signUp(email, password, name) : await signIn(email, password);
          await onDone(s);
        } catch (x) {
          setError(x.message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <div className="eyebrow">STUDENT ACCOUNT</div>
      <h2>{mode === 'signup' ? 'Create your account' : 'Welcome back'}</h2>
      <p>Save roles and sync your Career-Ops profile across sessions.</p>
      {mode === 'signup' && (
        <label>
          Your name
          <input required value={name} onChange={(e) => setName(e.target.value)} />
        </label>
      )}
      <label>
        Email
        <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
      </label>
      <label>
        Password
        <input type="password" required minLength="6" value={password} onChange={(e) => setPassword(e.target.value)} />
      </label>
      {error && <p className="form-error">{error}</p>}
      <button className="search-submit" disabled={busy}>
        {busy ? 'Please wait' : mode === 'signup' ? 'Create account' : 'Sign in'} <ArrowRight size={16} />
      </button>
      <button type="button" className="text-link" onClick={() => setMode(mode === 'signup' ? 'signin' : 'signup')}>
        {mode === 'signup' ? 'Already have an account? Sign in' : 'New here? Create an account'}
      </button>
    </form>
  );
}

function CompanyForm({ onDone }) {
  const [form, setForm] = useState({
    title: '',
    company: '',
    category: 'Software Development',
    location: '',
    workMode: 'Remote',
    stipend: '',
    duration: '',
    eligibility: '',
    skills: '',
    description: '',
    applyUrl: '',
    deadline: '',
    contactEmail: '',
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const put = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  return (
    <form
      className="modal-form"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError('');
        try {
          const d = await api('/companies/submissions', {
            method: 'POST',
            body: JSON.stringify({
              ...form,
              skills: form.skills.split(',').map((s) => s.trim()).filter(Boolean),
            }),
          });
          onDone(d.message);
        } catch (x) {
          setError(x.message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <div className="eyebrow">COMPANY SUBMISSION</div>
      <h2>Submit an internship</h2>
      <p>Listings are reviewed by Webxy Studio before they appear.</p>
      <div className="form-grid">
        <label>Role title<input required value={form.title} onChange={(e) => put('title', e.target.value)} /></label>
        <label>Company<input required value={form.company} onChange={(e) => put('company', e.target.value)} /></label>
        <label>Category<select value={form.category} onChange={(e) => put('category', e.target.value)}>{cats.map((c) => <option key={c}>{c}</option>)}</select></label>
        <label>Location<input required value={form.location} onChange={(e) => put('location', e.target.value)} /></label>
        <label>Work mode<select value={form.workMode} onChange={(e) => put('workMode', e.target.value)}><option>Remote</option><option>Hybrid</option><option>On-site</option></select></label>
        <label>Stipend<input value={form.stipend} onChange={(e) => put('stipend', e.target.value)} /></label>
        <label>Duration<input value={form.duration} onChange={(e) => put('duration', e.target.value)} /></label>
        <label>Deadline<input type="date" value={form.deadline} onChange={(e) => put('deadline', e.target.value)} /></label>
        <label>Contact email<input required type="email" value={form.contactEmail} onChange={(e) => put('contactEmail', e.target.value)} /></label>
        <label>Application link<input required type="url" value={form.applyUrl} onChange={(e) => put('applyUrl', e.target.value)} placeholder="https://" /></label>
        <label className="span-all">Required skills<input value={form.skills} onChange={(e) => put('skills', e.target.value)} placeholder="Java, SQL, React" /></label>
        <label className="span-all">Description<textarea rows="3" value={form.description} onChange={(e) => put('description', e.target.value)} /></label>
      </div>
      {error && <p className="form-error">{error}</p>}
      <button className="search-submit" disabled={busy}>
        {busy ? 'Submitting' : 'Submit for review'} <ArrowRight size={16} />
      </button>
    </form>
  );
}

function StudentPanel({ session, profileData, jobs, saved, localTracker, onSave, onOpenResumeStudio, onOpenAuth, onLogout, notify }) {
  const [profile, setProfile] = useState(profileData);
  const [skills, setSkills] = useState((profileData?.skills || []).join(', '));
  const [targetRoles, setTargetRoles] = useState((profileData?.targetRoles || []).join(', '));
  const [savedJobs, setSavedJobs] = useState([]);
  const [recent, setRecent] = useState([]);
  const [apps, setApps] = useState([]);
  const [radar, setRadar] = useState(null);
  const [importing, setImporting] = useState(false);

  async function importResumeFile(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setImporting(true);
    try {
      const base64 = await fileToBase64(file);
      const res = await api('/resume/parse', {
        method: 'POST',
        body: JSON.stringify({ filename: file.name, mimeType: file.type, base64 }),
      });
      const parsed = res.profile || {};
      const merged = {
        ...profile,
        ...parsed,
        skills: (parsed.skills || []).length ? parsed.skills : profile.skills,
      };
      setProfile(merged);
      setSkills((merged.skills || []).join(', '));
      onSave(merged);
      notify?.(`Collected profile info from ${file.name}`);
    } catch (err) {
      notify?.(err.message);
    } finally {
      setImporting(false);
      e.target.value = '';
    }
  }

  useEffect(() => {
    setProfile(profileData);
    setSkills((profileData?.skills || []).join(', '));
    setTargetRoles((profileData?.targetRoles || []).join(', '));
  }, [profileData]);

  useEffect(() => {
    setSavedJobs(jobs.filter((j) => saved.includes(j.id)));
    if (session) {
      api('/applications').then((d) => setApps(d.applications || [])).catch(() => {});
      api('/internships/recent').then((d) => setRecent(d.jobs || [])).catch(() => {});
    }
    api('/bot/upskill', { method: 'POST', body: JSON.stringify({ profile: profileData }) })
      .then((d) => setRadar(d.radar))
      .catch(() => {});
  }, [session, jobs, saved]);

  const trackerRows = session
    ? apps
    : Object.entries(localTracker).map(([id, val]) => ({ id, status: val.status }));

  return (
    <div className="dashboard-panel">
      <div className="eyebrow">STUDENT PROFILE</div>
      <h2>Your Profile &amp; Resume</h2>
      <p>
        {session?.email
          ? `Signed in as ${session.email}`
          : 'Saved locally in your browser to power role matching and resume exports.'}
      </p>

      <div className="admin-actions">
        <label className="upload-pill-btn">
          <span>{importing ? 'Extracting file…' : 'Upload PDF / Word (.docx)'}</span>
          <input
            type="file"
            accept=".pdf,.docx,.txt,.md,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            onChange={importResumeFile}
            disabled={importing}
            hidden
          />
        </label>
        <button type="button" className="filter-toggle" onClick={onOpenResumeStudio}>
          Build &amp; Download Resume (.pdf / .docx)
        </button>
      </div>

      <div className="form-grid">
        <label>
          Full name
          <input value={profile.name || ''} onChange={(e) => setProfile({ ...profile, name: e.target.value })} placeholder="Your name" />
        </label>
        <label>
          Degree / Branch / Year
          <input value={profile.degree || ''} onChange={(e) => setProfile({ ...profile, degree: e.target.value })} placeholder="e.g. B.Tech CSE, 3rd Year" />
        </label>
        <label>
          Preferred work mode
          <select value={profile.preferredMode || 'all'} onChange={(e) => setProfile({ ...profile, preferredMode: e.target.value })}>
            <option value="all">Any</option>
            <option value="Remote">Remote</option>
            <option value="Hybrid">Hybrid</option>
            <option value="On-site">On-site</option>
          </select>
        </label>
        <label>
          Minimum stipend (₹/month)
          <input type="number" value={profile.minStipend || ''} onChange={(e) => setProfile({ ...profile, minStipend: e.target.value })} placeholder="e.g. 10000" />
        </label>
      </div>

      <label>
        Skills (comma separated)
        <input value={skills} onChange={(e) => setSkills(e.target.value)} placeholder="React, Node.js, Python, SQL" />
      </label>
      <label>
        Target roles / archetypes (comma separated)
        <input value={targetRoles} onChange={(e) => setTargetRoles(e.target.value)} placeholder="Software Development, AI / ML, Backend Intern" />
      </label>
      <label>
        Key project highlights (grounded proof points)
        <textarea rows={2} value={profile.projects || ''} onChange={(e) => setProfile({ ...profile, projects: e.target.value })} placeholder="Built an Express + React job tracker serving 200+ listings..." />
      </label>
      <label>
        Resume / CV text (optional, improves Block B &amp; ATS matching)
        <textarea rows={4} value={profile.cvText || ''} onChange={(e) => setProfile({ ...profile, cvText: e.target.value })} placeholder="Paste plain text of your CV here..." />
      </label>

      <button
        className="search-submit"
        onClick={() =>
          onSave({
            ...profile,
            skills: skills.split(',').map((x) => x.trim()).filter(Boolean),
            targetRoles: targetRoles.split(',').map((x) => x.trim()).filter(Boolean),
          })
        }
      >
        Save profile &amp; update fit scores <Check size={16} />
      </button>

      {radar?.gaps?.length > 0 && (
        <>
          <h3>Skill Gap Radar ({radar.evaluatedCount} roles scanned)</h3>
          <div className="radar-mini">
            {radar.gaps.slice(0, 6).map((g) => (
              <div key={g.skill} className="radar-row">
                <span>{g.skill}</span>
                <small>{g.tier} · {g.count} roles</small>
              </div>
            ))}
          </div>
        </>
      )}

      <h3>Saved internships ({saved.length})</h3>
      {savedJobs.length === 0 ? (
        <p className="small-job">Click the bookmark icon on any internship card to save it here.</p>
      ) : (
        savedJobs.map((j) => <p className="small-job" key={j.id}>{j.title} · {j.company}</p>)
      )}
      {session && (
        <>
          <h3>Recently viewed ({recent.length})</h3>
          {recent.map((j) => <p className="small-job" key={j.id}>{j.title} · {j.company}</p>)}
        </>
      )}

      <h3>Application tracker ({trackerRows.length})</h3>
      {trackerRows.length === 0 ? (
        <p className="small-job">Click "Track" on any listing card to add it to your pipeline.</p>
      ) : (
        trackerRows.map((a) => {
          const matchedJob = jobs.find((j) => j.id === a.id);
          return (
            <label className="application-status" key={a.id}>
              <span>{matchedJob ? `${matchedJob.title} · ${matchedJob.company}` : a.id.slice(0, 14)}</span>
              <select
                value={a.status}
                onChange={async (e) => {
                  const status = e.target.value;
                  if (session) {
                    await api(`/applications/${a.id}`, { method: 'POST', body: JSON.stringify({ status }) });
                    setApps((cur) => cur.map((x) => (x.id === a.id ? { ...x, status } : x)));
                  } else {
                    saveLocalTrackerStatus(a.id, status);
                  }
                }}
              >
                <option>interested</option>
                <option>applied</option>
                <option>interviewing</option>
                <option>offer</option>
                <option>closed</option>
              </select>
            </label>
          );
        })
      )}

      {session ? (
        <button className="text-link" onClick={onLogout}>Sign out</button>
      ) : (
        <button className="text-link" onClick={onOpenAuth}>Sign in to sync profile across devices →</button>
      )}
    </div>
  );
}

function AdminPanel({ notify }) {
  const [data, setData] = useState(null);
  const [pending, setPending] = useState([]);
  const [listings, setListings] = useState([]);
  const [sourceErrors, setSourceErrors] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({
    title: '',
    company: '',
    category: 'Software Development',
    location: 'India',
    workMode: 'Remote',
    stipend: '',
    duration: '',
    eligibility: '',
    skills: '',
    description: '',
    applyUrl: '',
    deadline: '',
  });

  const load = () =>
    Promise.all([api('/admin/overview'), api('/admin/submissions'), api('/admin/internships'), api('/admin/errors')])
      .then(([a, b, c, d]) => {
        setData(a);
        setPending(b.submissions || []);
        setListings(c.jobs || []);
        setSourceErrors(d.errors || []);
      })
      .catch((e) => setError(e.message));

  useEffect(() => {
    load();
  }, []);

  async function review(id, status) {
    try {
      await api(`/admin/submissions/${id}/review`, { method: 'POST', body: JSON.stringify({ status }) });
      notify(`Submission ${status}`);
      load();
    } catch (e) {
      setError(e.message);
    }
  }

  async function addJob(e) {
    e.preventDefault();
    setBusy(true);
    try {
      await api('/admin/internships', {
        method: 'POST',
        body: JSON.stringify({ ...form, skills: form.skills.split(',').map((x) => x.trim()).filter(Boolean) }),
      });
      notify('Verified internship added');
      setShowAdd(false);
      setForm({ ...form, title: '', company: '', applyUrl: '' });
      load();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="dashboard-panel">
      <div className="eyebrow">ADMINISTRATION</div>
      <h2>Review &amp; manage</h2>
      {error && <p className="form-error">{error}</p>}
      {data && (
        <div className="stats-grid">
          <div><b>{data.total}</b><small>Total listings</small></div>
          <div><b>{data.active}</b><small>Active</small></div>
          <div><b>{data.expired}</b><small>Expired</small></div>
          <div><b>{data.pending}</b><small>Pending submissions</small></div>
        </div>
      )}
      <div className="admin-actions">
        <button
          className="search-submit"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              const d = await api('/admin/refresh', { method: 'POST', body: '{}' });
              notify(`Refresh complete · ${d.records} listings`);
              await load();
            } catch (e) {
              setError(e.message);
            } finally {
              setBusy(false);
            }
          }}
        >
          {busy ? 'Refreshing sources' : 'Refresh all sources'} <ArrowRight size={16} />
        </button>
        <button className="filter-toggle" onClick={() => setShowAdd(!showAdd)}>Add verified internship</button>
      </div>
      {showAdd && (
        <form className="admin-add form-grid" onSubmit={addJob}>
          {['title', 'company', 'location', 'applyUrl', 'stipend', 'duration', 'eligibility', 'deadline'].map((key) => (
            <label key={key}>
              {key === 'applyUrl' ? 'Original application URL' : key[0].toUpperCase() + key.slice(1)}
              <input
                required={['title', 'company', 'applyUrl'].includes(key)}
                type={key === 'deadline' ? 'date' : key === 'applyUrl' ? 'url' : 'text'}
                value={form[key]}
                onChange={(e) => setForm({ ...form, [key]: e.target.value })}
              />
            </label>
          ))}
          <label>Category<select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>{cats.map((c) => <option key={c}>{c}</option>)}</select></label>
          <label>Work mode<select value={form.workMode} onChange={(e) => setForm({ ...form, workMode: e.target.value })}><option>Remote</option><option>Hybrid</option><option>On-site</option></select></label>
          <label className="span-all">Skills, comma separated<input value={form.skills} onChange={(e) => setForm({ ...form, skills: e.target.value })} /></label>
          <label className="span-all">Description<textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></label>
          <button className="search-submit">Add and mark verified</button>
        </form>
      )}
      <h3>Source health &amp; API usage</h3>
      <div className="source-status">
        {(data?.sources || []).map((s) => (
          <div key={s.id}>
            <span>{s.source}</span>
            <b className={`status-${s.status}`}>{s.status}</b>
            <small>{s.error || `${s.internships || 0} internships · ${s.requestsTotal || 0} API requests total`}</small>
          </div>
        ))}
      </div>
      <h3>Recent source error logs</h3>
      {sourceErrors.length === 0 ? <p>No source errors recorded.</p> : sourceErrors.slice(0, 10).map((e) => <p className="small-job" key={e.id}>{e.source} · {e.message}</p>)}
      <h3>Pending company submissions</h3>
      {pending.length === 0 ? (
        <p>No pending submissions.</p>
      ) : (
        pending.map((s) => (
          <div className="submission-row" key={s.id}>
            <b>{s.title}</b>
            <span>{s.company} · {s.location} · {s.contactEmail}</span>
            <a href={s.applyUrl} target="_blank" rel="noreferrer">Open apply link</a>
            <div>
              <button onClick={() => review(s.id, 'approved')}>Approve &amp; verify</button>
              <button onClick={() => review(s.id, 'rejected')}>Reject</button>
            </div>
          </div>
        ))
      )}
      <h3>Recent listings · verification</h3>
      <div className="source-status">
        {listings.slice(0, 30).map((j) => (
          <div key={j.id}>
            <span>{j.title} · {j.company}</span>
            <b className={`status-${j.verificationStatus}`}>{j.verificationStatus}</b>
            <small>{j.source} · {j.location}</small>
            {j.verificationStatus === 'verified' ? (
              <button onClick={async () => { await api(`/admin/internships/${j.id}`, { method: 'PATCH', body: JSON.stringify({ verificationStatus: 'unverified' }) }); load(); }}>Unverify</button>
            ) : (
              <button onClick={async () => { await api(`/admin/internships/${j.id}`, { method: 'PATCH', body: JSON.stringify({ verificationStatus: 'verified' }) }); load(); }}>Verify</button>
            )}
            <button onClick={async () => { const title = prompt('Edit internship title:', j.title); if (title && title !== j.title) { await api(`/admin/internships/${j.id}`, { method: 'PATCH', body: JSON.stringify({ title }) }); load(); } }}>Edit</button>
            <button onClick={async () => { if (confirm('Deactivate this internship listing?')) { await api(`/admin/internships/${j.id}`, { method: 'DELETE' }); load(); } }}>Deactivate</button>
          </div>
        ))}
      </div>
    </div>
  );
}

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
