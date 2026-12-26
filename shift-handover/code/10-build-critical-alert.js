// BUILD CRITICAL ALERT
// Runs only for patients the "Route by Urgency" switch sent down the Critical path.
// Makes ONE short alert email per Critical patient for the head nurse, so the sickest patients are seen right away instead of waiting in the normal checklist.

let S = {};
try { S = $('Settings').first().json; } catch (e) { S = {}; }
const TO = S.head_nurse_email || S.default_email || 'your-inbox@example.com';

const RED = '#B71C1C', ORANGE = '#C25100', INK = '#222222', MUTE = '#6b6b6b', LINE = '#d6d6d6';
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
function manila(ms) {
  const d = new Date(ms + 8 * 3600 * 1000);
  const h = d.getUTCHours(), m = d.getUTCMinutes();
  return `${DAYS[d.getUTCDay()]} ${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}
const nurseName = n => String(n || '').replace(/,\s*RN$/, '');

// Same H / L flags as the endorsement email
function flagged(label, shown, value, low, high, unit = '') {
  if (value == null) return `${label} <span style="color:${MUTE};">not recorded</span>`;
  const f = low != null && value <= low ? 'L' : high != null && value >= high ? 'H' : '';
  return f ? `${label} <b style="color:${RED};">${esc(shown)}${unit} ${f}</b>` : `${label} ${esc(shown)}${unit}`;
}

const alerts = [];

for (const { json: h } of $input.all()) {
  if (h.final_urgency !== 'Critical' || h.is_latest === false) continue;

  const rm = `Rm ${h.room || '?'}`;
  const pid = h.patient_id || 'NO PATIENT ID';
  const incoming = h.incoming_nurse ? nurseName(h.incoming_nurse) : 'No receiving nurse named';

  // Why is this patient Critical?
  const why = h.nurse_urgency_read === 'Critical'
    ? `Endorsed as Critical by ${esc(nurseName(h.outgoing_nurse))}.`
    : `Endorsed as ${esc(h.nurse_urgency || 'blank')}, but the vitals score of ${esc(h.vitals_score)} puts this patient at Critical. Please reassess.`;

  // Things to do now
  const now = [];
  for (const t of h.tasks || []) {
    if (t.due_time === 'Give now') now.push(`<b style="color:${RED};">STAT:</b> give ${esc(t.task)} now`);
    if (t.due_time === 'Needs checking') now.push(`<b style="color:${ORANGE};">Confirm time:</b> ${esc(t.task)} (${esc(t.note)})`);
  }
  if (h.doctor_alert) now.unshift(`<b style="color:${RED};">Notify doctor:</b> ${esc(h.doctor_alert)}`);
  if (!h.incoming_nurse) now.push(`<b style="color:${ORANGE};">Unassigned:</b> no receiving nurse was named. Please assign one.`);

  // Next 3 timed tasks
  const next = (h.tasks || []).filter(t => t.sort_time).sort((a, b) => a.sort_time - b.sort_time).slice(0, 3)
    .map(t => `<tr><td style="padding:3px 12px 3px 0;white-space:nowrap;font-size:14px;color:${MUTE};vertical-align:top;">${esc(manila(t.sort_time))}</td><td style="padding:3px 0;font-size:14px;color:${INK};">${esc(t.task)}</td></tr>`).join('');

  const ongoing = (h.tasks || []).filter(t => t.task_type === 'Medication' && t.due_time === 'Ongoing').map(t => esc(t.task)).join('; ');

  const vitals = [
    h.systolic == null ? `BP <span style="color:${MUTE};">not recorded</span>`
      : (h.systolic <= 100 || h.systolic >= 160) ? `BP <b style="color:${RED};">${esc(h.bp)} ${h.systolic <= 100 ? 'L' : 'H'}</b>` : `BP ${esc(h.bp)}`,
    flagged('HR', h.heart_rate, h.heart_rate, 50, 91) + (h.paced === 'Yes' ? ' (paced)' : ''),
    flagged('SpO2', h.spo2, h.spo2, 95, null, '%') + (h.on_oxygen === 'Yes' ? ` <b style="color:${RED};">on O2</b>` : ''),
    flagged('T', h.temp_c, h.temp_c, 36.0, 38.1, '&deg;C'),
  ].join(' &nbsp;&nbsp; ');

  const field = (label, value) => value
    ? `<p style="margin:0 0 8px;font-size:14px;line-height:1.5;color:${INK};"><b>${label}</b> ${value}</p>` : '';

  const html = `<div style="font-family:Arial,Helvetica,sans-serif;color:${INK};max-width:620px;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid ${LINE};border-collapse:collapse;">
    <tr><td style="background:${RED};padding:8px 12px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
        <td style="font-size:17px;font-weight:bold;color:#ffffff;">${esc(rm)}</td>
        <td style="text-align:right;font-size:13px;font-weight:bold;color:#ffffff;">CRITICAL${h.is_test ? ' (TEST)' : ''}</td>
      </tr></table>
    </td></tr>
    <tr><td style="padding:12px 12px 4px;">
      <p style="margin:0 0 10px;font-size:13px;color:${MUTE};">${esc(pid)}, ${esc(h.ward)}. Receiving nurse: ${esc(incoming)}.</p>
      <p style="margin:0 0 10px;font-size:14px;color:${INK};">${why}</p>
      ${field('Vitals:', `${vitals} <span style="color:${MUTE};">&nbsp; score ${esc(h.vitals_score)}</span>`)}
      ${now.length ? `<p style="margin:0 0 4px;font-size:14px;color:${INK};"><b>Act now:</b></p><p style="margin:0 0 8px;font-size:14px;line-height:1.6;color:${INK};">${now.join('<br>')}</p>` : ''}
      ${field(h.doctor_alert ? "Doctor's limit:" : 'Watch for:', h.doctor_alert ? '' : esc(h.doctor_limits_watch || ''))}
      ${field('Running now:', ongoing)}
      ${next ? `<p style="margin:0 0 2px;font-size:14px;color:${INK};"><b>Next due:</b></p><table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 8px;">${next}</table>` : ''}
      ${field("Doctor's orders:", esc(h.doctor_orders || 'None written'))}
      ${field(`From ${esc(nurseName(h.outgoing_nurse) || 'outgoing nurse')}:`, esc(h.shift_notes || 'No notes'))}
    </td></tr>
  </table>
  <p style="margin:8px 0 0;font-size:12px;color:${MUTE};">Sent to the head nurse because this patient was rated Critical. The receiving nurse also has this patient at the top of their endorsement. Please verify against the patient chart.</p>
</div>`;

  alerts.push({
    json: {
      to: TO,
      subject: `${h.is_test ? '[TEST] ' : ''}CRITICAL: ${rm}, ${pid} (${incoming})`,
      html,
      handover_id: h.handover_id,
      room: h.room,
      patient_id: h.patient_id,
    },
  });
}

return alerts;