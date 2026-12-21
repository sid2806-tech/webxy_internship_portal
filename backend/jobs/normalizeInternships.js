const clean = (value, max=4000) => typeof value === 'string' ? value.trim().slice(0,max) : '';
const norm = value => clean(value,400).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
const hash = value => { let h=2166136261; for (const c of value) { h^=c.charCodeAt(0); h=Math.imul(h,16777619); } return (h>>>0).toString(16); };
export function normalizeJob(raw, source) {
  const title=clean(raw.title,240), company=clean(raw.company,180), applyUrl=clean(raw.applyUrl,1500), location=clean(raw.location,240);
  if (!title || !company || !applyUrl || !/^https:\/\//i.test(applyUrl)) return null;
  let url; try { url=new URL(applyUrl); if (!['http:','https:'].includes(url.protocol)) return null; } catch { return null; }
  const now=new Date();
  const safeDate=value=>{if(!value)return null;const n=Number(value);const d=new Date(typeof value==='number'&&n<100000000000?n*1000:value);return Number.isFinite(d.getTime())?d:null;};
  const titleKey=norm(title), companyKey=norm(company), locationKey=norm(location);
  const canonicalKey=hash(`${companyKey}|${titleKey}|${locationKey}`);
  const skills=Array.isArray(raw.skills)?raw.skills.map(x=>clean(x,60)).filter(Boolean).slice(0,30):[];
  return { id:canonicalKey, title, company, companyLogo:clean(raw.companyLogo,1000), category:clean(raw.category||'Other',80), location:location||'Not specified', workMode:['Remote','Hybrid','On-site'].includes(raw.workMode)?raw.workMode:'Not specified', stipend:clean(raw.stipend,120)||'Not specified', stipendMin:raw.stipendMin!==null&&raw.stipendMin!==undefined&&Number.isFinite(Number(raw.stipendMin))?Number(raw.stipendMin):Number((clean(raw.stipend,120).replace(/,/g,'').match(/(?:₹|INR|Rs\.?\s*)(\d{3,7})/i)||[])[1])||null, duration:clean(raw.duration,100)||'Not specified', eligibility:clean(raw.eligibility,500)||'Not specified', skills, description:clean(raw.description,5000), applyUrl:url.toString(), source:clean(source,80), sourceUrl:clean(raw.sourceUrl||url.toString(),1500), sourceRefs:[{source:clean(source,80),applyUrl:url.toString(),sourceUrl:clean(raw.sourceUrl||url.toString(),1500)}], postedAt:safeDate(raw.postedAt), deadline:safeDate(raw.deadline), status:'active', verificationStatus:'unverified', createdAt:now, updatedAt:now, lastCheckedAt:now, titleKey, companyKey, locationKey, canonicalKey };
}
export const text = clean;
