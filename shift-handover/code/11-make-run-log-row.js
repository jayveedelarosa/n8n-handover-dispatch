// MAKE RUN LOG ROW
// The shift log. Writes ONE row every time the workflow runs, even when there is nothing new (for example "20 received, 0 new, 20 already logged").
// It sits right after "Read Log", so it runs before anything is skipped.

let S = {};
try { S = $('Settings').first().json; } catch (e) { S = {}; }

// Handover IDs already in the Handover Log (this block's input is "Read Log")
const alreadyLogged = new Set(
  $input.all().map(i => String((i.json && i.json.handover_id) || '').trim()).filter(Boolean)
);
const all = $('Score Urgency').all().map(i => i.json);

// Same rules as Keep New Only
const seen = new Set();
const fresh = [];
let skippedLogged = 0, skippedRepeat = 0;
for (const h of all) {
  if (alreadyLogged.has(h.handover_id)) { skippedLogged += 1; continue; }
  if (seen.has(h.handover_id)) { skippedRepeat += 1; continue; }
  seen.add(h.handover_id);
  fresh.push(h);
}
const newest = {};
for (const h of fresh) {
  if (!h.patient_id) continue;
  if (!newest[h.patient_id] || String(h.timestamp_utc) > String(newest[h.patient_id].timestamp_utc)) newest[h.patient_id] = h;
}
const latest = fresh.filter(h => !h.patient_id || newest[h.patient_id] === h);

const count = level => fresh.filter(h => h.final_urgency === level).length;
const sum = key => latest.reduce((n, h) => n + (Number(h[key]) || 0), 0);
const nurses = new Set(latest.map(h => h.incoming_nurse || '(none)'));
const critical = latest.filter(h => h.final_urgency === 'Critical');
const review = fresh.filter(h => h.status === 'Needs checking');

// Manila time
const d = new Date(Date.now() + 8 * 3600 * 1000);
const pad = n => String(n).padStart(2, '0');
const hr = d.getUTCHours();
const runAt = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${((hr + 11) % 12) + 1}:${pad(d.getUTCMinutes())} ${hr < 12 ? 'AM' : 'PM'}`;

const isTest = S.test_mode === true || String(S.test_mode).toLowerCase() === 'true' || all.some(h => h.is_test);

let status, notes;
if (fresh.length === 0) {
  status = 'Nothing new';
  notes = `All ${all.length} handovers were already logged. No rows, reminders, or emails were created.`;
} else {
  status = 'Processed';
  const bits = [];
  if (skippedLogged) bits.push(`${skippedLogged} already logged`);
  if (skippedRepeat) bits.push(`${skippedRepeat} sent twice`);
  if (fresh.length > latest.length) bits.push(`${fresh.length - latest.length} replaced by a newer handover`);
  notes = bits.length ? `Skipped or replaced: ${bits.join(', ')}.` : 'All handovers were new.';
}

return [{
  json: {
    run_at: runAt,
    mode: isTest ? 'Test' : 'Live',
    status,
    handovers_received: all.length,
    new_handovers: fresh.length,
    skipped_already_logged: skippedLogged,
    skipped_repeats: skippedRepeat,
    critical: count('Critical'),
    high: count('High'),
    medium: count('Medium'),
    low: count('Low'),
    needs_checking: review.length,
    tasks_created: sum('task_count'),
    calendar_events: sum('calendar_count'),
    endorsement_emails: latest.length ? nurses.size : 0,
    critical_alerts: critical.length,
    critical_rooms: critical.map(h => `Rm ${h.room || '?'}`).join(', '),
    notes,
  },
}];