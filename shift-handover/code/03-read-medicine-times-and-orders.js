// READ MEDICINE TIMES AND ORDERS
// For each patient, this turns medicine times and doctor's orders into a task list.
// Rule: NEVER guess a time. If a time can't be read clearly, it is marked "Needs checking".

// ---------- Settings (from the Settings block, with safe defaults) ----------
let S = {};
try { S = $('Settings').first().json; } catch (e) { S = {}; }
const BEFORE = Number(S.reminder_minutes_before ?? 15);     // medication window starts this early
const AFTER = Number(S.window_minutes_after ?? 30);         // medication window ends this late
const SHIFT_HOURS = Number(S.shift_hours ?? 12);            // care checks are planned for this many hours
const CARE_MIN_HOURS = Number(S.care_check_min_hours ?? 2); // checks more often than this stay off the calendar
const NOW = new Date();

// ---------- Manila time helpers (Philippines is always UTC+8) ----------
const H8 = 8 * 60 * 60 * 1000;
const MIN = 60 * 1000;
function manilaParts(d) {
  const m = new Date(d.getTime() + H8);
  return { y: m.getUTCFullYear(), mo: m.getUTCMonth(), d: m.getUTCDate(), h: m.getUTCHours(), mi: m.getUTCMinutes(), wd: m.getUTCDay() };
}
function makeManila(y, mo, d, h, mi) { return new Date(Date.UTC(y, mo, d, h, mi) - H8); }
function pad(n) { return String(n).padStart(2, '0'); }
function clockText(d) {
  const p = manilaParts(d);
  const h12 = ((p.h + 11) % 12) + 1;
  return `${h12}:${pad(p.mi)} ${p.h < 12 ? 'AM' : 'PM'}`;
}
function dateTimeText(d) {
  const p = manilaParts(d);
  return `${p.y}-${pad(p.mo + 1)}-${pad(p.d)} ${clockText(d)}`;
}
function isoManila(d) {
  const p = manilaParts(d);
  return `${p.y}-${pad(p.mo + 1)}-${pad(p.d)}T${pad(p.h)}:${pad(p.mi)}:00+08:00`;
}
function hourMinText(h, mi) { return clockText(makeManila(2026, 0, 1, h, mi)); }
// Next time this clock time happens after now (today or tomorrow)
function nextOccurrence(h, mi) {
  const p = manilaParts(NOW);
  let t = makeManila(p.y, p.mo, p.d, h, mi);
  if (t <= NOW) t = new Date(t.getTime() + 24 * 60 * MIN);
  return t;
}

// ---------- Reading clock times out of text ----------
// Finds "08:00 AM", "8pm", "8:00pm", "2000H", "22:00" in order of appearance
function findClockTimes(text) {
  const s = String(text || '');
  const found = [];
  const patterns = [
    { re: /\b(1[0-2]|0?[1-9])(?::([0-5]\d))?\s*([AaPp])\.?\s*[Mm]\.?(?![a-z])/g, kind: '12h' },
    { re: /\b([01]\d|2[0-3])([0-5]\d)\s*H(?:RS)?\b/gi, kind: 'military' },
    { re: /\b([01]?\d|2[0-3]):([0-5]\d)\b(?!\s*[AaPp]\.?\s*[Mm])/g, kind: '24h' },
  ];
  for (const { re, kind } of patterns) {
    let m;
    while ((m = re.exec(s)) !== null) {
      let h = Number(m[1]);
      const mi = Number(m[2] || 0);
      if (kind === '12h') {
        const pm = m[3].toUpperCase() === 'P';
        if (h === 12) h = pm ? 12 : 0; else if (pm) h += 12;
      }
      const overlaps = found.some(f => m.index < f.end && f.index < m.index + m[0].length);
      if (!overlaps) found.push({ h, mi, index: m.index, end: m.index + m[0].length, raw: m[0] });
    }
  }
  return found.sort((a, b) => a.index - b.index);
}

