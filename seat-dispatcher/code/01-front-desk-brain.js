// FRONT DESK BRAIN
// Handles every event in time order, ONE AT A TIME (like a single queue line).
// It keeps its own seat list in memory and updates it after every event,
// so the next person always sees the latest seats. No seat is given twice.

// ===== SETTINGS =====
const ZONES = ['Silent Study', 'Group Collaboration', 'Dedicated Desk Pods'];
const MAX_HOURS = 21; // HomeRoom whole day = 21 hours

// HomeRoom rates (as of Dec 2, 2024): 1 hour = 89, 5 hours = 269, whole day = 500
// We charge the cheapest mix of 1-hour and 5-hour blocks, never more than 500.
function price(hours) {
  let best = Infinity;
  for (let fives = 0; fives <= Math.ceil(hours / 5); fives++) {
    const rest = Math.max(0, hours - fives * 5);
    best = Math.min(best, fives * 269 + rest * 89);
  }
  return Math.min(best, 500);
}

// ===== TIME HELPERS (Manila time = UTC + 8 hours) =====
const HOUR = 3600000, MIN = 60000, PH = 8 * HOUR;
const pad = n => String(n).padStart(2, '0');
function toSheet(ms) { if (ms == null) return ''; const d = new Date(ms + PH); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`; }
function fromSheet(s) { const m = String(s || '').match(/(\d{4})-(\d{1,2})-(\d{1,2})[ T](\d{1,2}):(\d{2})/); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) - PH : null; }
function nice(ms) { if (ms == null) return 'unknown'; const d = new Date(ms + PH); let h = d.getUTCHours(); const ap = h >= 12 ? 'PM' : 'AM'; h = h % 12 || 12; return `${h}:${pad(d.getUTCMinutes())} ${ap}`; }
const peso = n => '₱' + Number(n).toLocaleString('en-US');

// ===== LOAD EVERYTHING =====
const data = $('Get Check-in Data').first().json;
const batch = (data.processing_batch_metadata || {}).batch_id || 'BATCH';
const events = [...(data.raw_incoming_payloads || [])]
  .sort((a, b) => (new Date(a.timestamp) - new Date(b.timestamp)) || (a.sequence - b.sequence));

const sheetSeats = $('Read Seats').all().map(i => i.json).filter(r => r.seat_id);
const logRows = $('Read Log').all().map(i => i.json).filter(r => r.batch_id);
const waitRows = $('Read Waitlist').all().map(i => i.json).filter(r => r.user_id);

// First run: the Seats tab is empty, so we start from their seat list.
const firstRun = sheetSeats.length === 0;
const seats = {};
if (firstRun) {
  for (const s of data.seat_inventory_snapshot_state || []) {
    seats[s.seat_id] = { seat_id: s.seat_id, zone: s.zone, status: s.status, occupant_id: s.occupant || '', occupant_name: '', occupant_email: '', start: null, end: s.expires ? new Date(s.expires).getTime() : null, updated: null };
  }
} else {
  for (const r of sheetSeats) {
    seats[r.seat_id] = { seat_id: r.seat_id, zone: r.zone, status: r.status, occupant_id: r.occupant_id || '', occupant_name: r.occupant_name || '', occupant_email: r.occupant_email || '', start: fromSheet(r.start_time), end: fromSheet(r.end_time), updated: fromSheet(r.updated_at) };
  }
}
const changed = new Set(firstRun ? Object.keys(seats) : []);

// Events already in the Log are skipped, so running twice never doubles anything.
const done = new Set(logRows.filter(r => r.batch_id === batch).map(r => String(r.sequence)));

// People still waiting, in the order they joined.
const waitlist = waitRows.filter(r => r.status === 'Waiting').map(r => ({ ...r, hours: Number(r.hours) }));
const waitChanged = {};
const logs = [], emails = [];

// ===== SMALL HELPERS =====
function addLog(ms, seq, event, user, seat, result, hours, amount, note) {
  logs.push({ logged_at: toSheet(ms), batch_id: batch, sequence: seq, event, user: user || '', seat_id: seat || '', result, hours: hours || '', amount: amount || 0, note });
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
  if (!address) return; // people from before today's data have no email on file
  emails.push({ to: address, subject, html: card(color, title, name, address, rows, extra) });
}
function freeSeat(zone) {
  return Object.values(seats).filter(s => s.zone === zone && s.status === 'Available').sort((a, b) => a.seat_id.localeCompare(b.seat_id))[0];
}
function seatPerson(seat, p, ms, seq, fromWaitlist) {
  Object.assign(seat, { status: 'Occupied', occupant_id: p.user_id, occupant_name: p.name, occupant_email: p.email, start: ms, end: ms + p.hours * HOUR, updated: ms });
  changed.add(seat.seat_id);
  const amount = price(p.hours);
  addLog(ms, seq, fromWaitlist ? 'Seated from waitlist' : 'Check-in', p.name, seat.seat_id, 'Seated', p.hours, amount, `${seat.zone}, pass ends ${nice(seat.end)}`);
  sendEmail(p.name, p.email,
    fromWaitlist ? `Good news! Seat ${seat.seat_id} is ready for you` : `Seat ${seat.seat_id} is yours until ${nice(seat.end)}`,
    '#2e7d32', fromWaitlist ? 'A seat just opened up for you!' : 'Check-in confirmed',
    [['Seat', seat.seat_id], ['Zone', seat.zone], ['Start', nice(ms)], ['Ends', nice(seat.end)], ['Pass', `${p.hours} hour(s)`], ['Amount', peso(amount)]],
    `<p style="padding:0 18px;font-size:14px">We'll email you 15 minutes before your time ends, so you can extend with one click. No need to go to the desk.</p>`);
}
function serveWaitlist(zone, ms, seq) {
  const idx = waitlist.findIndex(w => w.zone === zone);
  if (idx === -1) return;
  const seat = freeSeat(zone);
  if (!seat) return;
  const w = waitlist.splice(idx, 1)[0];
  seatPerson(seat, w, ms, seq, true);
  waitChanged[w.user_id] = { ...w, status: 'Seated', seat_id: seat.seat_id, updated_at: toSheet(ms) };
}

