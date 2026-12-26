// MAKE CALENDAR EVENTS
// Picks the tasks that belong on the calendar and writes a clear title, start, end, color and description for each one.
// Three kinds: medication windows, doctor order alerts, care checks.
// Titles use room and patient ID only, never names (privacy).

const KIND = { 'Medication': 'Medication window', 'Doctor order': 'Doctor order', 'Care check': 'Care check' };
const events = [];

for (const { json: h } of $input.all()) {
  if (h.is_latest === false) continue; // replaced by a newer handover
  for (const t of h.tasks || []) {
    if (t.on_calendar !== 'Yes' || !t.event_start) continue;

    const urgency = t.final_urgency || h.final_urgency || '';
    const tag = urgency === 'Critical' ? 'CRITICAL ' : '';
    const title = `${tag}[Room ${t.room || '?'}] ${t.patient_id || 'No ID'}: ${t.task}`;

    const lines = [
      `${KIND[t.task_type] || t.task_type} for ${t.patient_id || 'unknown patient'} (Room ${t.room || '?'}, ${t.ward || 'ward unknown'})`,
      `Due: ${t.due_time}`,
      t.window_start ? `Give between ${t.window_start} and ${t.window_end}` : '',
      `Urgency: ${urgency}`,
      `Incoming nurse: ${t.incoming_nurse || 'not named'}`,
      t.note ? `Note: ${t.note}` : '',
      h.doctor_alert ? `DOCTOR'S LIMIT REACHED: ${h.doctor_alert}` : '',
      '',
      `Task ID: ${t.task_id}`,
      'Created by Shift Handover Bot (rule-based, no AI).',
    ].filter((line, i, arr) => line !== '' || arr[i - 1] !== '');

    events.push({
      json: {
        task_id: t.task_id,
        title,
        start: t.event_start,
        end: t.event_end,
        color_id: t.calendar_color_id,
        description: lines.join('\n'),
      },
    });
  }
}

return events;