// "every 4 hrs", "q6h", "every 30 minutes", "hourly" -> interval in hours
function findRepeat(text) {
  const s = String(text || '');
  let m = s.match(/\bevery\s+(\d+(?:\.\d+)?)\s*(hours?|hrs?|h)\b/i) || s.match(/\bq\s*(\d+)\s*h\b/i);
  if (m) return Number(m[1]);
  m = s.match(/\bevery\s+(\d+)\s*(minutes?|mins?)\b/i) || s.match(/\b(\d+)[-\s]?minute\s+(?:checks?|intervals?)\b/i);
  if (m) return Number(m[1]) / 60;
  if (/\bhourly\b|\bevery\s+hour\b/i.test(s)) return 1;
  return null;
}

// ---------- Doctor's limits, like "notify if systolic BP exceeds 150" ----------
const VITAL_RE = /\b(systolic\s*BP|systolic|diastolic|blood\s*pressure|BP|MAP|mean\s*arterial\s*pressure|glucose|blood\s*sugar|temperature|temp|fever|SpO2|O2\s*sat|oxygen\s*saturation|heart\s*rate|HR|pulse)\b/gi;
const COND_RE = /(exceeds|is\s+above|above|over|greater\s+than|more\s+than|higher\s+than|>|drops\s+below|falls\s+below|goes\s+below|below|under|less\s+than|lower\s+than|<|bumaba\s+sa)\s*(\d+(?:\.\d+)?)(?:\s*\/\s*\d+)?/gi;

function vitalKey(name) {
  const n = name.toLowerCase().replace(/\s+/g, ' ');
  if (n.startsWith('systolic') || n === 'bp' || n === 'blood pressure') return 'systolic';
  if (n === 'diastolic') return 'diastolic';
  if (n === 'map' || n.startsWith('mean arterial')) return 'map';
  if (n === 'glucose' || n === 'blood sugar') return 'glucose';
  if (n.startsWith('temp') || n === 'fever') return 'temp';
  if (n === 'spo2' || n === 'o2 sat' || n.startsWith('oxygen')) return 'spo2';
  return 'hr';
}
const VITAL_LABEL = { systolic: 'systolic BP', diastolic: 'diastolic BP', map: 'MAP', glucose: 'glucose', temp: 'temp', spo2: 'SpO2', hr: 'heart rate' };

function readLimits(sentence, v) {
  if (!/\b(if|kung|when)\b/i.test(sentence)) return null;
  const names = [...sentence.matchAll(VITAL_RE)];
  const conds = [];
  names.forEach((nm, i) => {
    const start = nm.index + nm[0].length;
    const end = i + 1 < names.length ? names[i + 1].index : sentence.length;
    const seg = sentence.slice(start, end);
    for (const c of seg.matchAll(COND_RE)) {
      const op = /exceed|above|over|greater|more|higher|>/i.test(c[1]) ? '>' : '<';
      conds.push({ key: vitalKey(nm[1]), op, limit: Number(c[2]) });
    }
  });
  if (conds.length === 0) return null;
  const current = {
    systolic: v.systolic, diastolic: v.diastolic, temp: v.temp_c, spo2: v.spo2, hr: v.heart_rate, glucose: null,
    map: (v.systolic != null && v.diastolic != null) ? Math.round((v.systolic + 2 * v.diastolic) / 3) : null,
  };
  const needAll = /&|\band\b/i.test(sentence.replace(/before.*$/i, ''));
  const results = conds.map(c => {
    const now = current[c.key];
    if (now == null) return { ...c, now: null, met: null };
    return { ...c, now, met: c.op === '>' ? now > c.limit : now < c.limit };
  });
  const checkable = results.filter(r => r.met !== null);
  let reached = false;
  if (checkable.length > 0) reached = needAll ? checkable.length === results.length && checkable.every(r => r.met) : checkable.some(r => r.met);
  const nowText = results.map(r => `${VITAL_LABEL[r.key]} ${r.now == null ? 'not measured' : 'now ' + r.now}`).join(', ');
  return { text: sentence.replace(/\.$/, ''), reached, checkable: checkable.length > 0, nowText };
}

// ---------- Main ----------
const output = [];