// ===== THE QUEUE LINE: handle each event in order =====
for (const ev of events) {
  const seq = String(ev.sequence);
  if (done.has(seq)) continue;
  const ms = new Date(ev.timestamp).getTime();

  if (ev.event_type === 'digital_checkin') {
    const p = { user_id: ev.user_id, name: ev.full_name, email: ev.email, zone: ev.requested_zone, hours: Number(ev.pass_duration_hours) };
    // 1. Check the pass and the zone
    if (!Number.isInteger(p.hours) || p.hours < 1 || p.hours > MAX_HOURS || !ZONES.includes(p.zone)) {
      const why = !ZONES.includes(p.zone) ? `Unknown zone "${p.zone}"` : `Invalid pass length (${ev.pass_duration_hours} hours)`;
      addLog(ms, seq, 'Check-in', p.name, '', 'Rejected', '', 0, why);
      sendEmail(p.name, p.email, 'We could not process your check-in', '#c62828', 'Check-in not processed',
        [['Reason', why], ['What to do', 'Pick a 1 to 21 hour pass in Silent Study, Group Collaboration or Dedicated Desk Pods']]);
      continue;
    }
    // 2. Give a free seat, or put them on the waitlist
    const seat = freeSeat(p.zone);
    if (seat) {
      seatPerson(seat, p, ms, seq, false);
    } else {
      const w = { ...p, joined_at: toSheet(ms), status: 'Waiting', seat_id: '', updated_at: toSheet(ms) };
      waitlist.push(w);
      waitChanged[p.user_id] = w;
      const place = waitlist.filter(x => x.zone === p.zone).length;
      const others = ZONES.filter(z => z !== p.zone && freeSeat(z)).join(', ') || 'None right now';
      addLog(ms, seq, 'Check-in', p.name, '', 'Waitlisted', p.hours, 0, `${p.zone} is full, #${place} in line`);
      sendEmail(p.name, p.email, `${p.zone} is full, you are #${place} in line`, '#ef6c00', "You're on the waitlist",
        [['Zone', p.zone], ['Your place in line', `#${place}`], ['Pass', `${p.hours} hour(s)`], ['Other zones with free seats', others]],
        `<p style="padding:0 18px;font-size:14px">No need to wait at the desk. We'll email you the moment a seat opens up. You only pay once you're seated.</p>`);
    }

  } else if (ev.event_type === 'pass_extension') {
    const seat = seats[ev.seat_id];
    const add = Number(ev.additional_hours);
    const who = seat ? (seat.occupant_name || seat.occupant_id) : ev.session_id;
    if (!seat || seat.status === 'Available' || !(add > 0)) {
      addLog(ms, seq, 'Extension', who, ev.seat_id, 'Rejected', add || '', 0, !seat ? 'Unknown seat' : (seat.status === 'Available' ? 'Nobody is in this seat' : 'Invalid hours'));
      continue;
    }
    const before = seat.status;
    seat.end = (seat.end || ms) + add * HOUR;
    seat.status = 'Occupied'; // an Expiring seat goes back to Occupied
    seat.updated = ms;
    changed.add(seat.seat_id);
    const amount = price(add);
    addLog(ms, seq, 'Extension', who, seat.seat_id, 'Extended', add, amount, `${before} > Occupied, now ends ${nice(seat.end)}${seat.occupant_email ? '' : ' (no email on file)'}`);
    sendEmail(seat.occupant_name, seat.occupant_email, `Extended! Seat ${seat.seat_id} is yours until ${nice(seat.end)}`, '#1565c0', 'Extension confirmed',
      [['Seat', seat.seat_id], ['Added', `${add} hour(s)`], ['New end time', nice(seat.end)], ['Amount', peso(amount)]]);

  } else if (ev.event_type === 'manual_checkout') {
    const seat = seats[ev.seat_id];
    if (!seat || seat.status === 'Available') {
      addLog(ms, seq, 'Checkout', ev.session_id, ev.seat_id, 'Rejected', '', 0, !seat ? 'Unknown seat' : 'Seat is already free');
      continue;
    }
    const who = seat.occupant_name || seat.occupant_id;
    const used = seat.start != null ? Math.max(0, Math.round((ms - seat.start) / MIN)) : null;
    const usedText = used == null ? 'unknown' : (used >= 60 ? `${Math.floor(used / 60)} hr ${used % 60} min` : `${used} min`);
    addLog(ms, seq, 'Checkout', who, seat.seat_id, 'Checked out', '', 0, `Used ${usedText}${seat.occupant_email ? '' : ' (no email on file)'}`);
    sendEmail(seat.occupant_name, seat.occupant_email, 'Thanks for studying at HomeRoom! Your receipt', '#6a1b9a', 'Checkout receipt',
      [['Seat', seat.seat_id], ['Zone', seat.zone], ['Time in', nice(seat.start)], ['Time out', nice(ms)], ['Time used', usedText], ['Payment', 'Paid at check-in']]);
    Object.assign(seat, { status: 'Available', occupant_id: '', occupant_name: '', occupant_email: '', start: null, end: null, updated: ms });
    changed.add(seat.seat_id);
    serveWaitlist(seat.zone, ms, seq); // next person in line gets the seat right away

  } else {
    addLog(ms, seq, ev.event_type || 'Unknown', '', ev.seat_id || '', 'Rejected', '', 0, 'Unknown event type');
  }
}

// ===== OUTPUT: 4 piles for the next blocks =====
const seatRows = [...changed].sort().map(id => {
  const s = seats[id];
  return { seat_id: s.seat_id, zone: s.zone, status: s.status, occupant_id: s.occupant_id, occupant_name: s.occupant_name, occupant_email: s.occupant_email, start_time: toSheet(s.start), end_time: toSheet(s.end), warn_time: s.end != null ? toSheet(s.end - 15 * MIN) : '', updated_at: toSheet(s.updated) };
});
const waitOut = Object.values(waitChanged).map(w => ({ user_id: w.user_id, name: w.name, email: w.email, zone: w.zone, hours: w.hours, joined_at: w.joined_at, status: w.status, seat_id: w.seat_id || '', updated_at: w.updated_at }));
return [{ json: { seats: seatRows, logs, waitlist: waitOut, emails } }];
