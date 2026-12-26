# HomeRoom Seat Dispatcher and Shift Handover

Two n8n workflows by team let's git it: one runs the seats of a busy study lounge, and the other turns nurse handover notes into tasks, reminders, and alerts.

**Results at Hack with the Flow: n8n Buildathon**

| Round | Project | Result |
|---|---|---|
| Finals | [HomeRoom Seat Dispatcher](seat-dispatcher/README.md) | **Track C Champion** |
| Qualifier | [Healthcare Shift Handover](shift-handover/README.md) | **Top 12 finalist** |

![Front Desk workflow in n8n after a finished run: it gets the data, handles each event in the Front Desk Brain, then saves seats, log, and waitlist and sends emails](seat-dispatcher/screenshots/seat-canvas-front-desk.png)

> This is a hackathon project. It is not an official HomeRoom product, and it is not a tool for real patient care.

## Our story

**The start.** I was new to n8n and had missed the workshop. Still, three of us from Pamantasan ng Lungsod ng Maynila (PLM) joined Hack with the Flow as team let's git it.

**The qualifier.** We took on Track D, Healthcare Shift Handover, due October 31, 2026. We built a rule-based workflow that reads nurse handover notes and prepares the next shift.

**The call-up.** We made the Top 12, which meant building again, this time live in Manila.

**The finals twist.** On November 8, 2026, we got a new track and a new problem. It was about the very place we were sitting in: HomeRoom Co-Working and Study Lounge handled its seats by hand, which caused lines and overstays. We had about 2 hours to fix that.

**The build.** We made the HomeRoom Seat Dispatcher. It gives out seats, keeps the waitlist, and watches the clock, so nobody at the desk has to.

**The win.** We became Track C Champion. For me, it was a first win after 4 hackathons, 2 finals, and 0 wins.

