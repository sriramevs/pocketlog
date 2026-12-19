# Connect Pocketlog to a private Notion page

Pocketlog is hosted on GitHub Pages. Notion is the expense database, not the host. The optional **standalone Google Apps Script gateway** is only a private authenticated relay; no Google Sheets file is required. The Notion API secret is never added to the public repository, the dashboard or the shortcut.

## 1. Create the Notion page and restricted connection

1. In your personal Notion workspace, create a new top-level page under **Private** called **Pocketlog Expenses**. Do not publish it or share it publicly.
2. Go to [Notion integrations](https://www.notion.so/my-integrations), create an internal connection named Pocketlog and select the workspace that owns your page. Give it read, insert and update content capabilities. Do not grant unrelated permissions.
3. In the new private page, use its menu → Connections to connect Pocketlog. Grant access to this specific page only, not any other containing page or workspace content.
4. Copy the integration secret and the new page's ID (the 32 hexadecimal character segment of the page URL). Keep the secret private. Never share it in chat or put it in your GitHub repository.

Official reference: https://developers.notion.com/guides/notion-api/quick-start

## 2. Deploy the secure gateway (no Sheet)

1. On your PC, open [Apps Script](https://script.google.com/home) and create a standalone project called **Pocketlog Notion Gateway**.
2. Replace the entire default Code.gs with the contents of [Notion.gs](Notion.gs) (from the GitHub repository). Save.
3. In Project Settings → Script properties, add:
   - NOTION_TOKEN = your internal Notion connection secret
   - NOTION_PAGE_ID = the new private page ID
   - POCKETLOG_TIMEZONE = Asia/Kolkata (change only if your local time zone differs)
4. Select the function `setupPocketlogNotion`; Run it once. Review the authorization prompt for external network requests. It creates an inline **Pocketlog Transactions** database in the page and generates a separate random **POCKETLOG_TOKEN**. Rerunning with the same properties reuses the database.
5. Verify the Notion page shows a transaction table with Expense, Date, Amount, Currency, Category, Payment method, Type and Note. You may hide the Pocketlog record column from the view (do not delete it).
6. Deploy → New deployment → Web app → Execute as Me → Who has access Anyone. The gateway checks the random Pocketlog key on every request before reading Notion. Your Notion page stays private; the gateway's URL is not a secret. Copy the deployment URL ending in /exec.
7. In Script properties, copy POCKETLOG_TOKEN (not NOTION_TOKEN).

## 3. Connect your iPhone and Back Tap

1. If changing from another Pocketlog backend, export a JSON backup before disconnecting. Keep the backup private. The device retains the last synced data; a fresh Notion ledger receives a copy on initial connection, never deletes the previous database.
2. [Open Pocketlog](https://sriramevs.github.io/pocketlog/) → Settings → Cloud sync. Paste the /exec deployment URL and POCKETLOG_TOKEN. Connect & sync.
3. Set up your five or six payment methods and Back Tap default in Settings → Payment methods.
4. Settings → Back Tap & Shortcuts: follow the guide and use the deployment URL and POCKETLOG_TOKEN. If you have an older shortcut, update both URL and key. Back Tap sends `action=quick`, your private key, the amount and a unique ID (for example a Current Date formatted as `yyyyMMddHHmmssSSS`, with a random suffix for uniqueness). The Notion gateway now assigns today's date in the configured time zone when the `date` field is omitted; explicit dates must still be `yyyy-MM-dd`. Remove the `date` field and its date-formatting action if iOS sends an invalid date. The gateway uses the saved quick category and payment method automatically.
5. Record a small test expense, check Notion and the dashboard, then remove the test entry via Pocketlog. Never mark a shortcut as saved unless the gateway returns ok: true.

## Data handling

- The Notion transaction database stores the readable fields and a Pocketlog record field, which is needed for exact integer amounts, IDs and compatibility. App settings (including custom method labels) live in private script properties; short-lived recovery data may be held there while writes are in flight.
- Use Pocketlog to edit records. Manual edits to visible Notion columns are not synchronized, and records you add directly in Notion are not included in Pocketlog. The database is intended as a private, readable ledger backed by the app.
- The API uses revision checks, a lock, stable IDs and an idempotent recovery journal. If a write is interrupted, the next successful request attempts to finish it. Large restore operations may need smaller imports (the gateway limits each recovery journal to 90,000 characters).
- The GitHub app does not store the Notion token. It stores only the Pocketlog key on your device; do not connect on a shared computer or share your configured shortcut.
- Google Apps Script and Notion API usage limits apply. No paid subscription is required for the app itself.
- Mocked backend tests verify the protocol; live Notion API permission, gateway CORS and physical iPhone Back Tap need checking after setup.

