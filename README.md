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

### 3. First sign-in
1. Open the site → **First-time setup** → enter `SETUP_CODE`, your name and a password.
2. **Team** → *Create password* for each member and send it to them privately. They must change it
   on first sign-in.
3. **Settings** → check the meeting date, then **Sync now**.

## Everyday rules
- The sheet's `Tracker` and `Votes` tabs are **rewritten by the app**. Do not edit them by hand.
- If the app is down, record changes in the `Offline updates` tab and enter them in the app later,
  before anything else changes there.
- Photos are converted to PDF in the browser. Each upload is limited to 4 MB.
- A file stays in the database until Drive confirms it. Failed backups retry on the next change and once daily.

## Security
- Individual accounts, scrypt password hashes, lockout after 5 failed attempts, signed HTTP-only cookies.
- Removing a member's access ends their session at once.
- Only admins can manage members and settings, delete tickets, or record a vote for someone else.
- Documents are served through the app, so the Drive folder does not need to be shared.
- Never commit `.env` files or visitor documents.

## Local development
```bash
cp .env.example .env.local   # fill in values
npm install && npm run dev
npm test
```
