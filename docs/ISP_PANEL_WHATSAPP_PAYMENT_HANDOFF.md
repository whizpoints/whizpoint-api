# WhatsApp Billing Notifications — Automatic M-Pesa Pay Now for TWOEM / Wispman

**To:** ISP Panel / Billing System Development Team
**Subject:** Enable **Pay Now**, STK push, invoices and payment events without per-supplier headers or callback URLs

---

## 0. Recommended path: zero panel-code changes (custom-message adapter)

Your WhatsApp Management screen renders templates for thousands of suppliers and sends every notice as `type: "custom"` with a single `data.text` string. **You do not need to change your message type, add per-supplier headers, or build a callback URL.**

Whizpoint now inspects the rendered `data.text` of `custom` messages. When it contains a **positive amount** plus billing wording (expiry, renewal, suspension, invoice), Whizpoint automatically:

- Upgrades the message to `suspended`, `expiry_reminder` or `invoice` internally;
- Derives structured `amount`, `account_ref` (from `Ac <number>` / `Account <number>`), `customer_name`, `expiry_date` and a **stable `invoice_ref`** (same customer + Paybill account + amount + billing cycle);
- **Keeps your wording verbatim** (including Paybill `4110925`, `Ac <payment>`, support `0708 069405`) and adds the **Pay Now**, **Support** and **Copy PAY text** buttons;
- Uses `account_ref` — your per-customer `{payment}` Paybill account, e.g. `17474146` — as the M-Pesa STK `AccountNumber` for reconciliation;
- Sends the automatic payment receipt and records `pay_now_clicked`, `cancel_clicked`, `delivered`, `payment_succeeded` and `payment_failed` in your API key's permanent event inbox (`GET /api/v1/events?unread=1`).

If no confident amount is found, the message stays plain `custom` text with only the Support/contact button — Whizpoint never guesses an amount or fires a bogus STK push. **5-Day and 2-Day Reminders:** if TWOEM wants those to be contact-only (no invoice/Pay Now), simply **leave `{price}` out of those two templates**. Disconnection, 5-Day Overdue and any other notice that includes `amount {price}` gets Pay Now automatically. For a hard guarantee on a dedicated contact-only API key, set that key's allowed types to `custom` only — the adapter will never upgrade messages sent with it.

### Real example (your disconnection notice)

Panel configuration:

```text
Dear  {fullname}, your plan has been suspended. Pay now via Paybill 4110925  Ac {payment}   amount {price} to keep connected. For support please call 0708 069405.
```

Rendered message sent as `type: "custom"`:

```text
Dear  ANN NKUBITU, your plan has been suspended. Pay now via Paybill 4110925  Ac 17474146   amount 1000 to keep connected. For support please call 0708 069405.
```

What Whizpoint derives automatically (no extra fields required from your panel):

| Derived field | Value |
| :--- | :--- |
| `type` | `suspended` (payment-enabled) |
| `amount` | `1000` (KES 1,000) |
| `account_ref` | `17474146` (used as STK account number) |
| `paybill` | `4110925` |
| `customer_name` | `ANN NKUBITU` |
| `invoice_ref` | Stable derived reference, e.g. `WP-17474146-CF62` (or your `data.invoice_ref` if supplied) |
| `body` | Your exact sentence, unchanged |

### Template policy (agreed with TWOEM)

| Template | `{price}` in text? | Result |
| :--- | :---: | :--- |
| Whizpoint 5-Day Reminder | **No** | Contact-only `custom` message — Support/contact button, **no Pay Now / no invoice** |
| Whizpoint 2-Day Reminder | **No** | Contact-only `custom` message — Support/contact button, **no Pay Now / no invoice** |
| Disconnect / Suspended | **Yes** (`amount {price}`) | Pay Now + Copy PAY text + M-Pesa STK push + receipt + inbox events |
| 5-Day Overdue | **Yes** (`amount {price}`) | Same sentence as Disconnect → Pay Now + Copy PAY text + M-Pesa STK push + receipt + inbox events |
| Any other notice with `{price}` | **Yes** (`amount {price}`) | Same sentence → Pay Now + Copy PAY text + M-Pesa STK push + receipt + inbox events |

