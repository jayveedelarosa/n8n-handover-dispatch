# HomeRoom Seat Dispatcher

An n8n workflow that gives out study lounge seats, keeps the waitlist, and frees seats when time is up.

We built it in about 2 hours at the Hack with the Flow finals, where it became **Track C Champion**. It is a hackathon project, not an official HomeRoom product.

[Back to the main page](../README.md)

## The flow

![Full Seat Dispatcher canvas in n8n: the Front Desk flow on top and the Clock Checker flow below, each ending in four save and notify branches](screenshots/seat-canvas.png)

The workflow has two parts that share one Google Sheet.

**Front Desk** starts by hand.

1. Get the check-ins, extensions, and checkouts.
2. Read the Seats, Log, and Waitlist tabs.
3. Handle each event in time order, one at a time.
4. Save the seat changes, log rows, and waitlist changes, then send emails.

![Front Desk part after a finished run, showing 7 seat rows, 17 log rows, 6 waitlist rows, and 13 emails](screenshots/seat-canvas-front-desk.png)

**Clock Checker** is set to run every 5 minutes.

1. Read the Seats and Waitlist tabs.
2. If a person has 15 minutes or less left, mark the seat as Expiring and log a warning. If we have the person's email, send them a warning email too.
3. If time is up, free the seat and give it to the next person waiting for that zone.
4. Save and send emails, the same way as the Front Desk.

The notes on the canvas are from the original build, so they mention 15 check-ins, and "Robot 1" means the Front Desk.

The workflow assumes Manila time (UTC+8).

## The blocks

| Block | What it does |
|---|---|
| Start | Runs the Front Desk by hand |
| Get Check-in Data | Gets the events and the starting seat list |
| Read Seats, Read Log, Read Waitlist | Read the latest state from the Sheet |
| Front Desk Brain | Makes every seat decision |
| Seat Changes, Log Rows, Waitlist Changes, Emails | Split the result into four lists |
| Update Seats, Add to Log, Update Waitlist, Send Email | Save each list or send it |
| Run Clock Now (every 5 min) | Runs the Clock Checker |
| Clock Read Seats, Clock Read Waitlist | Read the latest state from the Sheet |
| Check the Clock | Finds seats that are ending or finished |
| The other blocks starting with "Clock" | Split, save, and send, the same way as the Front Desk |

The code from each Code block is in [code/](code/), numbered in running order. Start with [01-front-desk-brain.js](code/01-front-desk-brain.js) and [06-check-the-clock.js](code/06-check-the-clock.js).

## Sheet tabs and columns

Make one Google Sheet with these three tabs. Put the column names in row 1 and leave the rest empty.

**Seats** (matching column: `seat_id`)

```text
seat_id, zone, status, occupant_id, occupant_name, occupant_email, start_time, end_time, warn_time, updated_at
```

**Log** (only adds rows, so it has no matching column)

```text
logged_at, batch_id, sequence, event, user, seat_id, result, hours, amount, note
```

**Waitlist** (matching column: `user_id`)

```text
user_id, name, email, zone, hours, joined_at, status, seat_id, updated_at
```

**Date columns.** The workflow fills in the dates, so you do not type them. They must show as year-month-day and 24-hour time, like `2026-11-08 21:00`. These are the date columns:

- **Seats:** `start_time`, `end_time`, `warn_time`, `updated_at`
- **Log:** `logged_at`
- **Waitlist:** `joined_at`, `updated_at`

If Google Sheets shows them another way, select those columns, open **Format > Number > Custom number format**, and enter `yyyy-mm-dd hh:mm`. This matters because the workflow reads the dates back. If it cannot read an `end_time`, the Clock Checker skips that seat.

## Setup

1. Import [seat-dispatcher.json](workflows/seat-dispatcher.json) into n8n.
2. Make the three tabs above.
3. In all 11 Google Sheets blocks, choose your Google account and replace `YOUR_SHEET_ID`. The ID is the long part of the Sheet link between `/d/` and `/edit`.
4. In the 6 blocks that write to the Sheet, check that the mapping is **Map Automatically**. Pick the matching column again where the block needs one. **Add to Log** and **Clock Add to Log** only add rows, so they have none. n8n can reset the mapping when you pick a document.
5. In **Send Email** and **Clock Send Email**, choose your Gmail account and replace `your-inbox@example.com` with your own test inbox.
6. Load the data in one of the two ways below, then run **Start**.

