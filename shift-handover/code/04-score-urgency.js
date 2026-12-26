// SCORE URGENCY
// Scores the vital signs (simplified NEWS2 early warning score),
// compares it with the nurse's urgency label, and keeps whichever is HIGHER.
// We never lower the nurse's label.
// Demo thresholds only, not medical advice.

const LEVELS = ['Low', 'Medium', 'High', 'Critical'];
const RANK = { Low: 1, Medium: 2, High: 3, Critical: 4 };

// Points for each vital sign (same table as the Rules tab in the Sheet)
function spo2Points(v) { if (v == null) return 0; if (v <= 91) return 3; if (v <= 93) return 2; if (v <= 95) return 1; return 0; }
function systolicPoints(v) { if (v == null) return 0; if (v <= 90 || v >= 220) return 3; if (v <= 100) return 2; if (v <= 110) return 1; return 0; }
function heartRatePoints(v) { if (v == null) return 0; if (v <= 40 || v >= 131) return 3; if (v >= 111) return 2; if (v <= 50 || v >= 91) return 1; return 0; }
function tempPoints(v) { if (v == null) return 0; if (v <= 35.0) return 3; if (v >= 39.1) return 2; if (v <= 36.0 || v >= 38.1) return 1; return 0; }

// Reads the nurse's label, even if written oddly ("medium", "Urgent!!")
function readNurseLabel(raw) {
  const s = String(raw || '').toLowerCase();
  if (/critical/.test(s)) return { level: 'Critical', clear: true };
  if (/\bhigh\b/.test(s)) return { level: 'High', clear: true };
  if (/medium|moderate/.test(s)) return { level: 'Medium', clear: true };
  if (/\blow\b/.test(s)) return { level: 'Low', clear: true };
  if (/urgent|emergency|stat/.test(s)) return { level: 'High', clear: false };
  return { level: null, clear: false };
}

// Flags that mean a head nurse should look at this handover
const REVIEW_FLAGS = /^(Needs checking|Medicine time unclear|Vitals missing|Vitals incomplete|Urgency label unclear|No incoming nurse named|Incomplete handover|Review: vitals suggest)/;

const output = [];

for (const item of $input.all()) {
  const v = item.json;
  const flags = Array.isArray(v.flags) ? [...v.flags] : [];

  // 1. Score the vital signs
  const parts = [
    { name: 'SpO2', value: v.spo2, points: spo2Points(v.spo2) },
    { name: 'Extra oxygen', value: v.on_oxygen, points: v.on_oxygen === 'Yes' ? 2 : 0 },
    { name: 'Systolic BP', value: v.systolic, points: systolicPoints(v.systolic) },
    { name: 'Heart rate', value: v.heart_rate, points: heartRatePoints(v.heart_rate) },
    { name: 'Temp', value: v.temp_c, points: tempPoints(v.temp_c) },
  ];
  const score = parts.reduce((sum, p) => sum + p.points, 0);
  const anyThree = parts.some(p => p.points === 3);
  let vitalsLevel = score >= 7 ? 'Critical' : (score >= 5 || anyThree) ? 'High' : score >= 1 ? 'Medium' : 'Low';
  const breakdown = parts.filter(p => p.points > 0).map(p => `${p.name} ${p.value} (+${p.points})`).join(', ') || 'All vitals in normal range';

  // 2. Read the nurse's label
  const nurse = readNurseLabel(v.nurse_urgency);
  if (!nurse.clear) flags.push(`Urgency label unclear: "${v.nurse_urgency || 'blank'}"`);

  // 3. Final urgency = the higher of the two (never lower the nurse's label)
  let final = nurse.level && RANK[nurse.level] >= RANK[vitalsLevel] ? nurse.level : vitalsLevel;
  if (nurse.level && RANK[vitalsLevel] > RANK[nurse.level]) flags.push(`Review: vitals suggest ${vitalsLevel}`);

  // 4. Safety bumps
  if (v.doctor_alert && RANK[final] < RANK.High) {
    final = 'High';
    flags.push("Raised to High: doctor's limit reached");
  }
  if (flags.includes('Vitals missing') && RANK[final] < RANK.Medium) final = 'Medium';
  if (v.systolic != null && v.systolic >= 160) flags.push('High BP');

  // 5. Status for the Sheet
  const needsReview = flags.some(f => REVIEW_FLAGS.test(f));
  const status = needsReview ? 'Needs checking' : 'OK';

  // Copy the final urgency onto each task (for the Task Tracker and calendar)
  const tasks = (v.tasks || []).map(t => ({ ...t, final_urgency: final }));

  output.push({
    json: {
      ...v,
      vitals_score: score,
      vitals_level: vitalsLevel,
      score_breakdown: breakdown,
      nurse_urgency_read: nurse.level || 'Unclear',
      final_urgency: final,
      urgency_rank: RANK[final],
      flags,
      flags_text: flags.join('; '),
      status,
      tasks,
    },
  });
}

return output;