All amount-bearing notices use the same sentence:
```text
Dear  {fullname}, your plan has been suspended. Pay now via Paybill 4110925  Ac {payment}   amount {price} to keep connected. For support please call 0708 069405.
```

Use `{price}` (which your Balance Logic already computes from wallet/credit/debt) as the amount due — **not `{balance}`**, which is the wallet credit.

### Optional exact-value passthrough (same `custom` type, no headers)

If your "Custom" provider allows extra `data.*` keys alongside `data.text`, send any of these from the variables you already have to avoid relying on text parsing:

```json
{
  "to": "254712345678",
  "type": "custom",
  "reference": "UNIQUE-PER-SEND",
  "data": {
    "text": "Dear  ANN NKUBITU, your plan has been suspended. Pay now via Paybill 4110925  Ac 17474146   amount 1000 to keep connected. For support please call 0708 069405.",
    "price": "1000",
    "payment": "17474146",
    "invoice_ref": "INV-2026-1234"
  }
}
```

Omit `data.pay_link` to use Whizpoint's built-in M-Pesa STK push.

---

## 1. Alternative path: structured billing fields (for panels that can vary `type`)

The structured-field spec below remains supported for integrations that can send typed messages directly (`expiry_reminder`, `invoice`, `suspended`). **Do not switch TWOEM/Wispman to this path** if it would require per-supplier headers — use Section 0 instead.

### Why structured fields matter when you do control the message type

*(This section describes the optional structured-fields path only. With the Section 0 adapter, your existing `custom` text already gets Pay Now whenever `{price}` is present.)*

Your panel currently sends WhatsApp notices like this:

```json
{
  "data": {
    "text": "Dear  LUCYANNE KAHIGA your Monthly subscription will expire in 2 days on 2026-12-31 14:56:47 . Pay via Paybill 4110925  Ac 17474263  to keep connected. For support please call 0708 069405."
  }
}
```

This is sent as `type: "custom"` with a single free-text string. In that format:

- **There is no Pay Now button** on the WhatsApp message.
- **There is no amount and no invoice reference** in structured fields, so Whizpoint cannot start an M-Pesa STK push or reconcile a payment.
- **Customer tapping/replying `PAY <invoice>` cannot be matched** to an invoice, and no `pay_now_clicked`, `delivered`, `payment_succeeded` or `payment_failed` events are returned to your system.
- Customers are forced to manually open M-Pesa, enter Paybill `4110925`, account `17474263` and the amount themselves.

**Good news:** you do **not** need to change your wording, build a callback URL, or add new endpoints. We will configure the WhatsApp message template on Whizpoint so your message keeps looking the same (including Paybill `4110925`, account `17474263` and support line `0708 069405`, plus the amount). Your panel only needs to add a small set of **structured fields** to the existing API call.

---

## 2. API endpoint (unchanged)

```http
POST https://wam.whizpoint.app/api/v1/messages
Content-Type: application/json
X-API-Key: YOUR_API_KEY
```

- Authentication is the same `X-API-Key` header your panel already uses. **No callback/webhook URL is required** — all click, delivery and payment events are automatically recorded and can be polled with `GET /api/v1/events?unread=1`.
- HTTP `202 Accepted` = message queued. HTTP `200 OK` with `"duplicate": true` = same `reference` was already sent (no second WhatsApp message).

---

## 3. Required fields you must send on every billing / expiry message