**Option A: paste the sample data.**

1. Open [seat-events.json](sample-data/seat-events.json) on GitHub and click **Copy raw file**. Do not copy from a browser's formatted JSON view. That removes the brackets and causes an error.
2. In n8n, open **Get Check-in Data**. Do not run it first.
3. Click the pencil icon at the top right of the Output panel, paste the text, and save.
4. Check that n8n shows "This data is pinned for test executions".

Pinned data works only when you run the workflow by hand.

**Option B: use your own link.** Replace `https://example.com/your-seat-events` with a link that returns the same shape as the sample file. If the link returns plain text, open **Options > Response** in the block and set **Response Format** to JSON.

### Clock settings

These are at the top of the **Check the Clock** block.

| Setting | Saved value | Meaning |
|---|---|---|
| `USE_REAL_CLOCK` | `false` | Use a fixed demo time. Set it to `true` to use the real time. |
| `DEMO_START` | Nov 8, 2026, 9:33 PM in Manila | The demo time |
| `MINUTES_TO_JUMP` | `0` | How far to move the demo time forward |
| `EXTEND_LINK` | A placeholder | The link behind the Extend button |

The clock does not move while `USE_REAL_CLOCK` is `false`. To see the demo, run the Front Desk first. Then set `MINUTES_TO_JUMP` to 100 and run the Clock Checker, and do it again with 125.

For real time, set `USE_REAL_CLOCK` to `true` and publish the workflow (older n8n versions call this activating it).

## Sample data

[seat-events.json](sample-data/seat-events.json) is small and fictional. It has 4 seats and 10 events, and the events are out of order on purpose. Running the Code blocks on it outside n8n gives:

| Run | Result |
|---|---|
| Front Desk | 12 log rows, 2 people seated from the waitlist, 2 bad check-ins rejected, 10 emails |
| Front Desk again | Nothing changes |
| Clock at 0 | One "Nothing due" log row |
| Clock at 100 | 1 warning |
| Clock at 125 | 1 seat freed, 1 person seated from the waitlist, 1 warning |

There are more log rows than events because seating someone from the waitlist gets its own row.

## Demo run

15 events, 7 seats, 0 double-bookings, and 4 people seated from the waitlist. A second Front Desk run changed nothing. The names, emails, and IDs in the screenshots are made-up sample data.

**The log.** Every decision gets a row. The highlighted rows came from the Clock Checker.

![Log tab with 15 events in time order, then Clock Checker rows for warnings, timeouts, and people seated from the waitlist](screenshots/seat-log.png)

**The seat board.** This was an extra tab in our Sheet. The workflow does not create it, and it is not included here.

![Live seat board with seat totals per zone and the status, occupant, and end time of all 7 seats](screenshots/seat-board.png)

**The warning email.** The Extend button was simulated.

![Warning email that says seat GC-01 has 10 minutes left, with a green button to extend by 1 hour](screenshots/seat-warning-email.png)

## Limits

- There are no automatic retries and no error alert workflow.
- The Extend button link was simulated. Clicking it does not extend a seat.
- The saved file uses a fixed demo time, so the clock does not move until you change the [clock settings](#clock-settings).
- All emails go to one test inbox. Each one says who it was meant for. Change this before real use.
- People already seated in the starting seat list have no email on file, so they get no emails.
- The Front Desk reads a batch of events when you start it. It does not take live check-ins.
- If a run fails after saving the seats but before saving the log, the next run may handle the same events again.
- If a run fails after saving the log, the next run skips those events, so waitlist updates or emails can be missed.
- If both parts run at the same moment, they can read the same old seat list. We did not add a lock.
- The Clock Checker adds a "Nothing due" row each time it finds nothing, so the log keeps growing.
- The zones, prices, and HomeRoom name and address are written in the code. Change them before you adapt this for another place.
