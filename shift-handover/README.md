# Healthcare Shift Handover

An n8n workflow that turns nurse handover notes into a task list, calendar reminders, and emails for the next shift. It is fully rule-based.

We built it for the Hack with the Flow qualifier (Track D), and it took us to the **Top 12**.

> This is a hackathon project. Do not use it for real patient care. The scoring uses demo thresholds and is not medical advice.

[Back to the main page](../README.md)

## The flow

![Full Shift Handover canvas in n8n, with numbered areas for getting the notes, scoring, skipping duplicates, logging, reminders, nurse emails, critical alerts, and the data link failure email](screenshots/handover-canvas.png)

You will see the word "endorsement" on the canvas and in the emails. It is the term used in the Philippines for a nurse shift handover.

These numbers match the numbers on the canvas. Step 4 runs after steps 5 to 8, and step 9 runs only if the data link fails.

1. Get the handover notes and split them into one item per handover.
2. Read the vital signs, medicine times, and doctor's orders from the text, then score the vital signs. Keep the higher of our score and the nurse's label, so we never lower the nurse's label.
3. Skip handovers that are already in the Handover Log.
4. Add a Run Log row. If there are new handovers, send the head nurse a shift summary.
5. Save the handovers and tasks to Google Sheets.
6. Add timed tasks to Google Calendar.
7. Send one checklist email to each incoming nurse.
8. Send the head nurse one alert for each Critical patient.
9. If the data link fails, email the team.

The canvas note about the "official data link" is from the original build, and that link no longer works.

## The blocks

| Block | What it does |
|---|---|
| When clicking 'Execute workflow' | Starts the workflow by hand |
| Settings | Email addresses, reminder times, and test mode |
| Healthcare Shift Handover & Checklist Dispatch | Gets the handover notes |
| Alert Team | Emails the team if the notes cannot be loaded |
| Split Into Patients | Makes one item per handover |
| Add Test Notes | Adds messy test notes, only when `test_mode` is true |
| Read Vitals | Finds blood pressure, heart rate, oxygen, and temperature |
| Read Medicine Times and Orders | Builds the task list and flags unclear times |
| Score Urgency | Sets the final urgency |
| Read Log, Keep New Only | Skip repeats and find the newest note per patient |
| Make Sheet Rows, Log Handover | Save each handover |
| Needs Checking?, Add to Needs Review | Save handovers that a person should check |
| Make Task Rows, Add Tasks | Save each task |
| Make Calendar Events, Create Event | Add timed reminders |
| Read Staff Directory, Build Nurse Checklists, Send Checklist | Email each incoming nurse |
| Route by Urgency, Build Critical Alert, Critical Alert | Alert the head nurse about Critical patients |
| Not critical: covered in endorsement | Ends the path for everyone else |
| Make Run Log Row, Add to Run Log | Record every run |
| Build Shift Summary, Shift Summary | Email the head nurse when there are new handovers |

The code from each Code block is in [code/](code/), numbered in running order. Start with [03-read-medicine-times-and-orders.js](code/03-read-medicine-times-and-orders.js) and [04-score-urgency.js](code/04-score-urgency.js).

## Sheet tabs and columns

Make one Google Sheet with these five tabs. Put the column names in row 1.

**Handover Log** (matching column: `handover_id`)

```text
handover_id, received_at, ward, room, patient_id, outgoing_nurse, incoming_nurse, bp, heart_rate, spo2, on_oxygen, temp_c, nurse_urgency, vitals_score, final_urgency, flags, meds_scheduled, meds_ongoing_or_prn, meds_needs_checking, doctor_orders, doctor_alert, status, processed_at
```

**Needs Review** (matching column: `handover_id`): the same columns as Handover Log, plus these two, which people fill in:

```text
reviewed_by, review_notes
```

**Task Tracker** (matching column: `task_id`)

```text
task_id, handover_id, patient_id, room, ward, incoming_nurse, task_type, task, due_time, window_start, window_end, final_urgency, on_calendar, calendar_event_id, done, done_by, notes
```

The workflow does not fill in `calendar_event_id`, `done`, or `done_by`.

**Staff Directory** (you fill this in)

```text
nurse_name, email
```

Add a row named `DEFAULT`. Its email gets the checklists when a nurse is not on the list or no nurse is named.

**Run Log** (only adds rows, so it has no matching column)

```text
run_at, mode, status, handovers_received, new_handovers, skipped_already_logged, skipped_repeats, critical, high, medium, low, needs_checking, tasks_created, calendar_events, endorsement_emails, critical_alerts, critical_rooms, notes
```

## Setup

