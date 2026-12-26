// MAKE SHEET ROWS
// Picks out exactly the columns of the "Handover Log" tab, in the same names,
// so the Google Sheets block can match them automatically.

return $input.all().map(({ json: h }) => {
  let doctorAlert = '';
  if (h.doctor_alert) doctorAlert = 'LIMIT REACHED: ' + h.doctor_alert;
  else if (h.doctor_limits_watch) doctorAlert = 'Watching: ' + h.doctor_limits_watch;

  return {
    json: {
      handover_id: h.handover_id,
      received_at: h.received_at,
      ward: h.ward,
      room: h.room,
      patient_id: h.patient_id,
      outgoing_nurse: h.outgoing_nurse,
      incoming_nurse: h.incoming_nurse,
      bp: h.bp,
      heart_rate: h.heart_rate ?? '',
      spo2: h.spo2 ?? '',
      on_oxygen: h.on_oxygen,
      temp_c: h.temp_c ?? '',
      nurse_urgency: h.nurse_urgency,
      vitals_score: h.vitals_score,
      final_urgency: h.final_urgency,
      flags: h.flags_text || '',
      meds_scheduled: h.meds_scheduled || '',
      meds_ongoing_or_prn: h.meds_ongoing_or_prn || '',
      meds_needs_checking: h.meds_needs_checking || '',
      doctor_orders: h.doctor_orders,
      doctor_alert: doctorAlert,
      status: h.status,
      processed_at: h.processed_at,
    },
  };
});