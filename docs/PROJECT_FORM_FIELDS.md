# www.whizpoint.app — "New project" form values

Ready-to-paste values for the **Admin → Projects → New project** form on `https://www.whizpoint.app`.

## Field values

| Field | Value |
| :--- | :--- |
| **Title \*** | `Whizpoint WhatsApp Messaging API` |
| **Slug** | `whizpoint-whatsapp-messaging-api` (or leave blank to auto-generate) |
| **Is Private (Client Portal Only)** | Unchecked (public) |
| **Client Email (for private projects)** | *(leave blank — disabled when public)* |
| **Category** | `Web Application` (alternative: `M-Pesa Integration`) |
| **Status** | `Completed` |
| **Sort order** | `0` |
| **Thumbnail URL** | `https://raw.githubusercontent.com/whizpoints/whizpoint-api/main/docs/screenshots/docs-hero.jpeg` |
| **Screenshots (one URL per line)** | See block below (7 raw URLs) |
| **Tech stack (comma-separated)** | `Node.js, Express, Baileys, libSQL (Turso), WhatsApp Interactive Messages, M-Pesa Daraja STK, HMAC Webhooks, Render` |
| **Short description \*** | `A production multi-tenant WhatsApp messaging gateway for ISPs — one authenticated API call delivers invoices, receipts, reminders and suspension notices with branded buttons, Pay Now M-Pesa STK checkout, and HMAC-signed webhooks.` |
| **Full overview (Markdown supported)** | Copy the entire Markdown from `https://raw.githubusercontent.com/whizpoints/whizpoint-api/main/docs/WHATSAPP_MESSAGING_API.md` (or open `docs/WHATSAPP_MESSAGING_API.md` in this repo) |
| **Live URL** | `https://wam.whizpoint.app/docs` (portal alternative: `https://wam.whizpoint.app`) |

## Screenshots (one URL per line)

```text
https://raw.githubusercontent.com/whizpoints/whizpoint-api/main/docs/screenshots/docs-hero.jpeg
https://raw.githubusercontent.com/whizpoints/whizpoint-api/main/docs/screenshots/docs-send-message.jpeg
https://raw.githubusercontent.com/whizpoints/whizpoint-api/main/docs/screenshots/docs-code-examples.jpeg
https://raw.githubusercontent.com/whizpoints/whizpoint-api/main/docs/screenshots/docs-webhooks.jpeg
https://raw.githubusercontent.com/whizpoints/whizpoint-api/main/docs/screenshots/docs-errors-golive.jpeg
https://raw.githubusercontent.com/whizpoints/whizpoint-api/main/docs/screenshots/landing-page.jpeg
https://raw.githubusercontent.com/whizpoints/whizpoint-api/main/docs/screenshots/support-page.jpeg
```

## All fields as one copy block

```text
Title: Whizpoint WhatsApp Messaging API
Slug: whizpoint-whatsapp-messaging-api
Is Private: No
Client Email:
Category: Web Application
Status: Completed
Sort order: 0
Thumbnail URL: https://raw.githubusercontent.com/whizpoints/whizpoint-api/main/docs/screenshots/docs-hero.jpeg
Tech stack: Node.js, Express, Baileys, libSQL (Turso), WhatsApp Interactive Messages, M-Pesa Daraja STK, HMAC Webhooks, Render
Short description: A production multi-tenant WhatsApp messaging gateway for ISPs — one authenticated API call delivers invoices, receipts, reminders and suspension notices with branded buttons, Pay Now M-Pesa STK checkout, and HMAC-signed webhooks.
Live URL: https://wam.whizpoint.app/docs
```

## Notes

- All image links are **raw GitHub URLs** from this repository (`whizpoints/whizpoint-api`, branch `main`), so `www.whizpoint.app` loads them directly — no local file paths.
- The form's **Full overview** is rendered by `MarkdownRenderer` (`react-markdown` + `remark-gfm` + `rehype-raw`) and auto-generates the sticky sidebar **On this page** TOC from `##` / `###` headings.
- No live API keys or webhook secrets appear in the Markdown; all snippets use `YOUR_API_KEY` / `YOUR_WEBHOOK_SECRET` placeholders.