The original handover data link no longer works. Use our sample data or your own link.

1. Import [shift-handover.json](workflows/shift-handover.json) into n8n.
2. Make the five tabs above. Copy the rows from [staff-directory.csv](sample-data/staff-directory.csv) into Staff Directory, then change every email to an inbox you own. The example.com addresses do not receive mail.
3. In all 6 Google Sheets blocks, choose your Google account and replace `YOUR_SHEET_ID`. The ID is the long part of the Sheet link between `/d/` and `/edit`.
4. In the 4 blocks that write to the Sheet, check that the mapping is **Map Automatically**. Pick the matching column again where the block needs one. **Add to Run Log** only adds rows, so it has none. n8n can reset the mapping when you pick a document.
5. In **Create Event**, choose your Google Calendar account and replace `YOUR_CALENDAR_ID`. We suggest a separate calendar named "Ward Reminders", because the checklist emails mention that name.
6. In the 4 Gmail blocks (**Send Checklist**, **Critical Alert**, **Alert Team**, and **Shift Summary**), choose your Gmail account.
7. In **Settings**, change these two emails:
   - `head_nurse_email` gets the critical alerts and the shift summary.
   - `default_email` gets the email when the data link fails. It is also the backup if `head_nurse_email` is empty.

   For checklists, the `DEFAULT` row in Staff Directory is used instead of `default_email`. If you leave that row out, `default_email` is used.
8. Load the data in one of the two ways below, then run the workflow.

**Option A: paste the sample data.**

1. Open [handover-notes.json](sample-data/handover-notes.json) on GitHub and click **Copy raw file**. Do not copy from a browser's formatted JSON view. That removes the brackets and causes an error.
2. In n8n, open **Healthcare Shift Handover & Checklist Dispatch**. Do not run it first.
3. Click the pencil icon at the top right of the Output panel, paste the text, and save.
4. Check that n8n shows "This data is pinned for test executions".

Pinned data works only when you run the workflow by hand.

**Option B: use your own link.** Replace `https://example.com/your-handover-notes` with a link that returns the same shape as the sample file: a `submissions` list with one item per handover. If the link returns plain text, open **Options > Response** in the block and set **Response Format** to JSON.

To see more messy input, set `test_mode` to true in **Settings**. This adds 11 built-in test notes. It is false by default.

We used a separate reset workflow to clear test data between demos, and it is not included in this repo.

## Sample data

[handover-notes.json](sample-data/handover-notes.json) has 5 small, fictional handovers. One is a repeat, one patient is Critical, one medicine time is unclear, and one nurse is not in the Staff Directory. Running the Code blocks on it outside n8n gives:

| Run | Result |
|---|---|
| First run | 4 new handovers, 1 repeat skipped, 2 marked for checking, 12 tasks, 9 calendar events, 5 emails |
| Second run | Nothing new, except one Run Log row that says so |

The 5 emails are 3 nurse checklists, 1 critical alert, and 1 shift summary.

## Qualifier test run

20 handovers became 79 tasks, 62 calendar events, and 14 emails: 10 nurse checklists, 3 critical alerts, and 1 shift summary. A second run added no duplicates. The nurses, patients, and IDs in the screenshots are made-up sample data.

**The Run Log.** The first row is the full run. The second row shows that nothing new was made.

![Run Log tab with two runs: 20 new handovers with 79 tasks and 62 calendar events, then a second run that skipped all 20](screenshots/handover-run-log.png)

**The calendar.** Blue is for medicine windows, orange is for doctor's orders, and green is for care checks.

![Google Calendar day view filled with blue medicine windows, orange doctor's orders, and green care checks, labeled by room and patient ID](screenshots/handover-calendar.png)

**A nurse checklist.** Tasks are grouped by hour.

![Checklist email for one nurse with 2 patients, listing the tasks due at 8 AM, 9 AM, and 10 AM](screenshots/handover-checklist-email.png)

**A critical alert.** The head nurse gets one for each Critical patient.

![Critical alert email for room 412-A with vital signs, next tasks, doctor's orders, and notes from the outgoing nurse](screenshots/handover-critical-alert.png)

## Limits

- It is not for real patient care. The scoring is a simplified version of the NEWS2 early warning score, with demo thresholds.
- It reads fixed text patterns, so it can miss wording we did not plan for.
- It starts by hand. There is no schedule.
- The team email covers a failed data link only. A failure in a later block does not send an alert.
- Handovers are logged before the calendar events and emails are made. If one of those fails, the next run skips that handover.
- A handover that arrives in a later run for the same patient does not remove the older tasks or calendar events.
- Times assume the Philippines (UTC+8).
