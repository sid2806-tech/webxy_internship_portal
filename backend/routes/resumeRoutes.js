import { Router } from 'express';
import { asyncHandler } from '../middleware/asyncHandler.js';
import {
  extractDocumentText,
  extractStructuredStudentInfo,
  generateResumeDocxBuffer,
  generateResumePdfBuffer,
  tailorResumeContent,
} from '../lib/resumeService.js';

export const resumeRoutes = Router();

function safeSlug(name) {
  return String(name || 'Webxy-Resume')
    .trim()
    .replace(/[^a-z0-9_-]+/gi, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60) || 'Webxy-Resume';
}

resumeRoutes.post('/parse', asyncHandler(async (req, res) => {
  const { filename = 'resume.pdf', mimeType = '', base64 = '', rawText = '' } = req.body || {};

  let text = String(rawText || '').trim();
  if (!text) {
    if (!base64 || typeof base64 !== 'string') {
      return res.status(400).json({ error: 'Upload a .pdf, .docx, .txt, or .md file.' });
    }
    const cleanB64 = base64.includes(',') ? base64.split(',').pop() : base64;
    const buffer = Buffer.from(cleanB64, 'base64');
    if (buffer.length > 6 * 1024 * 1024) {
      return res.status(400).json({ error: 'File exceeds 6 MB limit.' });
    }
    try {
      text = await extractDocumentText({ filename, mimeType, buffer });
    } catch (err) {
      return res.status(400).json({ error: err.message });
    }
  }

  const parsed = await extractStructuredStudentInfo(text);
  res.json({
    filename,
    text,
    profile: parsed.profile,
    aiProvider: parsed.aiProvider,
    aiModel: parsed.aiModel,
  });
}));

resumeRoutes.post('/tailor', asyncHandler(async (req, res) => {
  const { resume = {}, job = null } = req.body || {};
  const result = await tailorResumeContent(resume, job);
  res.json(result);
}));

resumeRoutes.post('/export/pdf', asyncHandler(async (req, res) => {
  const { resume = {}, style = 'modern' } = req.body || {};
  const buffer = await generateResumePdfBuffer(resume, style);
  const fname = `${safeSlug(resume.name)}-Resume.pdf`;
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${fname}"`);
  res.send(buffer);
}));

resumeRoutes.post('/export/docx', asyncHandler(async (req, res) => {
  const { resume = {}, style = 'modern' } = req.body || {};
  const buffer = await generateResumeDocxBuffer(resume, style);
  const fname = `${safeSlug(resume.name)}-Resume.docx`;
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  res.setHeader('Content-Disposition', `attachment; filename="${fname}"`);
  res.send(buffer);
}));
