// MAKE TASK ROWS
// Turns each patient's task list into one row per task for the "Task Tracker" tab.
// Only the newest handover per patient makes tasks (older ones were replaced).
// The done / done_by columns are left out on purpose, so a re-run never
// un-ticks a task a nurse already finished.

const rows = [];

for (const { json: h } of $input.all()) {
  if (h.is_latest === false) continue;
  for (const t of h.tasks || []) {
    rows.push({
      json: {
        task_id: t.task_id,
        handover_id: t.handover_id,
        patient_id: t.patient_id,
        room: t.room,
        ward: t.ward,
        incoming_nurse: t.incoming_nurse,
        task_type: t.task_type,
        task: t.task,
        due_time: t.due_time,
        window_start: t.window_start,
        window_end: t.window_end,
        final_urgency: t.final_urgency || h.final_urgency,
        on_calendar: t.on_calendar,
        notes: t.note || '',
      },
    });
  }
}

return rows;