for (const item of $input.all()) {
  const v = item.json;
  const tasks = [];
  const flags = Array.isArray(v.flags) ? [...v.flags] : [];
  const medsScheduled = [], medsOngoing = [], medsNeedsChecking = [], giveNow = [];
  const limitsWatch = [], limitsReached = [];
  let n = 0;

  function addTask(t) {
    n += 1;
    tasks.push({
      task_id: `${v.handover_id}-T${n}`,
      handover_id: v.handover_id, patient_id: v.patient_id, room: v.room, ward: v.ward,
      incoming_nurse: v.incoming_nurse,
      task_type: t.type, task: t.task,
      due_time: t.due ? dateTimeText(t.due) : (t.dueText || ''),
      window_start: t.start && t.type === 'Medication' ? clockText(t.start) : '',
      window_end: t.end && t.type === 'Medication' ? clockText(t.end) : '',
      event_start: t.start ? isoManila(t.start) : '',
      event_end: t.end ? isoManila(t.end) : '',
      sort_time: t.due ? t.due.getTime() : null,
      on_calendar: t.calendar ? 'Yes' : 'No',
      calendar_color_id: t.type === 'Medication' ? '9' : t.type === 'Doctor order' ? '6' : '2',
      note: t.note || '',
    });
  }
  function scheduleMed(med, h, mi, note) {
    const due = nextOccurrence(h, mi);
    addTask({ type: 'Medication', task: med, due, start: new Date(due.getTime() - BEFORE * MIN), end: new Date(due.getTime() + AFTER * MIN), calendar: true, note });
    medsScheduled.push(`${med} @ ${clockText(due)}`);
  }
  function needsChecking(med, why) {
    addTask({ type: 'Medication', task: med, dueText: 'Needs checking', calendar: false, note: why });
    medsNeedsChecking.push(`${med} (${why})`);
    flags.push(`Medicine time unclear: ${med}`);
  }

  // ----- Medicines -----
  const meds = Array.isArray(v.medication_schedule) ? v.medication_schedule : [];
  if (meds.length === 0) flags.push('No medicines listed');

  for (const entry of meds) {
    const med = String((entry && entry.medication) || 'Unnamed medicine').trim();
    const raw = entry && entry.time != null ? String(entry.time).trim() : '';
    const every = findRepeat(raw);
    const last = raw.match(/last\s+given\s+(?:at\s+)?(.+?)(?:\)|$)/i);
    const lastTime = last ? findClockTimes(last[1])[0] : null;

    if (!raw) {
      needsChecking(med, 'no time written');
    } else if (/\bSTAT\b|\bimmediately\b|\bnow\b/i.test(raw)) {
      addTask({ type: 'Medication', task: med, dueText: 'Give now', calendar: false, note: 'STAT' });
      giveNow.push(med);
    } else if (/continuous/i.test(raw)) {
      addTask({ type: 'Medication', task: med, dueText: 'Ongoing', calendar: false, note: 'Continuous' });
      medsOngoing.push(`${med} (Continuous)`);
    } else if (/\bPRN\b|as\s+needed/i.test(raw)) {
      let note = 'As needed';
      if (every) note += ` (every ${every} hrs)`;
      if (every && lastTime) note += `; next allowed after ${hourMinText((lastTime.h + every) % 24, lastTime.mi)}`;
      const reason = raw.match(/\bfor\s+(.+)$/i);
      if (reason) note += `; for ${reason[1]}`;
      addTask({ type: 'Medication', task: med, dueText: 'As needed', calendar: false, note });
      medsOngoing.push(`${med} (${note})`);
    } else if (/weekly|every\s+(mon|tues|wednes|thurs|fri|satur|sun)day/i.test(raw)) {
      const dayNames = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
      const dm = raw.toLowerCase().match(/(sun|mon|tue|wed|thu|fri|sat)[a-z]*day/);
      const t = findClockTimes(raw)[0];
      if (!dm || !t) { needsChecking(med, `unclear weekly time "${raw}"`); continue; }
      const due = nextOccurrence(t.h, t.mi);
      if (manilaParts(due).wd === dayNames.indexOf(dm[1])) {
        scheduleMed(med, t.h, t.mi, `Weekly (${raw})`);
      } else {
        addTask({ type: 'Medication', task: med, dueText: 'Not due this shift', calendar: false, note: raw });
        medsOngoing.push(`${med} (${raw}, not due this shift)`);
      }
    } else if (every && !findClockTimes(raw.replace(/last\s+given.*$/i, '')).length) {
      if (lastTime) {
        const h = Math.floor(lastTime.h + every) % 24;
        scheduleMed(med, h, lastTime.mi, `Every ${every} hrs; last given ${hourMinText(lastTime.h, lastTime.mi)}`);
      } else {
        needsChecking(med, `repeats every ${every} hrs but no start time`);
      }
    } else {
      const times = findClockTimes(raw);
      if (times.length === 0) {
        needsChecking(med, `unclear time "${raw}"`);
      } else {
        const label = times.length > 1 || /[a-z]{3,}/i.test(raw.replace(/\b(am|pm|hrs?)\b/gi, '')) ? raw : '';
        for (const t of times) scheduleMed(med, t.h, t.mi, label);
      }
    }
  }

  // ----- Doctor's orders -----
  const orders = String(v.doctor_orders || '');
  if (!orders) flags.push("No doctor's orders");
  const sentences = orders
    .replace(/\bDr\.\s/g, 'Dr~ ')
    .split(/(?<=[.!?])\s+/)
    .map(s => s.replace(/Dr~ /g, 'Dr. ').trim())
    .filter(Boolean);

  for (const sentence of sentences) {
    const limit = readLimits(sentence, v);
    if (limit) {
      if (limit.reached) limitsReached.push(`${limit.text} (${limit.nowText})`);
      else limitsWatch.push(`${limit.text} (${limit.checkable ? limit.nowText : 'cannot check from vitals'})`);
      continue;
    }
    const clean = sentence.replace(/\.$/, '');
    const times = findClockTimes(sentence);
    const every = findRepeat(sentence);
    if (times.length > 0) {
      for (const t of times) {
        const due = nextOccurrence(t.h, t.mi);
        addTask({ type: 'Doctor order', task: clean, due, start: due, end: new Date(due.getTime() + 30 * MIN), calendar: true });
      }
    } else if (every) {
      if (every >= CARE_MIN_HOURS) {
        const p = manilaParts(NOW);
        let t = makeManila(p.y, p.mo, p.d, p.h + 1, 0);
        const until = NOW.getTime() + SHIFT_HOURS * 60 * MIN;
        while (t.getTime() <= until) {
          addTask({ type: 'Care check', task: clean, due: t, start: t, end: new Date(t.getTime() + 15 * MIN), calendar: true, note: `Every ${every} hrs` });
          t = new Date(t.getTime() + every * 60 * MIN);
        }
      } else {
        const label = every < 1 ? `Every ${Math.round(every * 60)} min` : 'Hourly';
        addTask({ type: 'Care check', task: clean, dueText: label, calendar: false, note: `${label}, too frequent for the calendar` });
      }
    } else if (/\bcontinuous(ly)?\b/i.test(sentence)) {
      addTask({ type: 'Care check', task: clean, dueText: 'Ongoing', calendar: false, note: 'Continuous' });
    }
  }

  if (limitsReached.length) flags.push('Notify doctor now');
  if (meds.length === 0 && !orders) flags.push('Incomplete handover');

  output.push({
    json: {
      ...v,
      meds_scheduled: medsScheduled.join('; '),
      meds_ongoing_or_prn: medsOngoing.join('; '),
      meds_needs_checking: medsNeedsChecking.join('; '),
      give_now: giveNow.join('; '),
      doctor_alert: limitsReached.join('; '),
      doctor_limits_watch: limitsWatch.join('; '),
      tasks,
      task_count: tasks.length,
      calendar_count: tasks.filter(t => t.on_calendar === 'Yes').length,
      flags,
    },
  });
}

return output;