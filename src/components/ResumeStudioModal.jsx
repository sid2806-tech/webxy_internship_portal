import React, { useMemo, useState } from 'react';
import {
  Download,
  FileText,
  FileUp,
  Sparkles,
  UserCheck,
  X,
} from 'lucide-react';
import { api } from '../auth.js';
import { fileToBase64 } from '../lib/studentWorkspace.js';

const API_BASE = (import.meta.env.VITE_API_BASE || '/api').replace(/\/$/, '');

export function ResumeStudioModal({ profile, jobs = [], onApplyProfile, onClose, notify }) {
  const [form, setForm] = useState({
    name: profile?.name || '',
    targetRole: profile?.targetRole || profile?.targetRoles?.[0] || profile?.degree || '',
    email: profile?.email || '',
    phone: profile?.phone || '',
    location: profile?.location || '',
    linkedin: profile?.linkedin || '',
    github: profile?.github || '',
    degree: profile?.degree || '',
    summary: profile?.summary || '',
    skillsText: (profile?.skills || []).join(', '),
    experienceText: profile?.experienceText || '',
    projects: profile?.projects || '',
    educationText: profile?.educationText || profile?.degree || '',
    achievementsText: profile?.achievementsText || '',
  });
  const [style, setStyle] = useState('modern');
  const [targetJobId, setTargetJobId] = useState('');
  const [uploading, setUploading] = useState(false);
  const [tailoring, setTailoring] = useState(false);
  const [exporting, setExporting] = useState('');
  const [parseNote, setParseNote] = useState('');
  const [error, setError] = useState('');

  const skillsList = useMemo(
    () => form.skillsText.split(',').map((s) => s.trim()).filter(Boolean),
    [form.skillsText]
  );

  function buildPayload() {
    const cvText = [
      form.name,
      form.targetRole,
      form.summary,
      skillsList.length ? `Skills: ${skillsList.join(', ')}` : '',
      form.experienceText ? `Experience:\n${form.experienceText}` : '',
      form.projects ? `Projects:\n${form.projects}` : '',
      form.educationText ? `Education:\n${form.educationText}` : '',
      form.achievementsText ? `Achievements:\n${form.achievementsText}` : '',
    ]
      .filter(Boolean)
      .join('\n\n');

    return {
      ...profile,
      name: form.name,
      targetRole: form.targetRole,
      email: form.email,
      phone: form.phone,
      location: form.location,
      linkedin: form.linkedin,
      github: form.github,
      degree: form.degree || form.educationText.split('\n')[0] || '',
      summary: form.summary,
      skills: skillsList,
      experienceText: form.experienceText,
      projects: form.projects,
      educationText: form.educationText,
      achievementsText: form.achievementsText,
      cvText,
    };
  }

  async function handleFileUpload(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError('');
    setParseNote('');
    try {
      const base64 = await fileToBase64(file);
      const res = await api('/resume/parse', {
        method: 'POST',
        body: JSON.stringify({
          filename: file.name,
          mimeType: file.type,
          base64,
        }),
      });
      const p = res.profile || {};
      const nextForm = {
        name: p.name || form.name,
        targetRole: p.targetRole || form.targetRole,
        email: p.email || form.email,
        phone: p.phone || form.phone,
        location: p.location || form.location,
        linkedin: p.linkedin || form.linkedin,
        github: p.github || form.github,
        degree: p.degree || form.degree,
        summary: p.summary || form.summary,
        skillsText: (p.skills || []).length ? p.skills.join(', ') : form.skillsText,
        experienceText: p.experienceText || form.experienceText,
        projects: p.projects || form.projects,
        educationText: p.educationText || p.degree || form.educationText,
        achievementsText: p.achievementsText || form.achievementsText,
      };
      setForm(nextForm);
      onApplyProfile?.({
        ...profile,
        ...p,
        skills: p.skills || skillsList,
      });
      setParseNote(`Extracted profile details from ${file.name}`);
      notify?.(`Imported info from ${file.name} and updated fit scores`);
    } catch (err) {
      setError(err.message);
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  }

  async function handleTailor() {
    setTailoring(true);
    setError('');
    try {
      const selectedJob = jobs.find((j) => j.id === targetJobId) || null;
      const res = await api('/resume/tailor', {
        method: 'POST',
        body: JSON.stringify({
          resume: buildPayload(),
          job: selectedJob,
        }),
      });
      setForm((f) => ({
        ...f,
        summary: res.summary || f.summary,
        projects: res.projects || f.projects,
        experienceText: res.experienceText || f.experienceText,
      }));
      notify?.('Resume tailored for your selected role');
    } catch (err) {
      setError(err.message);
    } finally {
      setTailoring(false);
    }
  }

  async function handleDownload(format) {
    setExporting(format);
    setError('');
    try {
      const payload = buildPayload();
      onApplyProfile?.(payload);
      const response = await fetch(`${API_BASE}/resume/export/${format}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ resume: payload, style }),
      });
      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error || `Export failed (HTTP ${response.status})`);
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const baseName = (form.name || 'Webxy-Resume').trim().replace(/[^a-z0-9_-]+/gi, '-');
      a.href = url;
      a.download = `${baseName}-Resume.${format}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      notify?.(`Downloaded ${a.download}`);
    } catch (err) {
      setError(err.message);
    } finally {
      setExporting('');
    }
  }

  return (
    <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal modal-xl eval-modal">
        <button className="modal-close" onClick={onClose} aria-label="Close Resume Studio">
          <X size={18} />
        </button>

        <div className="eval-head">
          <div>
            <div className="eyebrow"><FileText size={12} /> RESUME BUILDER</div>
            <h2>Import PDF / Word or Build &amp; Download Resume</h2>
            <p className="eval-sub">
              Upload an existing .pdf or .docx resume to fill your profile, or build a fresh resume and download as PDF or Word.
            </p>
          </div>
          <label className="upload-pill-btn">
            <FileUp size={15} />
            <span>{uploading ? 'Extracting…' : 'Upload PDF / Word (.docx)'}</span>
            <input
              type="file"
              accept=".pdf,.docx,.txt,.md,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              onChange={handleFileUpload}
              disabled={uploading}
              hidden
            />
          </label>
        </div>

        {parseNote && <div className="signal-row sig-good">{parseNote}</div>}
        {error && <div className="form-error">{error}</div>}

        <div className="resume-toolbar">
          <div className="resume-tailor-group">
            <select value={targetJobId} onChange={(e) => setTargetJobId(e.target.value)}>
              <option value="">Tailor to general internship target…</option>
              {jobs.slice(0, 30).map((j) => (
                <option key={j.id} value={j.id}>{j.title} · {j.company}</option>
              ))}
            </select>
            <button type="button" className="retry-button" onClick={handleTailor} disabled={tailoring}>
              <Sparkles size={13} /> {tailoring ? 'Tailoring…' : 'Tailor with AI'}
            </button>
          </div>

          <div className="resume-export-group">
            <select value={style} onChange={(e) => setStyle(e.target.value)} aria-label="Resume style">
              <option value="modern">Modern Webxy Style</option>
              <option value="classic">Classic ATS Navy</option>
            </select>
            <button
              type="button"
              className="filter-toggle"
              onClick={() => {
                onApplyProfile?.(buildPayload());
                notify?.('Saved resume info to Profile & updated card fit scores');
              }}
            >
              <UserCheck size={14} /> Save to Profile
            </button>
            <button
              type="button"
              className="filter-toggle"
              onClick={() => handleDownload('docx')}
              disabled={Boolean(exporting)}
            >
              <Download size={14} /> {exporting === 'docx' ? 'Exporting…' : 'Word (.docx)'}
            </button>
            <button
              type="button"
              className="search-submit"
              onClick={() => handleDownload('pdf')}
              disabled={Boolean(exporting)}
            >
              <Download size={14} /> {exporting === 'pdf' ? 'Exporting…' : 'Download PDF'}
            </button>
          </div>
        </div>

        <div className="resume-studio-grid">
          <div className="resume-form-col">
            <div className="form-grid">
              <label>Full name<input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Asha Sharma" /></label>
              <label>Target role / Headline<input value={form.targetRole} onChange={(e) => setForm({ ...form, targetRole: e.target.value })} placeholder="Software Development Intern" /></label>
              <label>Email<input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="asha@example.com" /></label>
              <label>Phone<input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="+91 98..." /></label>
              <label>Location<input value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} placeholder="Bengaluru, India" /></label>
              <label>Degree / Branch<input value={form.degree} onChange={(e) => setForm({ ...form, degree: e.target.value })} placeholder="B.Tech CSE (2027)" /></label>
              <label>LinkedIn URL<input value={form.linkedin} onChange={(e) => setForm({ ...form, linkedin: e.target.value })} placeholder="https://linkedin.com/in/..." /></label>
              <label>GitHub / Portfolio<input value={form.github} onChange={(e) => setForm({ ...form, github: e.target.value })} placeholder="https://github.com/..." /></label>
            </div>
            <label>Professional Summary<textarea rows={2} value={form.summary} onChange={(e) => setForm({ ...form, summary: e.target.value })} placeholder="Final-year CS student skilled in React, Node.js, and SQL..." /></label>
            <label>Skills (comma separated)<input value={form.skillsText} onChange={(e) => setForm({ ...form, skillsText: e.target.value })} placeholder="React, Node.js, Python, SQL, Git" /></label>
            <label>Experience / Internships (one bullet per line)<textarea rows={3} value={form.experienceText} onChange={(e) => setForm({ ...form, experienceText: e.target.value })} placeholder="Built REST APIs at..." /></label>
            <label>Projects (one bullet per line)<textarea rows={3} value={form.projects} onChange={(e) => setForm({ ...form, projects: e.target.value })} placeholder="Webxy Internship Aggregator — Built React + Express search..." /></label>
            <label>Education<textarea rows={2} value={form.educationText} onChange={(e) => setForm({ ...form, educationText: e.target.value })} placeholder="B.Tech Computer Science, XYZ University (2023–2027) · CGPA 8.6" /></label>
            <label>Certifications &amp; Achievements<textarea rows={2} value={form.achievementsText} onChange={(e) => setForm({ ...form, achievementsText: e.target.value })} placeholder="Smart India Hackathon Finalist" /></label>
          </div>

          <div className={`resume-preview-col style-${style}`} aria-label="Live Resume Preview">
            <div className="rp-header">
              <h3>{form.name || 'Your Name'}</h3>
              {form.targetRole && <div className="rp-role">{form.targetRole}</div>}
              <div className="rp-contact">
                {[form.email, form.phone, form.location, form.linkedin, form.github].filter(Boolean).join('  |  ') ||
                  'email@example.com  |  City, India'}
              </div>
            </div>

            {form.summary && (
              <section className="rp-sec">
                <h4>PROFESSIONAL SUMMARY</h4>
                <p>{form.summary}</p>
              </section>
            )}

            {skillsList.length > 0 && (
              <section className="rp-sec">
                <h4>TECHNICAL &amp; CORE SKILLS</h4>
                <p>{skillsList.join('  •  ')}</p>
              </section>
            )}

            {form.experienceText.trim() && (
              <section className="rp-sec">
                <h4>EXPERIENCE &amp; INTERNSHIPS</h4>
                <ul>
                  {form.experienceText.split(/\r?\n/).filter(Boolean).map((l, i) => (
                    <li key={i}>{l.replace(/^[•\-–—*]\s*/, '')}</li>
                  ))}
                </ul>
              </section>
            )}

            {form.projects.trim() && (
              <section className="rp-sec">
                <h4>PROJECTS</h4>
                <ul>
                  {form.projects.split(/\r?\n/).filter(Boolean).map((l, i) => (
                    <li key={i}>{l.replace(/^[•\-–—*]\s*/, '')}</li>
                  ))}
                </ul>
              </section>
            )}

            {(form.educationText.trim() || form.degree.trim()) && (
              <section className="rp-sec">
                <h4>EDUCATION</h4>
                {(form.educationText || form.degree).split(/\r?\n/).filter(Boolean).map((l, i) => (
                  <p key={i}>{l}</p>
                ))}
              </section>
            )}

            {form.achievementsText.trim() && (
              <section className="rp-sec">
                <h4>CERTIFICATIONS &amp; ACHIEVEMENTS</h4>
                <ul>
                  {form.achievementsText.split(/\r?\n/).filter(Boolean).map((l, i) => (
                    <li key={i}>{l.replace(/^[•\-–—*]\s*/, '')}</li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
