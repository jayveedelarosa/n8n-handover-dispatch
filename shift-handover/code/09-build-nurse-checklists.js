// BUILD NURSE CHECKLISTS
// Makes ONE endorsement email per incoming nurse, with all of their patients.
// Layout: things to act on first, what is due this shift (grouped by hour), then one Kardex-style card per patient, most urgent first.
// Abnormal vitals get an H (high) or L (low) flag, like a lab report.
// Recipient comes from the Staff Directory tab. Unknown nurse -> DEFAULT address.
// No full names anywhere (privacy).

// ---------- Inputs ----------
const handovers = $('Keep New Only').all().map(i => i.json).filter(h => h.is_latest !== false);
const directoryRows = $input.all().map(i => i.json || {});
let S = {};
try { S = $('Settings').first().json; } catch (e) { S = {}; }

// ---------- Look ----------
const BAND = { Critical: '#B71C1C', High: '#D84315', Medium: '#1F5FA8', Low: '#2E7D32' };
const INK = '#222222', MUTE = '#6b6b6b', LINE = '#d6d6d6', RED = '#B71C1C', ORANGE = '#C25100';

// ---------- Helpers ----------
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const RANK = { Critical: 4, High: 3, Medium: 2, Low: 1 };
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function manila(ms) {
  const d = new Date(ms + 8 * 3600 * 1000);
  const h = d.getUTCHours(), m = d.getUTCMinutes();
  const h12 = ((h + 11) % 12) + 1, ap = h < 12 ? 'AM' : 'PM';
  return { d, day: DAYS[d.getUTCDay()], time: `${h12}:${String(m).padStart(2, '0')} ${ap}`, hour: `${h12} ${ap}` };
}
// "As needed (every 4 hrs); next allowed..." -> "every 4 hrs; next allowed..."
const tidy = n => String(n || '').replace(/^As needed\s*/i, '').replace(/^\((.*?)\)/, '$1').replace(/^;\s*/, '').trim();
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// Vital with an H/L flag when it is outside the normal band (same limits as Score Urgency)
function vital(label, shown, value, low, high, unit = '') {
  if (value == null) return `${label} <span style="color:${MUTE};">not recorded</span>`;
  let flag = '';
  if (low != null && value <= low) flag = 'L';
  if (high != null && value >= high) flag = 'H';
  return flag
    ? `${label} <b style="color:${RED};">${esc(shown)}${unit} ${flag}</b>`
    : `${label} ${esc(shown)}${unit}`;
}

// ---------- Staff Directory lookup ----------
const directory = {};
let defaultEmail = S.default_email || 'your-inbox@example.com';
for (const r of directoryRows) {
  if (!r.nurse_name || !r.email) continue;
  if (norm(r.nurse_name) === 'default') defaultEmail = String(r.email).trim();
  else directory[norm(r.nurse_name)] = String(r.email).trim();
}

// ---------- Group patients by incoming nurse ----------
const groups = {};
for (const h of handovers) {
  const key = h.incoming_nurse ? h.incoming_nurse : '(No incoming nurse named)';
  (groups[key] = groups[key] || []).push(h);
}

const emails = [];
const now = manila(Date.now());
const preparedText = `${now.day} ${MONTHS[now.d.getUTCMonth()]} ${now.d.getUTCDate()}, ${now.time}`;

