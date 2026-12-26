// BUILD SHIFT SUMMARY
// One short email to the head nurse after each run that had new handovers: the counts from the Run Log row, which rooms are Critical, and which handovers need checking. Sends nothing when the run had nothing new. 

let S = {};
try { S = $('Settings').first().json; } catch (e) { S = {}; }
const r = $('Make Run Log Row').first().json;
if (!r.new_handovers) return [];

// Same "new" rule as Keep New Only, to list the rooms
const logged = new Set($('Read Log').all().map(i => String((i.json && i.json.handover_id) || '').trim()).filter(Boolean));
const seen = new Set();
const fresh = [];
for (const { json: h } of $('Score Urgency').all()) {
  if (logged.has(h.handover_id) || seen.has(h.handover_id)) continue;
  seen.add(h.handover_id);
  fresh.push(h);
}

const RED = '#B71C1C', ORANGE = '#C25100', INK = '#222222', MUTE = '#6b6b6b', LINE = '#d6d6d6';
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const nurseName = n => n ? String(n).replace(/,\s*RN$/, '') : 'no nurse named';
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

const cell = (text, extra = '') => `<td style="padding:6px 12px 6px 0;font-size:14px;color:${INK};vertical-align:top;border-bottom:1px solid ${LINE};${extra}">${text}</td>`;
const heading = t => `<p style="margin:20px 0 6px;font-size:15px;font-weight:bold;color:${INK};">${t}</p>`;

const counts = [
  ['Endorsements received', r.handovers_received],
  ['New this run', r.new_handovers],
  ['Already logged (skipped)', r.skipped_already_logged],
  ['Critical / High / Medium / Low', `<b style="color:${RED};">${r.critical}</b> / ${r.high} / ${r.medium} / ${r.low}`],
  ['Need checking', r.needs_checking ? `<b style="color:${ORANGE};">${r.needs_checking}</b>` : '0'],
  ['Tasks in Task Tracker', r.tasks_created],
  ['Calendar reminders', r.calendar_events],
  ['Endorsement emails sent', r.endorsement_emails],
].map(([k, v]) => `<tr>${cell(k, `color:${MUTE};`)}${cell(v)}</tr>`).join('');

const critical = fresh.filter(h => h.final_urgency === 'Critical' && h.is_latest !== false)
  .map(h => `<tr>${cell(`<b style="color:${RED};">Rm ${esc(h.room || '?')}</b>`, 'white-space:nowrap;')}${cell(`${esc(h.patient_id || 'NO PATIENT ID')}, ${esc(h.ward)}<br><span style="color:${MUTE};">Receiving: ${esc(nurseName(h.incoming_nurse))}. Vitals score ${esc(h.vitals_score)}.</span>`)}</tr>`).join('');

const review = fresh.filter(h => h.status === 'Needs checking')
  .map(h => `<tr>${cell(`<b style="color:${ORANGE};">Rm ${esc(h.room || '?')}</b>`, 'white-space:nowrap;')}${cell(`${esc(h.patient_id || 'NO PATIENT ID')}<br><span style="color:${MUTE};">${esc((h.flags || []).join('; '))}</span>`)}</tr>`).join('');

const html = `<div style="font-family:Arial,Helvetica,sans-serif;color:${INK};max-width:620px;">
  <p style="margin:0;font-size:19px;font-weight:bold;">Shift summary${r.mode === 'Test' ? ' [TEST DATA]' : ''}</p>
  <p style="margin:4px 0 0;font-size:14px;color:${MUTE};">Workflow run at ${esc(r.run_at)}. ${esc(r.notes)}</p>
  ${heading('This run')}
  <table role="presentation" cellpadding="0" cellspacing="0" style="border-top:1px solid ${LINE};">${counts}</table>
  ${critical ? heading(`Critical patients (${r.critical_alerts})`) + `<table role="presentation" cellpadding="0" cellspacing="0" style="border-top:1px solid ${LINE};">${critical}</table>` : ''}
  ${review ? heading(`Need checking (${r.needs_checking})`) + `<p style="margin:0 0 6px;font-size:13px;color:${MUTE};">Also listed in the Needs Review tab.</p><table role="presentation" cellpadding="0" cellspacing="0" style="border-top:1px solid ${LINE};">${review}</table>` : ''}
  <p style="margin:18px 0 0;font-size:12px;color:${MUTE};">Each Critical patient also got a separate alert. Every run is recorded in the Run Log tab.${S.sheet_url ? ` <a href="${esc(S.sheet_url)}" style="color:${INK};">Open the sheet</a>.` : ''}</p>
</div>`;

const subject = `${r.mode === 'Test' ? '[TEST] ' : ''}Shift summary: ${plural(r.new_handovers, 'endorsement')}, ${r.critical} critical, ${r.needs_checking} to check`;

return [{ json: { to: S.head_nurse_email || S.default_email || 'your-inbox@example.com', subject, html } }];