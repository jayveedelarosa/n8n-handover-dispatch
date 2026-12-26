// KEEP NEW ONLY
// Duplicate protection. Compares today's handovers with the ones already in the Handover Log.
// 1. Already logged in an earlier run  -> skipped (no new rows, events, or emails)
// 2. Same handover sent twice today    -> only the first one is kept
// 3. Same patient, newer handover      -> both kept for history, but only the newest one
//                                         gets calendar events and goes in the email

// Handover IDs already in the Sheet (from the "Read Log" block just before this one)
const alreadyLogged = new Set(
  $input.all().map(i => String((i.json && i.json.handover_id) || '').trim()).filter(Boolean)
);

// Time this run happened, in Manila time
const p = new Date(Date.now() + 8 * 60 * 60 * 1000);
const pad = n => String(n).padStart(2, '0');
const h12 = ((p.getUTCHours() + 11) % 12) + 1;
const processedAt = `${p.getUTCFullYear()}-${pad(p.getUTCMonth() + 1)}-${pad(p.getUTCDate())} ${h12}:${pad(p.getUTCMinutes())} ${p.getUTCHours() < 12 ? 'AM' : 'PM'}`;

const all = $('Score Urgency').all().map(i => i.json);
const seenToday = new Set();
const kept = [];
let skippedLogged = 0;
let skippedRepeat = 0;

for (const h of all) {
  if (alreadyLogged.has(h.handover_id)) { skippedLogged += 1; continue; }
  if (seenToday.has(h.handover_id)) { skippedRepeat += 1; continue; }
  seenToday.add(h.handover_id);
  kept.push({ ...h, flags: [...(h.flags || [])] });
}

// Same patient, more than one handover: newest one wins
const newestByPatient = {};
for (const h of kept) {
  if (!h.patient_id) continue;
  const prev = newestByPatient[h.patient_id];
  if (!prev || String(h.timestamp_utc) > String(prev.timestamp_utc)) newestByPatient[h.patient_id] = h;
}
for (const h of kept) {
  const newest = h.patient_id ? newestByPatient[h.patient_id] : h;
  h.is_latest = newest === h;
  if (!h.is_latest) h.flags.push(`Replaced by newer handover ${newest.handover_id}`);
  else if (kept.some(o => o !== h && o.patient_id && o.patient_id === h.patient_id)) h.flags.push('Updated endorsement');
  h.flags_text = h.flags.join('; ');
  h.processed_at = processedAt;
  h.run_received = all.length;
  h.run_skipped_logged = skippedLogged;
  h.run_skipped_repeat = skippedRepeat;
}

return kept.map(h => ({ json: h }));