| Field | Required | Example from your message | Rules / why we need it |
| :--- | :---: | :--- | :--- |
| `to` | **Yes** | `254712345678` | Customer phone. Accepts `07…`, `01…`, `+254…`, `254…`, `00254…` or bare 9-digit; normalised to `254…`. |
| `type` | **Yes** | `expiry_reminder` | Use `expiry_reminder` for expiry/renewal notices, `invoice` for new bills, `suspended` for disconnection notices. Do **not** use `custom` for payable messages. |
| `reference` | **Yes** | `INV-2026-1234-REM1` | Your **unique idempotency key** per send (max 120 chars, no line breaks). Generate a **new** value for every reminder, retry or rebill; reusing it suppresses the send as a duplicate. |
| `data.amount` | **Yes** | `2500` | **The exact renewal/invoice amount in KES, as a plain number** (`2500` or `2500.50` — digits only, no `KES`, no commas, no spaces). This is shown on WhatsApp **and** sent to M-Pesa STK push. This value is missing from your current text and is essential. |
| `data.invoice_ref` | **Yes** | `INV-2026-1234` | Your invoice number. Used for `PAY <invoice_ref>` replies, the **Copy PAY text** button, the payment intent, and webhook/inbox events. Keep it short (letters, numbers, hyphens — no spaces or line breaks). |
| `data.expiry_date` | **Yes** | `2026-12-31 14:56:47` | Expiry date/time displayed in the message (required for `expiry_reminder`). |

### Strongly recommended fields (needed to reproduce your exact message & reconcile payments)

| Field | Example | Why we need it |
| :--- | :--- | :--- |
| `data.customer_name` | `LUCYANNE KAHIGA` | Name currently embedded in the free text; lets Whizpoint render the greeting and link the payment to the customer. |
| `data.account_ref` | `17474263` | The `Ac 17474263` Paybill account number for this customer — needed for reconciliation. **Please send this even if you think it is obvious**, so M-Pesa reconciliation is unambiguous. |
| `data.package` | `Monthly subscription` | Plan/package name shown in the message and receipt. |
| `data.due_date` | `2026-12-31` | Optional due/payment deadline if different from `expiry_date`. |
| `data.text` | *(your exact current sentence)* | Optional. If you can keep sending your existing `text` string alongside the new fields, we can template `{{text}}` verbatim and avoid any wording change on your side. |

### Fields NOT to send for built-in M-Pesa STK push

- **`data.pay_link` — omit it.** If you send `pay_link`, the **Pay Now** button opens your external URL instead of Whizpoint's M-Pesa STK push, and your system must then handle collection and receipts. Leave it blank to use automatic STK push.
- All `data.*` values must be **strings or numbers only** (no nested objects or arrays). Max **500 characters** per field (`text` max 3,500).

---

## 4. Complete example request