**The lessons.** We learned two n8n habits the hard way: check the Google Sheets column mapping again after you pick a document, and plan around one Manual Trigger per workflow. More on both in [Hard problems](#hard-problems-and-how-we-solved-them).

## The projects

### 1. Seat Dispatcher

**Problem.** Seats were handled by hand, which caused lines and overstays.

**Solution.** One workflow with two parts:

- **Front Desk** handles events one at a time, in time order. It assigns seats, keeps a waitlist, handles extensions and checkouts, rejects bad input, and logs every decision.
- **Clock Checker** is set to run every 5 minutes. It warns people within 15 minutes of their end time, frees seats when time is up, and seats the next person.

**Demo result.** 15 events, 7 seats, 0 double-bookings, and 4 people seated from the waitlist. A second Front Desk run changed nothing.

![Log tab from our demo run: 15 events handled in time order, followed by Clock Checker rows that warn, free seats, and seat people from the waitlist](seat-dispatcher/screenshots/seat-log.png)

**[See the Seat Dispatcher folder](seat-dispatcher/README.md)**

### 2. Shift Handover

**Problem.** Key details in handover notes are written as free text. The next nurse has to find the medicine times, the doctor's orders, and the patients who need help first.

**Solution.** A rule-based workflow reads each note, scores how urgent the patient is, and sends the right information to Google Sheets, Google Calendar, and Gmail. When a medicine time is unclear, it asks a person to check. It never guesses.

**Test result.** 20 handovers became 79 tasks, 62 calendar events, and 14 emails (10 nurse checklists, 3 critical alerts, and 1 shift summary). A second run added no duplicates.

![Run Log tab with two runs: the first processed 20 new handovers into 79 tasks and 62 calendar events, and the second found nothing new](shift-handover/screenshots/handover-run-log.png)

**[See the Shift Handover folder](shift-handover/README.md)**

## How they work

**Seat Dispatcher**

```mermaid
flowchart LR
  A[Check-ins, extensions, checkouts] --> B[Front Desk]
  C[Every 5 minutes] --> D[Clock Checker]
  S[(Google Sheet)] -->|Current seats, log, and waitlist| B
  S -->|Current seats and waitlist| D
  B --> E[Save seats, log, waitlist]
  D --> E
  B --> F[Send emails]
  D --> F
```

**Shift Handover**

```mermaid
flowchart LR
  A[Handover notes] --> B[Read vitals, medicines, orders]
  B --> C[Score urgency]
  C --> D[Skip duplicates]
  D --> E[Google Sheets log and tasks]
  D --> F[Calendar reminders]
  D --> G[One checklist per nurse]
  D -->|Critical only| H[Head nurse alert]
  D --> I[Run log and shift summary]
```

## Hard problems and how we solved them

**Giving the same seat to two people.** If many check-ins are handled together, two people can see the same free seat. Our Front Desk handles one event at a time and updates its seat list before it looks at the next one.

**Running twice without doubling anything.** The Front Desk skips events that are already in the Log tab. Shift Handover skips handover IDs that are already in the Handover Log tab.

**Unclear medicine times.** A note can say "after lunch" or leave the time blank. We mark it "Needs checking" and send it to a person.

**Lost column mapping.** n8n reset the Google Sheets column mapping after we pasted in ready-made blocks and picked our spreadsheet. We set each write block back to Map Automatically and picked the matching column again where the block needs one.

**One Manual Trigger per workflow.** The Front Desk already used it. We gave the Clock Checker a Schedule Trigger, which we could also run by hand during the demo.

## Setup

You need an n8n account, a Google account, and a Google Sheet for each project.

1. Download the workflow file: [seat-dispatcher.json](seat-dispatcher/workflows/seat-dispatcher.json) or [shift-handover.json](shift-handover/workflows/shift-handover.json).
2. In n8n, make a new workflow. Open the three-dot menu and choose the option to import from a file.
3. Create the Sheet tabs with the exact names and columns listed in the project README.
4. Connect your accounts and replace the placeholders below.
5. Check every Google Sheets block that writes. It should say **Map Automatically**. Pick the matching column listed in the project README where the block needs one. Blocks that only add rows have no matching column.
6. Load the sample data, then run the workflow by hand.

| Blocks to update | What they need |
|---|---|
| Every Google Sheets block | Your Google Sheets account, and your Sheet ID in place of `YOUR_SHEET_ID` |
| Every Gmail block | Your Gmail account |
| Send Email, Clock Send Email (Seat Dispatcher) | Your test inbox in place of `your-inbox@example.com` |
| Create Event (Shift Handover) | Your Google Calendar account, and your calendar ID in place of `YOUR_CALENDAR_ID` |
| Settings (Shift Handover) | Your `default_email` and `head_nurse_email` |
| Get Check-in Data, Healthcare Shift Handover & Checklist Dispatch | The sample data, or your own data link |

Full steps: [Seat Dispatcher setup](seat-dispatcher/README.md#setup) and [Shift Handover setup](shift-handover/README.md#setup).

## Honest limits

- **Seat Dispatcher:** it has no automatic retries and no error alert workflow, and the Extend button link was simulated. All emails go to one test inbox.
- **Seat Dispatcher clock:** the file is saved in demo mode, so the clock stays at one fixed moment until you change a setting.
- **Shift Handover:** the scoring uses demo thresholds and is not medical advice. It starts by hand, not on a schedule.
- **If a Seat Dispatcher run fails partway:** if it stops before the log is saved, the next run may handle the same events again. If it stops after that, the next run skips those events, so waitlist updates or emails can be missed.
- **If a Shift Handover run fails partway:** the next run may skip work that was already logged but not finished.

**What we would improve next**

- Add retries and an error alert to the Seat Dispatcher.
- Make the Extend button really extend a seat.
- Take check-ins live instead of reading them as one batch.
- Track which emails and calendar events were finished, so a failed run can pick up where it stopped.

## Team

**let's git it**, Pamantasan ng Lungsod ng Maynila (PLM)

| Name | Role |
|---|---|
| Jayvee C. Dela Rosa (me) | Main builder of both workflows, live demo |
| Jersylle Hannah Nismal | Research, finals pitch script |
| Arvin Christian Sarmiento | Real-world research, presentation deck |

Thank you to the n8n Philippines User Group and WorkFlowPH for organizing Hack with the Flow, and to HomeRoom Co-Working and Study Lounge, where the finals were held.
