# JBN AAGAM · OV Tracker

Tracks each visitor from the orientation form to the final decision, so the committee can close
every case within the two-week meeting cycle. WhatsApp stays the place for discussion; the app
produces ready-to-paste messages for it.

**Flow:** Review → OV pending (assign members, date, deadline) → Voting (3 days) → Approved / Rejected → Inducted

**Stack:** Next.js on Vercel · Postgres (Neon) · Google Drive through a small Apps Script

## Setup (use a computer; about 20 minutes)

### 1. Google Drive bridge
Create this structure in Drive: a main folder containing a `Data` folder and a `Tracker` folder
with an empty Google Sheet in it.

1. Open <https://script.google.com> with the account that owns those folders → **New project**.
2. Replace the contents of `Code.gs` with [`apps-script/Code.gs`](apps-script/Code.gs) and set
   `DATA_FOLDER_ID` and `SHEET_ID` (the long ids in each URL).
3. Choose the function `setup` → **Run** → allow access. Copy the `DRIVE_BRIDGE_SECRET` from the log.
4. **Deploy → New deployment → Web app**. Execute as **Me**, access **Anyone**. Copy the URL ending `/exec`.

"Anyone" means the URL accepts requests without a Google login; every request must still carry the
secret. If a Workspace policy hides that option, the Workspace admin has to allow it.
After editing the script later, use **Manage deployments → Edit → New version**.

### 2. Vercel and database
1. Vercel → **Add New → Project** → import this repository.
2. In the project, **Storage → Create → Neon (Postgres)**, region Singapore. This sets `DATABASE_URL`.
   Set the function region to Mumbai or Singapore too.
3. Add the environment variables from [`.env.example`](.env.example). Use a password manager to
   generate the long random values.
4. **Redeploy**. Tables are created on first use.

### 3. Open it
1. The team link is `https://<your-site>/k/<ACCESS_KEY>`. Share it only with the M-Com.
2. Each member opens it once per browser. There are no usernames or passwords.
3. **Settings** → check the meeting date, then **Sync now**.

## Everyday rules
- The sheet's `Tracker` and `Votes` tabs are **rewritten by the app**. Do not edit them by hand.
- If the app is down, record changes in the `Offline updates` tab and enter them in the app later,
  before anything else changes there.
- Photos are converted to PDF in the browser. Each upload is limited to 4 MB.
- A file stays in the database until Drive confirms it. Failed backups retry on the next change and once daily.

## Access and security
- **No logins.** Anyone holding the team link can view, change and delete everything. Do not forward it.
- If it leaks, or someone leaves the committee, change `ACCESS_KEY`, redeploy and share the new link.
- Names on approvals and votes are chosen from a list. They record who acted but do not prove it.
- The app stays closed if `ACCESS_KEY` is missing or shorter than 20 characters.
- Documents are served through the app, so the Drive folder does not need to be shared.
- Never commit `.env` files or visitor documents.

## Local development
```bash
cp .env.example .env.local   # fill in values
npm install && npm run dev
npm test
```


## Update: clashes, observations, discussion stage, mail drafts

- **Category clash**: mark it when entering a visitor or from any open ticket. It is saved in the "Category clashes" tab.
- **Nothing is deleted**: "Remove ticket" closes the ticket as not approved. The Drive folder is renamed "Not approved - ..." and the tracker row stays.
- **Logs**: the "Log" tab records every action with its time; the "Weekly" tab lists the week's visitors with OV dates, deadlines and approval status.
- **Live sync**: every change is pushed to Drive straight away, and anything that failed is retried on the next page view.
- **OV observations**: each assigned member writes their own, then shares them with the OV form and photos on WhatsApp.
- **Stages**: OV, then Discussion (offline), then category, inclusions and exclusions, then Voting, then Decision.
- **Mail drafts** (voting mail to the M-Com, welcome mail to the visitor) open in Gmail or the mail app. Nothing is sent automatically.

- **Onboarding first**: saving a new visitor only records them. At the M-Com sitting, someone picks their name and chooses: proceed to OV, mark a category clash, or not interested / not proceeding.
- **Delete permanently** appears only on tickets that were removed first. It needs a name and the ticket code typed, erases the ticket from the app, and leaves the Drive folder and old sheet rows for you to delete by hand.
- **Status line**: any M-Com member can set a free-text status on any ticket (name required). It shows on the ticket, the ticket cards, the dashboard "Latest status updates" list and the Status column in the sheets. It only touches three new columns, never existing data.
- **Dashboard boxes**: "OV observations" lists every observation under the visitor name; "Cancelled OVs" keeps every cancelled OV (date, members, reason). "Cancel this OV" on a ticket records the cancellation and keeps the ticket open for a new plan. OV plans and changes are also listed on the ticket and in the Log tab.
- **Future reference** stage: a cancelled OV, or an M-Com decision of "Not sure: keep for future reference", moves the ticket here with the reason. Nothing is due, it shows in its own dashboard box and the sheets, and "Plan the OV now" or "Back to M-Com decision" brings it back. Copied WhatsApp messages include the ticket status.
- **Status page** (nav: Status): the full status table with a search and filters for open, future reference or all tickets. The dashboard shows only a short summary with a link to it.
- **Closed page** (nav: Closed): future reference, rejected, not proceeding, category clash and removed tickets in one list with the reason, who and when. It is computed from each ticket's current stage, so moving or reopening a ticket updates this page, the dashboard counts and the sheets.
