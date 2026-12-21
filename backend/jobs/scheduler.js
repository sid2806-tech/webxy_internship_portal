import { fetchInternships } from './fetchInternships.js';
let running=false;
export function scheduleRefresh() { const run=async()=>{ if(running)return; running=true; try { const result=await fetchInternships(); console.log('Scheduled internship refresh complete:',result); } catch(error) { console.error('Scheduled internship refresh failed:',error.message); } finally { running=false; } }; const wait=Number(process.env.INITIAL_REFRESH_DELAY_MS||60000); const daily=Number(process.env.REFRESH_INTERVAL_HOURS||24)*60*60*1000; setTimeout(run,wait).unref(); setInterval(run,daily).unref(); }
export async function manualRefresh() { if(running) return { running:true }; running=true; try { return await fetchInternships({requestedBy:'admin'}); } finally { running=false; } }