Using your sample customer and expiry date (replace `2500` with the **actual amount from your billing system**, and `254712345678` with the customer's real number):

```bash
curl -X POST "https://wam.whizpoint.app/api/v1/messages" \
  -H "X-API-Key: YOUR_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "to": "254712345678",
    "type": "expiry_reminder",
    "reference": "INV-2026-1234-REM1",
    "data": {
      "customer_name": "LUCYANNE KAHIGA",
      "package": "Monthly subscription",
      "amount": "2500",
      "invoice_ref": "INV-2026-1234",
      "account_ref": "17474263",
      "expiry_date": "2026-12-31 14:56:47",
      "text": "Dear LUCYANNE KAHIGA your Monthly subscription will expire in 2 days on 2026-12-31 14:56:47 . Pay via Paybill 4110925  Ac 17474263  to keep connected. For support please call 0708 069405."
    }
  }'
```

### Example for a new invoice (`type: "invoice"`)

```json
{
  "to": "254712345678",
  "type": "invoice",
  "reference": "INV-2026-1234",
  "data": {
    "customer_name": "LUCYANNE KAHIGA",
    "package": "Monthly subscription",
    "amount": "2500",
    "invoice_ref": "INV-2026-1234",
    "account_ref": "17474263",
    "due_date": "2026-12-31"
  }
}
```

### Example for a suspended/disconnected account (`type: "suspended"`)

```json
{
  "to": "254712345678",
  "type": "suspended",
  "reference": "INV-2026-1234-SUSP",
  "data": {
    "customer_name": "LUCYANNE KAHIGA",
    "amount": "2500",
    "invoice_ref": "INV-2026-1234",
    "account_ref": "17474263",
    "reason": "subscription expired"
  }
}
```

---

## 5. What the customer will see and experience

With the structured payload above, Whizpoint renders:

- **Message body** — your wording (fixed Paybill `4110925`, account `17474263`, support `0708 069405`, customer name, expiry date) **plus the amount**, e.g. `KES 2,500`, and the invoice reference.
- **Pay Now** button → opens Whizpoint's secure per-message payment page (`/s/m/<message_id>`) → customer enters/confirms M-Pesa phone → **STK push** → enters PIN → Whizpoint automatically sends a **PAYMENT RECEIVED** WhatsApp message with the M-Pesa receipt number.
- **Support** button → your tenant's support page/ticket link.
- **Copy PAY text** button → copies `PAY INV-2026-1234` so the customer can simply paste it into the chat to trigger the same STK push without typing the reference.

**Events returned automatically to your API key (no callback URL needed):**
`pay_now_clicked`, `cancel_clicked`, `delivered`, `payment_succeeded`, `payment_failed` via `GET https://wam.whizpoint.app/api/v1/events?unread=1`, acknowledged with `POST /api/v1/events/ack`. Each API key has its own permanent inbox containing only that key's events.

---

## 6. Questions we need answered on the call

Please come with answers to these so we can finalise the integration in one pass:

1. **Pricing / amount:** Where does the renewal or invoice amount come from in your panel? Is it fixed per package, or does it vary per customer (arrears, promo, partial payments, taxes)? Can you send it as a plain numeric `data.amount` for every notice?
2. **Invoice number:** What field in your system is the stable invoice number for a billing cycle? Confirm it stays the same across reminders for the same invoice.
3. **Reference uniqueness:** Can your panel generate a fresh `reference` for every send (including retries and reminder #2, #3, …), while keeping `data.invoice_ref` equal to the same invoice number?
4. **Paybill account (`{payment}`, e.g. `17474146` / `17474263`):** Confirmed per-customer from your samples. Whizpoint now sends `account_ref` (`{payment}`) as the M-Pesa STK `AccountNumber` first, falling back to `invoice_ref` when no `account_ref` is available. Confirm this matches your reconciliation lookup and that Paybill `4110925` is fixed for all customers.
5. **Fixed details:** Are Paybill `4110925` and support line `0708 069405` the same for every customer, or do they vary by package/branch/tenant?
6. **Wording:** Agreed — your exact sentence is preserved verbatim via `{{text}}`; Pay Now and Copy PAY text are added as buttons only.
7. **Message coverage:** Agreed — **5-Day and 2-Day Reminders are contact-only** (Support button, no Pay Now); **Disconnect, 5-Day Overdue and any other notice with `amount {price}`** use the same payable sentence and get Pay Now + STK push.
8. **Payment mode:** Confirm you want **Whizpoint's built-in M-Pesa STK push** (no `pay_link`), not a redirect to your own payment URL.
9. **M-Pesa setup:** Confirm the Paybill shortcode `4110925` and environment (Production/Sandbox) so we can verify Daraja credentials and STK push limits on our side.
10. **Testing & rollout:** Do you have a test customer number and a small test amount we can use to run an end-to-end STK push, receipt and callback check before switching all expiry notices over?

---

## 7. Quick developer checklist

- [ ] Switch expiry notices from `type: "custom"` to `type: "expiry_reminder"` (and bills to `invoice`, suspensions to `suspended`).
- [ ] Add `data.amount` (plain KES number, e.g. `2500`) — **mandatory** for STK push.
- [ ] Add `data.invoice_ref` (your invoice number) — **mandatory** for `PAY <ref>` and payment callbacks.
- [ ] Add `data.customer_name`, `data.account_ref` (`17474263`), `data.expiry_date`, `data.package`, and optionally `data.text` (your existing sentence).
- [ ] Generate a new `reference` per send; never reuse it for a different message.
- [ ] Leave `data.pay_link` empty for Whizpoint's built-in M-Pesa STK push.
- [ ] Send all `data.*` values as strings or numbers (no objects/arrays), ≤ 500 chars each (`text` ≤ 3,500).
- [ ] Test with one customer first, confirm **Pay Now**, **STK push**, **receipt**, and `GET /api/v1/events?unread=1` events before full rollout.
