# Pocketlog for GitHub Pages

A private, personal expense tracker (₹ by default) with an iPhone Home Screen app, monthly budgets, category analytics, CSV export, backup/restore and optional Google Sheets cloud sync.

No subscription, no Mac, no Xcode. GitHub Pages hosts public **application code only**. Keep the Google Sheet private; never commit the app's sync key, your backup, or expense data.

## 1 — Publish your app

1. Sign into GitHub in your computer browser. Create a new **public** repository named `pocketlog` (do not use an unrelated existing project).
2. Unzip this archive. Upload the extracted **docs**, **backend**, **tests** folders and README.md to the repository root, preserving the folder structure. The `docs/index.html` file must exist.
3. In the repository, open Settings → Pages. Under Build and deployment choose **Deploy from a branch**, branch **main**, folder **/docs**, then Save. Allow a few minutes.
4. Open the published URL shown in Settings → Pages. For the GitHub account `sriramevs`, a repository named `pocketlog` would normally be at `https://sriramevs.github.io/pocketlog/`. This URL will not work until Pages is enabled.
5. On the iPhone, open the URL in Safari → Share → Add to Home Screen → Add. Launch from the new icon.

References: https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site

The app works locally without cloud setup. The following cloud setup enables cross-device synchronization and Back Tap logging without opening the app. This repository contains no secrets or personal records.

## 2 — Set up a private Google Sheet

1. On your PC, go to https://sheets.new and create a spreadsheet named Pocketlog Expenses. Leave sharing as **Restricted** (not anyone with the link). Set the spreadsheet time zone to your local time under File → Settings (India: GMT+05:30 Kolkata).
2. In the spreadsheet use Extensions → Apps Script. Replace the contents of Code.gs with the entire contents of `backend/Code.gs` in this archive. Save the project.
3. Select function `setupPocketlog` and click Run. Review the Google authorization screen and approve only the script you just created in your account. It creates a Pocketlog tab and a random secret in Script Properties.
4. Open Apps Script Project Settings → Script properties. Copy the value of `POCKETLOG_TOKEN` and keep it private. Do not paste it into GitHub or this chat.
5. Click Deploy → New deployment → Web app. Set Execute as **Me**. Set Who has access to **Anyone** (the web app endpoint must accept calls from Apple Shortcuts and the GitHub Pages app; the script independently checks the secret key on every request, and the spreadsheet is still Restricted). If your Google Workspace policy does not permit this, use a personal account or a different backend. Copy the Web app URL ending in `/exec` (not /dev).
6. Go to the new Pocketlog app from your iPhone Home Screen. If you have records in the earlier Pocketlog app, first save a JSON backup there and restore it into this new app. Then open Settings → Cloud sync. Paste the deployment URL and private sync key. Tap Connect & sync.
7. If the cloud ledger is empty, your device ledger is uploaded; if the cloud already has different records, back up the local records before accepting the cloud version. The app does not merge two independent existing ledgers automatically.
8. Check that the Pocketlog tab shows your entries. Do not edit the Sheet tab manually: it is managed by the application. Edit transactions via Pocketlog instead.

Google Apps Script reference: https://developers.google.com/apps-script/guides/web

## 3 — Add Back Tap on iPhone

After connecting cloud sync, open Pocketlog Settings → Back Tap & Shortcuts. Choose a quick category (default Other), tap Save quick category, reopen the setup and use the guide. It has copy buttons for the deployment URL and key.

In the Apple Shortcuts app:
- Create a shortcut named Quick Expense.
- Ask for Input: Number, prompt “How much?”
- Current Date → Format Date (custom yyyy-MM-dd). This gives the local transaction date.
- Format Current Date again as yyyyMMddHHmmssSSS; combine that value with a Random Number in a Text action to create a unique transaction ID.
- URL: paste the deployed Google Apps Script URL.
- Get Contents of URL: method POST, request body JSON. Add fields:
  - action (Text): quick
  - token (Text): your private sync key
  - amount (Number): Provided Input from Ask for Input
  - date (Text): formatted date
  - id (Text): unique ID text from the preceding action
- Get Dictionary Value: key ok from the response. Add If: if ok is true, Show Notification “Expense saved”; otherwise show an error. Do not display success on a failed request.
- Test by recording a small amount and confirm it is visible on both Google Sheets and the dashboard. Delete the test entry afterward.
- iPhone Settings → Accessibility → Touch → Back Tap → Double Tap → Quick Expense.

The quick shortcut needs connectivity; iOS may require the phone to be unlocked. It sends the transaction directly to Google rather than opening Safari. The app refreshes when opened or every minute while visible; a Refresh from cloud button is also available.

## Important notes

- Security: the GitHub Pages URL and source code are public, not your expenses. The private Sheet and random bearer key protect access to your expense API. Enter the key only on your own devices. It is stored in the local web app settings; don't configure sync on a shared device. Revoke/rotate a leaked token in Script Properties and reconnect your devices and shortcut. Don't share your shortcut after configuring the private token.
- Changes across devices use revision checks. If a Back Tap expense arrives while you edit a conflicting revision, refresh and retry. While connected, changes require cloud confirmation; offline records are not silently written to a conflicting local ledger. Existing cached data can still be read.
- Backup includes your ledger, not the cloud key. Backups contain sensitive financial records and must stay private.
- Google Sheets and Apps Script have usage quotas; GitHub Pages has hosting limits. Personal use needs no paid app subscription, but third-party free tiers may change.
- Validation: Node tests cover categories, CSV, date cycles, legacy text import, mocked cloud authentication, revision conflicts and quick-expense idempotency. Live Google deployment/CORS, GitHub Pages publishing and physical iPhone Back Tap require end-to-end testing after account setup.

Run tests locally (optional, Node.js): `node --test tests/*.test.cjs`
