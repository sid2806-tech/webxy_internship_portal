import { jooble } from './joobleService.js';
import { adzuna } from './adzunaService.js';
import { jsearch } from './jsearchService.js';
import { arbeitnow } from './arbeitnowService.js';
import { remotive } from './remotiveService.js';
import { jobicy } from './jobicyService.js';
import { himalayas } from './himalayasService.js';
import { greenhouse } from './greenhouseService.js';
import { lever } from './leverService.js';
import { ashby } from './ashbyService.js';
import { buildCareerOpsAdapters } from './careerOpsBridge.js';

export const adapters = [jooble, adzuna, jsearch, arbeitnow, remotive, jobicy, himalayas, greenhouse, lever, ashby];

export async function getAdapters() {
  const dynamic = await buildCareerOpsAdapters();
  return [...adapters, ...dynamic];
}