for (const [nurse, list] of Object.entries(groups)) {
  const found = directory[norm(nurse)];
  const to = found || defaultEmail;
  list.sort((a, b) => (RANK[b.final_urgency] || 0) - (RANK[a.final_urgency] || 0) || String(a.room).localeCompare(String(b.room), undefined, { numeric: true }));

  const counts = { Critical: 0, High: 0, Medium: 0, Low: 0 };
  list.forEach(h => { counts[h.final_urgency] = (counts[h.final_urgency] || 0) + 1; });
  const isTest = list.some(h => h.is_test);
  const countText = ['Critical', 'High', 'Medium', 'Low'].filter(l => counts[l]).map(l => `${counts[l]} ${l.toLowerCase()}`).join(', ');

  // ----- Act on these first -----
  const first = [];
  if (!found) {
    first.push({ color: ORANGE, kind: 'Unassigned', text: nurse.startsWith('(')
      ? 'No receiving nurse was named, so this went to the ward inbox. Please assign a nurse.'
      : `${nurse} is not in the Staff Directory, so this went to the ward inbox.` });
  }
  for (const h of list) {
    const rm = `Rm ${h.room || '?'}`;
    if (h.doctor_alert) first.push({ color: RED, kind: 'Notify doctor', text: `${rm}: ${h.doctor_alert}` });
    for (const t of h.tasks || []) {
      if (t.due_time === 'Give now') first.push({ color: RED, kind: 'STAT', text: `${rm}: give ${t.task} now` });
      if (t.due_time === 'Needs checking') first.push({ color: ORANGE, kind: 'Confirm time', text: `${rm}: ${t.task} (${t.note})` });
    }
    for (const f of h.flags || []) {
      if (/^Review: vitals suggest/.test(f)) first.push({ color: ORANGE, kind: 'Reassess', text: `${rm}: endorsed as ${h.nurse_urgency || 'blank'}, but vitals score is ${h.vitals_score}` });
      if (/^(Needs checking: no patient ID|Vitals missing|Urgency label unclear|Incomplete handover)/.test(f)) first.push({ color: ORANGE, kind: 'Incomplete', text: `${rm}: ${f}` });
    }
  }
  const firstHtml = first.map(x =>
    `<tr><td style="padding:5px 12px 5px 0;vertical-align:top;white-space:nowrap;font-size:14px;font-weight:bold;color:${x.color};">${esc(x.kind)}</td>
     <td style="padding:5px 0;vertical-align:top;font-size:14px;color:${INK};">${esc(x.text)}</td></tr>`).join('');

  // ----- Due this shift, grouped by hour -----
  const timed = [];
  for (const h of list) for (const t of h.tasks || []) if (t.sort_time) timed.push({ ...t, urgency: h.final_urgency });
  timed.sort((a, b) => a.sort_time - b.sort_time);
  const hours = [];
  for (const t of timed) {
    const m = manila(t.sort_time);
    const key = `${m.day} ${m.hour}`;
    let g = hours.find(x => x.key === key);
    if (!g) { g = { key, items: [] }; hours.push(g); }
    g.items.push(t);
  }
  const dueHtml = hours.map(g => `<tr>
      <td style="padding:7px 14px 7px 0;vertical-align:top;white-space:nowrap;font-size:14px;font-weight:bold;color:${INK};border-bottom:1px solid ${LINE};">${esc(g.key)}</td>
      <td style="padding:7px 0;vertical-align:top;font-size:14px;color:${INK};border-bottom:1px solid ${LINE};line-height:1.5;">${g.items.map(t =>
        `<span style="color:${BAND[t.urgency] || INK};font-weight:bold;">Rm ${esc(t.room)}</span> ${esc(t.task)}${t.window_start ? ` <span style="color:${MUTE};">(${esc(t.window_start)} to ${esc(t.window_end)})</span>` : ''}`).join('<br>')}</td>
    </tr>`).join('');

  // ----- Patient cards -----
  const field = (label, value) => value
    ? `<p style="margin:0 0 8px;font-size:14px;line-height:1.5;color:${INK};"><b>${label}</b> ${value}</p>` : '';

  const cards = list.map(h => {
    const band = BAND[h.final_urgency] || INK;
    const vitals = [
      h.systolic == null ? `BP <span style="color:${MUTE};">not recorded</span>`
        : (h.systolic <= 100 || h.systolic >= 160) ? `BP <b style="color:${RED};">${esc(h.bp)} ${h.systolic <= 100 ? 'L' : 'H'}</b>` : `BP ${esc(h.bp)}`,
      vital('HR', h.heart_rate, h.heart_rate, 50, 91) + (h.paced === 'Yes' ? ' (paced)' : ''),
      vital('SpO2', h.spo2, h.spo2, 95, null, '%') + (h.on_oxygen === 'Yes' ? ` <b style="color:${RED};">on O2</b>` : ''),
      vital('T', h.temp_c, h.temp_c, 36.0, 38.1, '&deg;C'),
    ].join(' &nbsp;&nbsp; ');

    const meds = (h.tasks || []).filter(t => t.task_type === 'Medication').map(t => {
      const when = t.sort_time ? manila(t.sort_time).time : t.due_time;
      const hot = t.due_time === 'Give now' || t.due_time === 'Needs checking';
      const note = tidy(t.note);
      const extra = note && note !== t.due_time && !['STAT', 'Continuous'].includes(note) ? ` <span style="color:${MUTE};">(${esc(note)})</span>` : '';
      return `<tr><td style="padding:2px 12px 2px 0;vertical-align:top;white-space:nowrap;font-size:14px;${hot ? `color:${RED};font-weight:bold;` : `color:${MUTE};`}">${esc(when)}</td><td style="padding:2px 0;font-size:14px;color:${INK};">${esc(t.task)}${extra}</td></tr>`;
    }).join('');

    const endorsedNote = h.nurse_urgency_read && h.nurse_urgency_read !== h.final_urgency
      ? `Endorsed as ${esc(h.nurse_urgency || 'blank')}, raised by the rules. ` : '';
    const limit = h.doctor_alert
      ? `<b style="color:${RED};">Limit reached.</b> ${esc(h.doctor_alert)}`
      : h.doctor_limits_watch ? esc(h.doctor_limits_watch) : '';

    return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 18px;border:1px solid ${LINE};border-collapse:collapse;">
      <tr><td style="background:${band};padding:8px 12px;color:#ffffff;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
          <td style="font-size:17px;font-weight:bold;color:#ffffff;">Rm ${esc(h.room || '?')}</td>
          <td style="text-align:right;font-size:13px;font-weight:bold;color:#ffffff;">${esc(String(h.final_urgency).toUpperCase())}</td>
        </tr></table>
      </td></tr>
      <tr><td style="padding:10px 12px 4px;">
        <p style="margin:0 0 10px;font-size:13px;color:${MUTE};">${esc(h.patient_id || 'NO PATIENT ID')}, ${esc(h.ward)}${h.is_test ? ', TEST NOTE' : ''}</p>
        ${field('Vitals:', `${vitals} <span style="color:${MUTE};">&nbsp; score ${esc(h.vitals_score)}</span>`)}
        ${endorsedNote ? `<p style="margin:0 0 8px;font-size:13px;color:${ORANGE};">${endorsedNote}</p>` : ''}
        <p style="margin:0 0 2px;font-size:14px;color:${INK};"><b>Medicines:</b></p>
        <table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 8px;">${meds || `<tr><td style="font-size:14px;color:${MUTE};">None listed</td></tr>`}</table>
        ${field("Doctor's orders:", esc(h.doctor_orders || 'None written'))}
        ${field(h.doctor_alert ? "Doctor's limit:" : 'Watch for:', limit)}
        ${field(`From ${esc(String(h.outgoing_nurse || 'outgoing nurse').replace(/,\s*RN$/, ''))}:`, esc(h.shift_notes || 'No notes'))}
      </td></tr>
    </table>`;
  }).join('');

  const heading = text => `<p style="margin:22px 0 6px;font-size:15px;font-weight:bold;color:${INK};">${text}</p>`;

  const html = `<div style="font-family:Arial,Helvetica,sans-serif;color:${INK};max-width:620px;">
  <p style="margin:0;font-size:19px;font-weight:bold;">Endorsement for ${esc(nurse.startsWith('(') ? 'the ward (no nurse named)' : nurse)}${isTest ? ' [TEST DATA]' : ''}</p>
  <p style="margin:4px 0 0;font-size:14px;color:${MUTE};">${plural(list.length, 'patient')} (${countText}). Prepared ${esc(preparedText)}.</p>
  ${first.length ? heading('Act on these first') + `<table role="presentation" cellpadding="0" cellspacing="0">${firstHtml}</table>` : ''}
  ${heading('Due this shift')}
  ${timed.length ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid ${LINE};">${dueHtml}</table>` : `<p style="margin:0;font-size:14px;color:${MUTE};">No timed tasks.</p>`}
  <p style="margin:6px 0 0;font-size:12px;color:${MUTE};">Times in brackets are the giving window. Every timed task is also in the Ward Reminders calendar.</p>
  ${heading('Patients')}
  ${cards}
  <p style="margin:6px 0 0;font-size:12px;color:${MUTE};">H = high, L = low compared to normal range. Please verify against the patient chart.</p>
</div>`;

  const top = ['Critical', 'High', 'Medium', 'Low'].find(l => counts[l]) || 'Low';
  const subject = `${isTest ? '[TEST] ' : ''}${found ? '' : '[Unassigned] '}Endorsement: ${plural(list.length, 'patient')}, ${counts[top]} ${top.toLowerCase()}${first.length ? `, ${first.length} to act on first` : ''}`;

  emails.push({
    json: {
      to,
      nurse,
      subject,
      html,
      patient_count: list.length,
      critical_count: counts.Critical,
      do_first_count: first.length,
      routed_to_default: !found,
    },
  });
}

// Nurses with the most urgent patients get their email first
emails.sort((a, b) => b.json.critical_count - a.json.critical_count || b.json.do_first_count - a.json.do_first_count);
return emails;