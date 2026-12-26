/* READ VITALS
  Turns each handover into clean, labeled pieces:
  vital signs as separate numbers, a cleaned patient ID,
  and the handover time in Manila time.
*/

// Finds the first number after a label, for example "HR: 82" gives 82
function findNumber(text, pattern) {
  const match = text.match(pattern);
  return match ? Number(match[1]) : null;
}

// "pt70010" or "PT 70010" becomes "PT-70010"
function cleanPatientId(raw) {
  const s = String(raw || '').trim().toUpperCase().replace(/\s+/g, '');
  const match = s.match(/^PT-?(\d+)$/);
  return match ? 'PT-' + match[1] : s;
}

// "2026-10-26T06:45:00Z" (world time) becomes "2026-10-26 2:45 PM" (Manila time)
function toManilaTime(iso) {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  const p = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: 'numeric', minute: '2-digit', hour12: true,
  }).formatToParts(d).reduce((acc, part) => { acc[part.type] = part.value; return acc; }, {});
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute} ${p.dayPeriod}`;
}

const results = [];

for (const item of $input.all()) {
  const h = item.json || {};
  const nurse = h.nurse || {};
  const patient = h.patient || {};
  const vitalsText = String(patient.vitals || '');
  const flags = [];

  // Blood pressure, like "BP: 135/85" or "BP 165/100"
  const bpMatch = vitalsText.match(/\bBP\s*:?\s*(\d{2,3})\s*\/\s*(\d{2,3})/i);
  const systolic = bpMatch ? Number(bpMatch[1]) : null;
  const diastolic = bpMatch ? Number(bpMatch[2]) : null;

  // Heart rate, oxygen level, temperature
  const heartRate = findNumber(vitalsText, /\b(?:HR|Heart\s*rate|Pulse)\s*:?\s*(\d{2,3})/i);
  const spo2 = findNumber(vitalsText, /\b(?:SpO2|O2\s*sat)\s*:?\s*(\d{2,3})/i);
  const tempC = findNumber(vitalsText, /\b(?:Temp|Temperature)\s*:?\s*(\d{2}(?:\.\d+)?)/i);

  // Extra oxygen, like "on 3L Nasal Cannula"
  const onOxygen = /\bon\s+\d+(?:\.\d+)?\s*L\b|nasal\s*cannula|face\s*mask|\bon\s+O2\b/i.test(vitalsText);

  // Pacemaker note, like "HR: 90 (Paced)"
  const paced = /paced/i.test(vitalsText);

  // Warnings
  const missing = [];
  if (systolic === null) missing.push('BP');
  if (heartRate === null) missing.push('HR');
  if (spo2 === null) missing.push('SpO2');
  if (tempC === null) missing.push('Temp');
  if (missing.length === 4) flags.push('Vitals missing');
  else if (missing.length > 0) flags.push('Vitals incomplete: no ' + missing.join(', '));

  const patientId = cleanPatientId(patient.patient_id);
  if (!patientId) flags.push('Needs checking: no patient ID');

  const incomingNurse = String(nurse.incoming_nurse || '').trim();
  if (!incomingNurse) flags.push('No incoming nurse named');

  results.push({
    json: {
      handover_id: String(h.handover_id || '').trim(),
      received_at: toManilaTime(h.timestamp),
      timestamp_utc: h.timestamp || '',
      ward: String(nurse.ward || '').trim(),
      room: String(patient.room_number || '').trim(),
      patient_id: patientId,
      outgoing_nurse: String(nurse.outgoing_nurse || '').trim(),
      incoming_nurse: incomingNurse,
      vitals_text: vitalsText,
      bp: systolic !== null ? `${systolic}/${diastolic}` : '',
      systolic,
      diastolic,
      heart_rate: heartRate,
      spo2,
      on_oxygen: onOxygen ? 'Yes' : 'No',
      temp_c: tempC,
      paced: paced ? 'Yes' : 'No',
      nurse_urgency: String(patient.urgency_level || '').trim(),
      medication_schedule: Array.isArray(patient.medication_schedule) ? patient.medication_schedule : [],
      doctor_orders: String(patient.doctor_orders || '').trim(),
      shift_notes: String(patient.shift_notes || '').trim(),
      is_test: String(h.handover_id || '').includes('TEST'),
      flags,
      // full_name is left out on purpose (privacy)
    },
  });
}

return results;