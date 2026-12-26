// CHECK THE CLOCK
// Walks the floor: looks at every taken seat and compares its end time with "now".
//   15 minutes or less left  -> seat becomes Expiring + warning email with an Extend link
//   time is up               -> seat becomes Available + receipt email,
//                               then the next person on that zone's waitlist gets the seat

// ===== DEMO SETTINGS =====
const MINUTES_TO_JUMP = 0;      // demo time machine: try 100, then 125
const USE_REAL_CLOCK = false;   // true = use the real time (real-life mode)
const DEMO_START = '2026-11-08T13:33:00Z'; // last event in their data (9:33 PM Manila)
const EXTEND_LINK = 'https://example.com/your-extend-link'; // simulated button

// ===== TIME HELPERS (Manila time = UTC + 8 hours) =====
const HOUR = 3600000, MIN = 60000, PH = 8 * HOUR;
const pad = n => String(n).padStart(2, '0');
function toSheet(ms) { if (ms == null) return ''; const d = new Date(ms + PH); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`; }
function fromSheet(s) { const m = String(s || '').match(/(\d{4})-(\d{1,2})-(\d{1,2})[ T](\d{1,2}):(\d{2})/); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) - PH : null; }
function nice(ms) { if (ms == null) return 'unknown'; const d = new Date(ms + PH); let h = d.getUTCHours(); const ap = h >= 12 ? 'PM' : 'AM'; h = h % 12 || 12; return `${h}:${pad(d.getUTCMinutes())} ${ap}`; }
const peso = n => '₱' + Number(n).toLocaleString('en-US');
function price(hours) { let best = Infinity; for (let f = 0; f <= Math.ceil(hours / 5); f++) best = Math.min(best, f * 269 + Math.max(0, hours - f * 5) * 89); return Math.min(best, 500); }

const now = USE_REAL_CLOCK ? Date.now() : Date.parse(DEMO_START) + MINUTES_TO_JUMP * MIN;

// ===== LOAD =====
const seats = $('Clock Read Seats').all().map(i => i.json).filter(r => r.seat_id).map(r => ({
  ...r, start: fromSheet(r.start_time), end: fromSheet(r.end_time) }));
const waitlist = $('Clock Read Waitlist').all().map(i => i.json).filter(r => r.user_id && r.status === 'Waiting')
  .map(r => ({ ...r, hours: Number(r.hours) }));
const changed = new Set(), waitChanged = {}, logs = [], emails = [];

function addLog(event, user, seat, result, hours, amount, note) {
  logs.push({ logged_at: toSheet(now), batch_id: 'CLOCK CHECK', sequence: 'clock', event, user: user || '', seat_id: seat || '', result, hours: hours || '', amount: amount || 0, note });
}
function card(color, title, name, address, rows, extra) {
  const r = rows.map(([k, v]) => `<tr><td style="padding:6px 14px;color:#666">${k}</td><td style="padding:6px 14px;font-weight:bold">${v}</td></tr>`).join('');
  return `<div style="font-family:Arial,sans-serif;max-width:520px;border:1px solid #ddd;border-radius:8px;overflow:hidden">
<div style="background:${color};color:#fff;padding:14px 18px;font-size:18px;font-weight:bold">${title}</div>
<div style="padding:8px 18px;background:#f4f4f4;font-size:12px;color:#555">Demo copy for: ${name} &lt;${address}&gt;</div>
<p style="padding:0 18px;font-size:14px">Hi ${name},</p>
<table style="margin:4px 4px 10px;font-size:14px">${r}</table>${extra || ''}
<div style="padding:12px 18px;font-size:12px;color:#888;border-top:1px solid #eee">HomeRoom Co-Working and Study Lounge, 1521 Dapitan St, Sampaloc, Manila</div></div>`;
}
function sendEmail(name, address, subject, color, title, rows, extra) {
  if (!address) return;
  emails.push({ to: address, subject, html: card(color, title, name, address, rows, extra) });
}

// Earliest end time first, so the first seat to free up goes to the first person waiting
const taken = seats.filter(s => (s.status === 'Occupied' || s.status === 'Expiring') && s.end != null).sort((a, b) => a.end - b.end);

for (const s of taken) {
  const who = s.occupant_name || s.occupant_id;
  if (now >= s.end) {
    // ===== TIME IS UP =====
    const used = s.start != null ? Math.round((s.end - s.start) / MIN) : null;
    const usedText = used == null ? 'unknown' : `${Math.floor(used / 60)} hr ${used % 60} min`;
    addLog('Timeout', who, s.seat_id, 'Timed out', '', 0, `Pass ended ${nice(s.end)}, seat freed${s.occupant_email ? '' : ' (no email on file)'}`);
    sendEmail(s.occupant_name, s.occupant_email, "Time's up! Thanks for studying at HomeRoom", '#6a1b9a', "Time's up receipt",
      [['Seat', s.seat_id], ['Zone', s.zone], ['Time in', nice(s.start)], ['Time out', nice(s.end)], ['Time used', usedText], ['Payment', 'Paid at check-in']],
      `<p style="padding:0 18px;font-size:14px">Your seat has been released for the next student. See you again!</p>`);
    Object.assign(s, { status: 'Available', occupant_id: '', occupant_name: '', occupant_email: '', start: null, end: null });
    changed.add(s);
    // Next person in line for this zone gets the seat
    const idx = waitlist.findIndex(w => w.zone === s.zone);
    if (idx !== -1) {
      const w = waitlist.splice(idx, 1)[0];
      const end = now + w.hours * HOUR, amount = price(w.hours);
      Object.assign(s, { status: 'Occupied', occupant_id: w.user_id, occupant_name: w.name, occupant_email: w.email, start: now, end });
      waitChanged[w.user_id] = { ...w, status: 'Seated', seat_id: s.seat_id, updated_at: toSheet(now) };
      addLog('Seated from waitlist', w.name, s.seat_id, 'Seated', w.hours, amount, `Waited since ${w.joined_at}, pass ends ${nice(end)}`);
      sendEmail(w.name, w.email, `Good news! Seat ${s.seat_id} is ready for you`, '#2e7d32', 'A seat just opened up for you!',
        [['Seat', s.seat_id], ['Zone', s.zone], ['Start', nice(now)], ['Ends', nice(end)], ['Pass', `${w.hours} hour(s)`], ['Amount', peso(amount)]],
        `<p style="padding:0 18px;font-size:14px">Head straight to your seat. No need to stop at the desk.</p>`);
    }
  } else if (s.end - now <= 15 * MIN && s.status === 'Occupied') {
    // ===== 15 MINUTES OR LESS LEFT =====
    s.status = 'Expiring';
    changed.add(s);
    const left = Math.ceil((s.end - now) / MIN);
    addLog('Warning', who, s.seat_id, 'Warned', '', 0, `${left} min left, ends ${nice(s.end)}${s.occupant_email ? '' : ' (no email on file)'}`);
    const link = `${EXTEND_LINK}?seat=${encodeURIComponent(s.seat_id)}&hours=1`;
    sendEmail(s.occupant_name, s.occupant_email, `${left} minutes left on seat ${s.seat_id}`, '#f9a825', 'Your time is almost up',
      [['Seat', s.seat_id], ['Ends at', nice(s.end)], ['Time left', `${left} minutes`]],
      `<div style="padding:4px 18px 14px"><a href="${link}" style="display:inline-block;background:#2e7d32;color:#fff;text-decoration:none;padding:12px 20px;border-radius:6px;font-weight:bold">Extend +1 hour (₱89)</a>
<p style="font-size:13px;color:#555">One click, no need to talk to the desk. If you don't extend, your seat is released at ${nice(s.end)}.</p></div>`);
  }
}

const SEAT_COLS = ['seat_id', 'zone', 'status', 'occupant_id', 'occupant_name', 'occupant_email'];
const seatRows = [...changed].map(s => {
  const row = {}; for (const c of SEAT_COLS) row[c] = s[c] || '';
  return { ...row, start_time: toSheet(s.start), end_time: toSheet(s.end), warn_time: s.end != null ? toSheet(s.end - 15 * MIN) : '', updated_at: toSheet(now) };
});
const waitOut = Object.values(waitChanged).map(w => ({ user_id: w.user_id, name: w.name, email: w.email, zone: w.zone, hours: w.hours, joined_at: w.joined_at, status: w.status, seat_id: w.seat_id, updated_at: w.updated_at }));
if (logs.length === 0) addLog('Check', '', '', 'Nothing due', '', 0, `Checked at ${nice(now)}, no seats ending in the next 15 minutes`);
return [{ json: { checked_at: nice(now), seats: seatRows, logs, waitlist: waitOut, emails } }];
