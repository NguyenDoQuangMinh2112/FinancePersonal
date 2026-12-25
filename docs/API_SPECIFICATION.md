# FinMate — API Specification

> **Status:** Approved · **Version:** 1.1 · **Date:** 2026-12-18 (pivot to FinMate)
> **Base URL:** `/api/v1` · **Format:** JSON UTF-8 · **Auth:** Bearer access token + HttpOnly refresh cookie
> **Product:** single-user personal finance for Vietnam — Vietnamese UI, `VND` only, `Asia/Ho_Chi_Minh` default timezone
> **Companion docs:** [PRD.md](./PRD.md) · [SYSTEM_ARCHITECTURE.md](./SYSTEM_ARCHITECTURE.md) · [DATABASE_DESIGN.md](./DATABASE_DESIGN.md)

FinMate is a personal finance application. One account owns one private ledger: accounts, categories, transactions, budgets, goals, events, shopping plans, recurring rules and assistant captures all belong to exactly one user. There is no grouping, pairing, invitation or permission layer.

> **Implementation status.** Sections 1–14, 16–19 describe the implemented contract. Section 15 (FinMate Assistant) is the agreed contract for **Increment 7** and is not implemented yet. The web dashboard already ships a local, client-only *Quick Capture* demo that does not call the API. Sections 9.4 (Vietnamese holiday catalog, D20), 15.13 (assistant event drafts, D20) and 16.1–16.4 (notification preferences and external channels, D21) are the agreed contracts for **Increments 16–17** and are not implemented yet.

---

## 1. Conventions

### 1.1 Transport rules

- All endpoints except `POST /auth/register`, `POST /auth/login`, `POST /auth/refresh` and `GET /health` require `Authorization: Bearer <accessToken>`.
- The server derives `userId` from the access token. **No request body or query string accepts `userId`**; ownership is never delegated by the client.
- JSON property names are `camelCase`. Unknown body properties are stripped by validation.
- **Money** is a decimal string with exactly 2 decimals: `"5000000.00"`. Never a JSON number. Requests accept `"5000000"`, `"5000000.00"` or `"5000000.5"` and normalize; amounts required positive must be `> 0`.
- **Currency** is always `VND`. Any explicit `currency` value other than `VND` → `422 UNSUPPORTED_CURRENCY`.
- **Dates**: `YYYY-MM-DD` (no timezone). **Timestamps**: ISO-8601 UTC (`2026-12-18T08:00:00.000Z`). **Month**: `YYYY-MM`. All calendar boundaries (month start/end, "today", week starts) are evaluated in the user's `timezone` (default `Asia/Ho_Chi_Minh`).
- Percentages in responses are decimal strings with 1 decimal (`"86.7"`) or `null` when undefined (division by zero).
- Lists: `{ "data": [...], "meta": { "page": 1, "pageSize": 20, "total": 120, "totalPages": 6 } }` unless a different structure is documented (activity uses cursor pagination; budgets/shopping include a `summary`). Single resources return the object directly; creation returns `201`, updates `200`, deletes `204`.
- `pageSize` defaults to `20` and is capped at `100`. `page` is 1-based.

### 1.2 Single-user ownership and isolation

| Rule                        | Behaviour                                                                                                                          |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Identity                    | `userId` comes from the verified access token only.                                                                                |
| Ownership                   | Every row carries `user_id`; all reads and writes are constrained to `user_id = token.sub`.                                        |
| Cross-user access           | Returns `404 NOT_FOUND` — identical to a missing id. The API never confirms that another user's record exists.                     |
| Cross-user references       | Referencing another user's `accountId`, `categoryId`, `savingsGoalId`, `eventId`, … fails validation (`422 VALIDATION_ERROR`) or `404` for path ids. |
| Client-supplied identity    | Rejected/stripped: no `userId`, `ownerId`, `createdBy`, `accountOwnerId` in any payload.                                           |
| No grouping model           | There is no workspace, group, pairing, invitation, role or visibility selector anywhere in the API.                                |
| Derived actor fields        | Responses may include `createdBy: { userId, displayName }` **read-only** for display; it is always the caller in v1.               |

Consequences for implementers: repositories must apply the user predicate in the same query as the id predicate (never "fetch then check"), and unique constraints are per user (for example one budget per user per month, category names unique per user per kind).

### 1.3 Error envelope

```json
{
  "error": {
    "code": "REFUND_EXCEEDS_ORIGINAL",
    "message": "Refund exceeds the remaining refundable amount.",
    "details": { "remainingRefundable": "10000000.00" },
    "requestId": "req_01J..."
  }
}
```

- `422 VALIDATION_ERROR` includes `details.issues: [{ "path": "items.0.plannedAmount", "message": "Must be greater than 0", "code": "too_small" }]`.
- Resources owned by another user, or not existing, return `404 NOT_FOUND` (no existence leak). There is no ownership-based `403`: a caller either owns the row or cannot see it.
- `403 FORBIDDEN` is reserved for non-ownership authorization failures (for example a disabled session policy) and is not part of normal CRUD flows.
- `409` = state conflict; `422` = semantic/business validation failure; `429` = rate limit (`Retry-After` header); `503` = a dependent provider is unavailable; `500 INTERNAL_ERROR` is generic.

### 1.4 Error code index

| HTTP | Code                                                                                                                        | When                                                       |
| ---: | --------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
|  401 | `UNAUTHENTICATED`, `TOKEN_EXPIRED`, `INVALID_CREDENTIALS`, `REFRESH_TOKEN_INVALID`                                          | Auth failures                                              |
|  403 | `FORBIDDEN`                                                                                                                 | Non-ownership policy refusal (not used for cross-user ids) |
|  404 | `NOT_FOUND`                                                                                                                 | Missing resource, or resource owned by another user        |
|  409 | `EMAIL_TAKEN`                                                                                                               | Registration with an existing email                        |
|  409 | `ACCOUNT_HAS_ACTIVITY`, `ACCOUNT_IN_USE`, `CATEGORY_IN_USE`                                                                 | Delete blocked; archive instead                            |
|  409 | `EXPENSE_HAS_REFUNDS`, `TRANSACTION_LINKED`, `TRANSACTION_LINKED_TO_SHOPPING_ITEM`                                          | Transaction delete blocked                                 |
|  409 | `TRANSFER_LINKED_TO_SAVINGS`                                                                                                | Edit/delete a savings-owned transfer directly              |
|  409 | `BUDGET_EXISTS`                                                                                                             | Second active budget for the same user/month               |
|  409 | `SAVINGS_GOAL_HAS_CONTRIBUTIONS`, `GOAL_BALANCE_CONFLICT`, `SAVINGS_GOAL_ALREADY_LINKED`                                    | Savings/goal state conflicts                               |
|  409 | `EVENT_EXPENSE_LINKED`, `TRANSACTION_ALREADY_LINKED`                                                                        | Event cost link conflicts                                  |
|  409 | `SHOPPING_ITEM_ALREADY_PURCHASED`, `SHOPPING_ITEM_NOT_PLANNED`, `SHOPPING_ITEM_NOT_PURCHASED`, `SHOPPING_ITEM_HAS_REFUNDS`  | Shopping purchase/revert/delete state                      |
|  409 | `RECURRING_HAS_OCCURRENCES`, `RECURRING_ENDED`, `CONCURRENT_MODIFICATION`                                                   | Recurring/concurrency                                      |
|  409 | `CAPTURE_NOT_PENDING`                                                                                                       | Assistant capture no longer editable/confirmable           |
|  409 | `EVENT_DRAFT_NOT_PENDING`                                                                                                   | Assistant event draft no longer editable/confirmable       |
|  409 | `HOLIDAY_ALREADY_ADDED`                                                                                                     | Active event with the same `holidayKey` already exists     |
|  422 | `VALIDATION_ERROR`                                                                                                          | Schema/format validation                                   |
|  422 | `UNSUPPORTED_CURRENCY`, `CATEGORY_KIND_MISMATCH`, `CATEGORY_SYSTEM_PROTECTED`                                               | Configuration semantics                                    |
|  422 | `REFUND_ORIGINAL_INVALID`, `REFUND_EXCEEDS_ORIGINAL`                                                                        | Refund rules                                               |
|  422 | `TRANSFER_SAME_ACCOUNT`, `ACCOUNT_ARCHIVED`                                                                                 | Account/transfer semantics                                 |
|  422 | `INSUFFICIENT_GOAL_BALANCE`, `ANNUAL_GOAL_INVALID_DATES`, `GOAL_INVALID_COUNT`                                              | Goals                                                      |
|  422 | `EVENT_LINK_INVALID`, `EVENT_TIME_INVALID`                                                                                  | Event invariants                                           |
|  422 | `EVENT_DRAFT_INVALID`, `HOLIDAY_KEY_INVALID`                                                                                | Event draft / holiday catalog validation                   |
|  422 | `NOTIFICATION_CHANNEL_UNAVAILABLE`                                                                                          | Channel disabled server-side or not configured/linked      |
|  422 | `CAPTURE_EMPTY`, `CAPTURE_ITEMS_INVALID`                                                                                    | Assistant capture confirmation                             |
|  422 | `RECURRING_RULE_LOCKED`                                                                                                     | Schedule edit after occurrences exist                      |
|  422 | `ATTACHMENT_LIMIT_REACHED`, `ATTACHMENT_TYPE_NOT_ALLOWED`; 413 `ATTACHMENT_TOO_LARGE`                                       | Uploads                                                    |
|  429 | `RATE_LIMITED`                                                                                                              | Throttling                                                 |
|  500 | `INTERNAL_ERROR`                                                                                                            | Unexpected failure                                         |
|  502 | `TRANSCRIPTION_FAILED`                                                                                                      | Speech provider error (optional endpoint)                  |
|  503 | `AGENT_UNAVAILABLE`, `TRANSCRIPTION_DISABLED`, `NOTIFICATION_PROVIDER_UNAVAILABLE`                                          | Provider not configured or unavailable                     |

---

## 2. Authentication and Profile

Auth is email + password. The access token is a JWT valid for **15 minutes** (`expiresIn: 900`). The refresh token is delivered as the cookie `finmate_rt` (`HttpOnly`, `SameSite=Lax`, `Secure` in production, `Path=/api/v1/auth`), rotates on every refresh, and belongs to a **token family** valid for **30 days**. Reuse of an already-rotated token revokes the whole family.

### `POST /auth/register` (public)

Body:

```json
{
  "email": "alex@example.com",
  "password": "••••••••••",
  "displayName": "Alex",
  "timezone": "Asia/Ho_Chi_Minh"
}
```

- `email` is normalized to lowercase and unique. `password` 8–72 chars. `displayName` 1–50 chars. `timezone` optional IANA name, defaults to `Asia/Ho_Chi_Minh`.
- In **one database transaction** the server creates the user, seeds the **15 per-user default categories**, and creates the first refresh-token family + cookie.
- Seeded categories (`isSystem = true`, fixed `sortOrder`):
  - **INCOME**: Salary, Bonus, Freelance, Other Income
  - **EXPENSE**: Food, Transportation, Shopping, Entertainment, Travel, Gifts, Family, Personal, Utilities, Healthcare, Other
- Returns `201`:

```json
{
  "user": {
    "id": "uuid",
    "email": "alex@example.com",
    "displayName": "Alex",
    "timezone": "Asia/Ho_Chi_Minh",
    "locale": "vi",
    "createdAt": "2026-12-18T08:00:00.000Z"
  },
  "accessToken": "eyJ...",
  "expiresIn": 900
}
```

- Sets `Set-Cookie: finmate_rt=...; HttpOnly; SameSite=Lax; Path=/api/v1/auth; Max-Age=2592000`.
- Errors: `422 VALIDATION_ERROR`, `409 EMAIL_TAKEN`, `429 RATE_LIMITED` (5 registrations per IP per hour).

### `POST /auth/login` (public)

Body: `{ "email": "alex@example.com", "password": "••••••••••" }` → `200`, same shape as register (user + access token), plus a new refresh-token family and cookie.

- Wrong email and wrong password both return `401 INVALID_CREDENTIALS` with the same message. Unknown email still performs a dummy hash comparison.
- `429 RATE_LIMITED` after 10 failures per email per 15 minutes.

### `POST /auth/refresh` (public)

No body; the `finmate_rt` cookie is required. Rotates the token and returns:

```json
{ "accessToken": "eyJ...", "expiresIn": 900 }
```

and sets a new `finmate_rt` cookie. Reuse of a revoked/rotated token → `401 REFRESH_TOKEN_INVALID`, the whole family is revoked, and the cookie is cleared (`Max-Age=0`). Expired family (> 30 days) → same code.

### `POST /auth/logout` (auth)

`204`; revokes the current token family and clears `finmate_rt`. Idempotent.

### `POST /auth/logout-all` (auth)

`204`; revokes **all** token families of the user and clears the cookie. Used after a password change on another device or a suspected compromise.

### `GET /auth/me` (auth)

```json
{
  "user": {
    "id": "uuid",
    "email": "alex@example.com",
    "displayName": "Alex",
    "timezone": "Asia/Ho_Chi_Minh",
    "locale": "vi",
    "appearance": { "mode": "system", "accent": "blue" },
    "createdAt": "2026-12-18T08:00:00.000Z",
    "updatedAt": "2026-12-18T08:00:00.000Z"
  }
}
```

No membership, group or permission object is returned. This endpoint is the app bootstrap call.

### `PATCH /users/me` (auth)

Body: any of `{ "displayName"?, "timezone"? (IANA), "locale"?, "appearance"? }` → `200` user (same shape as `/auth/me`).

- `displayName` 1–50 chars; `timezone` must be a valid IANA name; `locale` ∈ `vi | en` (default `vi`).
- `appearance` is `{ mode, accent }`, both required: `mode` ∈ `light | dark | system`, `accent` ∈ `blue | indigo | teal | plum | pink | graphite`.
- Email change and account deletion are out of v1. Changing `timezone` affects future date bucketing only; stored dates are never rewritten.

### `POST /auth/change-password` (auth)

Body: `{ "currentPassword": "••••••••••", "newPassword": "••••••••••" }` → `204`.

- Verifies the current password (`401 INVALID_CREDENTIALS` otherwise); `newPassword` 8–72 chars and different from the current one (`422 VALIDATION_ERROR`).
- Revokes all refresh-token families **except the current one**, so this device stays signed in.

---

## 3. Categories

Categories are per user. The 15 defaults are seeded at registration; the user may add, rename, recolor, archive and (for custom ones only) delete them.

| Method & path                                                | Description                                                                                                                                          |
| ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /categories?kind=INCOME\|EXPENSE&includeArchived=false` | List the caller's categories ordered by `sortOrder`, then `name`. Returns `{ data: Category[] }`.                                                     |
| `POST /categories`                                           | Body `{ kind, name, icon?, color? }` → `201 Category` (`isSystem = false`). Duplicate name (case-insensitive, trimmed) within the same kind → `409`. |
| `PATCH /categories/:id`                                      | Body `{ name?, icon?, color?, isArchived? }` → `200 Category`. Archiving a system category → `422 CATEGORY_SYSTEM_PROTECTED`. Unarchive allowed.     |
| `DELETE /categories/:id`                                     | Custom + unreferenced → `204`; otherwise `409 CATEGORY_IN_USE`; system → `422 CATEGORY_SYSTEM_PROTECTED`.                                             |

**Category**

```json
{
  "id": "uuid",
  "kind": "EXPENSE",
  "name": "Food",
  "icon": "utensils",
  "color": "#F59E0B",
  "isSystem": true,
  "isArchived": false,
  "sortOrder": 0,
  "createdAt": "2026-12-18T08:00:00.000Z",
  "updatedAt": "2026-12-18T08:00:00.000Z"
}
```

Rules:

- `kind` is immutable after creation; a category can only be used by transactions, budgets, cost lines and templates of the same kind (`422 CATEGORY_KIND_MISMATCH`).
- `name` 1–40 chars, `icon` ≤ 40 chars (lucide name), `color` `#RRGGBB`.
- Archived categories remain attached to historical rows and appear in reports, but are excluded from new-entry selectors. `includeArchived=true` includes them in lists.
- `DELETE` is blocked when the category is referenced by any transaction, refund, budget item, recurring rule, event cost line or savings goal. Archiving is the recommended path.
- Category lookups are always scoped to the caller: another user's category id behaves like a non-existent id.

---

## 4. Accounts and Transfers

### 4.1 Accounts

Account types: `CASH`, `BANK`, `E_WALLET`, `SAVINGS`. `SAVINGS` accounts are normally created by the savings-goal flow (Section 8) but can also be created directly.

| Method & path                                          | Description                                                                                                                                                                             |
| ------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /accounts?type=&includeArchived=false`            | `{ data: Account[], summary: { totalBalance, liquidBalance } }`. Balances are computed (F1).                                                                                            |
| `POST /accounts`                                       | Body `{ name, type, openingBalance, color?, icon?, notes? }` → `201 Account`. `openingBalance` is any signed decimal.                                                                   |
| `GET /accounts/:id`                                    | `AccountDetail` with balance composition.                                                                                                                                               |
| `PATCH /accounts/:id`                                  | Body `{ name?, color?, icon?, notes?, openingBalance?, isArchived? }` → `200`. `type` is immutable. Archiving sets `archivedAt`; unarchiving is allowed.                                |
| `DELETE /accounts/:id`                                 | Only when nothing references it (transactions, transfers, recurring rules, savings goals, contributions) → `204`; else `409 ACCOUNT_HAS_ACTIVITY`.                                       |
| `GET /accounts/:id/activity?from=&to=&page=&pageSize=` | Unified ledger timeline with running balance.                                                                                                                                           |

**Account**

```json
{
  "id": "uuid",
  "name": "Vietcombank",
  "type": "BANK",
  "openingBalance": "50000000.00",
  "currency": "VND",
  "balance": "25400000.00",
  "color": "#4F7DF3",
  "icon": "landmark",
  "notes": null,
  "isArchived": false,
  "archivedAt": null,
  "createdAt": "2026-12-18T08:00:00.000Z",
  "updatedAt": "2026-12-18T08:00:00.000Z"
}
```

**AccountDetail** adds:

```json
"composition": {
  "openingBalance": "50000000.00",
  "income": "30000000.00",
  "refunds": "2000000.00",
  "expenses": "12000000.00",
  "transfersIn": "15000000.00",
  "transfersOut": "47700000.00",
  "currentBalance": "25400000.00"
},
"activityCount": 42
```

- `summary.totalBalance` = Σ `balance` of all non-archived accounts (including `SAVINGS`).
- `summary.liquidBalance` = Σ `balance` of non-archived accounts whose `type != SAVINGS`. This is the figure used by Safe-to-Spend and Forecast.
- Archived accounts keep their balance but are excluded from both sums unless `includeArchived=true`, in which case they are listed but still excluded from `summary`.
- Creating or editing an account never changes ledger rows; `openingBalance` edits change computed balances immediately.

`GET /accounts/:id/activity` item:

```json
{
  "kind": "TRANSACTION",
  "id": "uuid",
  "businessDate": "2026-12-03",
  "subtype": "EXPENSE",
  "amount": "12000000.00",
  "direction": "OUT",
  "description": "Monthly groceries",
  "category": { "id": "uuid", "name": "Food", "icon": "utensils", "color": "#F59E0B" },
  "transfer": null,
  "counterpartyAccount": null,
  "counterpartyName": null,
  "runningBalance": "48000000.00",
  "createdAt": "2026-12-18T08:00:00.000Z"
}
```

- Transactions: `kind = "TRANSACTION"`, `subtype` ∈ `INCOME | EXPENSE | REFUND`, `direction` ∈ `IN | OUT`.
- Transfers: `kind = "TRANSFER"`, `subtype = purpose` (`GENERAL | SAVINGS_CONTRIBUTION | SAVINGS_WITHDRAWAL`), `counterpartyAccount = { id, name }`; `direction = "IN"` when `toAccountId` is this account, otherwise `OUT`.
- `runningBalance` is computed in chronological order (`businessDate`, `createdAt`, `id`) across the full history; the `from`/`to` filter only limits returned rows. The first returned row therefore already embeds all earlier movement.

### 4.2 Transfers

Transfers move money between two accounts of the **same user**. They are the only way to move funds without changing net worth.

| Method & path                                            | Description                                                                                                                                                                                                                  |
| -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /transfers?accountId=&from=&to=&page=&pageSize=`    | Page of non-deleted transfers; `accountId` matches either side. Newest `transferDate` first.                                                                                                                                 |
| `POST /transfers`                                        | Body `{ fromAccountId, toAccountId, amount, transferDate, description? }` → `201 Transfer`.                                                                                                                                  |
| `PATCH /transfers/:id`                                   | Body `{ amount?, transferDate?, description?, fromAccountId?, toAccountId? }` → `200`; accounts must remain owned, active and different; blocked for savings-linked transfers.                                                 |
| `DELETE /transfers/:id`                                  | `204` soft delete; `409 TRANSFER_LINKED_TO_SAVINGS` when linked to a savings contribution or withdrawal.                                                                                                                      |

**Transfer**

```json
{
  "id": "uuid",
  "amount": "5000000.00",
  "currency": "VND",
  "transferDate": "2026-12-10",
  "description": "Top up wallet",
  "purpose": "GENERAL",
  "fromAccount": { "id": "uuid", "name": "Vietcombank", "type": "BANK" },
  "toAccount": { "id": "uuid", "name": "MoMo", "type": "E_WALLET" },
  "createdAt": "2026-12-10T03:00:00.000Z",
  "updatedAt": "2026-12-10T03:00:00.000Z"
}
```

- `purpose` is server-assigned: `GENERAL` for transfers created here, `SAVINGS_CONTRIBUTION` / `SAVINGS_WITHDRAWAL` for transfers created by Section 8. It is read-only and immutable.
- Both accounts must exist, be owned by the caller and not archived (`422 ACCOUNT_ARCHIVED`). `fromAccountId != toAccountId` (`422 TRANSFER_SAME_ACCOUNT`).
- Transfers do not require a category and never appear in income/expense totals.
- Errors: `422 TRANSFER_SAME_ACCOUNT`, `422 VALIDATION_ERROR`, `422 ACCOUNT_ARCHIVED`, `409 TRANSFER_LINKED_TO_SAVINGS`, `404 NOT_FOUND`.

---

## 5. Transactions, Refunds and Attachments

### 5.1 List transactions

`GET /transactions`

Query: `from?`, `to?` (inclusive date range on `transactionDate`), `type?` (`INCOME|EXPENSE|REFUND`), `categoryId?`, `accountId?`, `minAmount?`, `maxAmount?`, `search?` (≥ 2 chars, matches `description` and `notes`), `linkedEventId?`, `sort=date_desc|date_asc|amount_desc|amount_asc` (default `date_desc`), `page=1`, `pageSize=20` (max 100).

Returns paginated `TransactionListItem[]`:

```json
{
  "id": "uuid",
  "type": "EXPENSE",
  "amount": "12000000.00",
  "currency": "VND",
  "transactionDate": "2026-12-03",
  "description": "Monthly groceries",
  "account": { "id": "uuid", "name": "Vietcombank", "type": "BANK" },
  "category": {
    "id": "uuid",
    "name": "Food",
    "kind": "EXPENSE",
    "icon": "utensils",
    "color": "#F59E0B"
  },
  "refundedAmount": "2000000.00",
  "remainingRefundable": "10000000.00",
  "attachmentsCount": 1,
  "createdBy": { "userId": "uuid", "displayName": "Alex" },
  "createdAt": "2026-12-03T04:00:00.000Z",
  "updatedAt": "2026-12-03T04:00:00.000Z",
  "links": {
    "originalTransactionId": null,
    "recurringRuleId": null,
    "eventId": null,
    "shoppingItemId": null
  }
}
```

- For non-expense rows `refundedAmount` / `remainingRefundable` are `null`.
- For refunds, `links.originalTransactionId` is set and `amount` is positive (refunds are stored as positive amounts and always net against expenses).
- Soft-deleted rows are never returned. Every row belongs to the caller.

### 5.2 Create transaction

`POST /transactions` (optional `?dryRun=true`)

```json
{
  "type": "EXPENSE",
  "amount": "12000000.00",
  "categoryId": "uuid",
  "transactionDate": "2026-12-03",
  "accountId": "uuid",
  "description": "Monthly groceries",
  "notes": null,
  "attachments": ["attachment-uuid"]
}
```

- `type` ∈ `INCOME | EXPENSE` (refunds use the refund endpoint).
- Validation: `amount > 0`; `description` 1–200 chars; `notes` ≤ 2000 chars; `transactionDate` is a valid date not more than 1 year in the future; the category must exist, be owned, be non-archived and match the type (`422 CATEGORY_KIND_MISMATCH`); the account must exist, be owned and be active (`422 ACCOUNT_ARCHIVED`); `attachments` may reference up to 5 previously uploaded `TRANSACTION`-owner attachments that are not yet attached.
- **Normal response `201 TransactionDetail`** (see 5.3). If the movement makes the account balance negative, the response adds a top-level `"warnings": [{ "code": "ACCOUNT_NEGATIVE", "message": "This expense makes Vietcombank negative.", "projectedBalance": "-2000000.00" }]`. A negative balance is allowed, never an error.
- **`?dryRun=true`** → `200` and writes nothing:

```json
{
  "valid": true,
  "warnings": [
    { "code": "ACCOUNT_NEGATIVE", "message": "This expense makes Vietcombank negative.", "projectedBalance": "-2000000.00" }
  ],
  "projectedAccountBalance": "-2000000.00"
}
```

The web form uses `dryRun` before showing the overdraft confirmation dialog.

### 5.3 Get transaction detail

`GET /transactions/:id` → `TransactionDetail`:

```json
{
  "id": "uuid",
  "type": "EXPENSE",
  "amount": "12000000.00",
  "currency": "VND",
  "transactionDate": "2026-12-03",
  "description": "Monthly groceries",
  "notes": null,
  "account": {
    "id": "uuid",
    "name": "Vietcombank",
    "type": "BANK",
    "isArchived": false
  },
  "category": {
    "id": "uuid",
    "name": "Food",
    "kind": "EXPENSE",
    "icon": "utensils",
    "color": "#F59E0B"
  },
  "refundedAmount": "2000000.00",
  "remainingRefundable": "10000000.00",
  "refunds": [
    {
      "id": "uuid",
      "amount": "2000000.00",
      "transactionDate": "2026-12-05",
      "description": "Refund: Monthly groceries",
      "createdAt": "2026-12-05T02:00:00.000Z"
    }
  ],
  "attachments": [
    {
      "id": "uuid",
      "originalName": "receipt.pdf",
      "mimeType": "application/pdf",
      "sizeBytes": 102400,
      "createdAt": "2026-12-03T04:05:00.000Z"
    }
  ],
  "links": {
    "originalTransaction": null,
    "recurring": null,
    "event": { "id": "uuid", "title": "Da Lat Trip", "expenseLineId": "uuid" },
    "shoppingItem": { "id": "uuid", "name": "Laptop" },
    "assistantCapture": null
  },
  "createdBy": { "userId": "uuid", "displayName": "Alex" },
  "createdAt": "2026-12-03T04:00:00.000Z",
  "updatedAt": "2026-12-03T04:00:00.000Z",
  "deletedAt": null
}
```

- `remainingRefundable` = original amount − active refunds (only for `EXPENSE`; `null` for `INCOME`).
- For `REFUND`, `links.originalTransaction = { id, description, amount, transactionDate }` and `refunds` is empty.
- `links.assistantCapture` is `{ id, captureCreatedAt }` when the row was produced by confirming a FinMate Assistant capture (Section 15); otherwise `null`.

### 5.4 Update / delete transaction

- `PATCH /transactions/:id` — editable fields: `amount?`, `categoryId?`, `transactionDate?`, `description?`, `notes?`. **`type` and `accountId` are immutable** after creation (delete and re-create to move funds between accounts).
  - If the transaction has active refunds: `amount` must be ≥ `refundedAmount`; `categoryId` cannot change (refunds mirror the category); other fields remain editable.
  - If linked to a shopping item, an `amount` change also updates `shoppingItem.actualPrice` in the same database transaction.
  - If the transaction is linked to a savings goal (i.e. it is not, by construction — savings use transfers), no special case applies.
  - Returns `200 TransactionDetail`, with `warnings` when the edit pushes the account negative.
- `DELETE /transactions/:id` → `204`, soft delete. Blocked by:
  - `409 EXPENSE_HAS_REFUNDS` — the original expense still has active refunds.
  - `409 TRANSACTION_LINKED` — linked to an active event cost line (unlink first).
  - `409 TRANSACTION_LINKED_TO_SHOPPING_ITEM` — it is a purchase transaction (revert the purchase instead).
  - Refunds themselves can be deleted freely; this restores refundable capacity on the original.
  - Recurring-generated transactions can be deleted; the occurrence row remains, so the scheduler never regenerates them.
  - Deleting a transaction created by an assistant capture is allowed and does not modify the capture (the capture stays `CONFIRMED` and keeps `createdTransactionId` as a historical pointer; the UI renders it as deleted).

### 5.5 Refunds

`POST /transactions/:id/refunds`

```json
{ "amount": "2000000.00", "transactionDate": "2026-12-05", "description": "Refund: Monthly groceries" }
```

`description` is optional, defaults to `"Refund: " + original.description`, max 200 chars.

- `:id` must be an active `EXPENSE` owned by the caller. Response `201`:

```json
{
  "refund": {
    "id": "uuid",
    "amount": "2000000.00",
    "currency": "VND",
    "transactionDate": "2026-12-05",
    "description": "Refund: Monthly groceries",
    "category": { "id": "uuid", "name": "Food", "kind": "EXPENSE", "icon": "utensils", "color": "#F59E0B" },
    "account": { "id": "uuid", "name": "Vietcombank", "type": "BANK" },
    "links": { "originalTransaction": { "id": "uuid", "description": "Monthly groceries" } }
  },
  "original": {
    "id": "uuid",
    "amount": "12000000.00",
    "refundedAmount": "2000000.00",
    "remainingRefundable": "10000000.00"
  }
}
```

- Rules: `amount > 0` and ≤ `original.amount − active refunds`; the original must be active and of type `EXPENSE`; the original row is locked `FOR UPDATE` for the duration of the write; the refund copies category, account and currency from the original (the refund credits the same account); the refund date may be any valid date, not restricted to the original month; the caller must own the original.
- Errors: `422 REFUND_ORIGINAL_INVALID`, `422 REFUND_EXCEEDS_ORIGINAL`, `404 NOT_FOUND`.
- Deleting a refund uses `DELETE /transactions/:id` with the refund id.

### 5.6 Attachments

| Method & path             | Description                                                                                                                                                                                                                                                                            |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /attachments`       | `multipart/form-data`: `file` (≤ 5 MB; JPEG/PNG/WebP/PDF, verified by magic bytes), `ownerType` (`TRANSACTION \| EVENT`), `ownerId`. The owner must belong to the caller. Max 5 active attachments per owner. → `201 Attachment`.                                                      |
| `GET /attachments`        | Query `ownerType`, `ownerId` → `{ data: Attachment[] }`, the owner's active attachments, oldest first. Owner-only (`404` otherwise).                                                                                                                                                   |
| `GET /attachments/:id`    | Streams bytes with the validated `Content-Type`, `Content-Disposition: attachment; filename="…"`, `X-Content-Type-Options: nosniff`. Owner-only.                                                                                                                                       |
| `DELETE /attachments/:id` | Soft-deletes metadata → `204`. Owner-only.                                                                                                                                                                                                                                             |

**Attachment**

```json
{
  "id": "uuid",
  "originalName": "receipt.pdf",
  "mimeType": "application/pdf",
  "sizeBytes": 102400,
  "ownerType": "TRANSACTION",
  "ownerId": "uuid",
  "createdAt": "2026-12-03T04:05:00.000Z"
}
```

- Storage keys and bucket paths are never exposed.
- `415 UNSUPPORTED_MEDIA_TYPE` is returned for a disallowed content type detected from magic bytes (this is the single upload/media-type convention used by the API, including `POST /assistant/transcriptions`).
- Errors: `413 ATTACHMENT_TOO_LARGE`, `422 ATTACHMENT_TYPE_NOT_ALLOWED` (declared type not in the allow-list), `422 ATTACHMENT_LIMIT_REACHED`, `415 UNSUPPORTED_MEDIA_TYPE` (bytes do not match), `404 NOT_FOUND`.

---

## 6. Budgets

One active budget per user per month. A budget contains per-category planned amounts for `EXPENSE` categories and compares them against the user's actual net expenses for the same month.

### `GET /budgets?year=2026&month=12`

`year` and `month` are required. Returns the caller's budget for that month (0 or 1 element) plus a summary:

```json
{
  "data": [
    {
      "id": "uuid",
      "year": 2026,
      "month": 12,
      "currency": "VND",
      "notes": null,
      "items": [
        {
          "id": "uuid",
          "category": { "id": "uuid", "name": "Food", "icon": "utensils", "color": "#F59E0B" },
          "plannedAmount": "5000000.00",
          "actualAmount": "3500000.00",
          "remaining": "1500000.00",
          "utilizationPercent": "70.0",
          "status": "OK"
        },
        {
          "id": "uuid",
          "category": { "id": "uuid", "name": "Transportation", "icon": "bus", "color": "#4F7DF3" },
          "plannedAmount": "2000000.00",
          "actualAmount": "1600000.00",
          "remaining": "400000.00",
          "utilizationPercent": "80.0",
          "status": "WARNING"
        },
        {
          "id": "uuid",
          "category": { "id": "uuid", "name": "Utilities", "icon": "plug", "color": "#A78BFA" },
          "plannedAmount": "3000000.00",
          "actualAmount": "2000000.00",
          "remaining": "1000000.00",
          "utilizationPercent": "66.7",
          "status": "OK"
        }
      ],
      "totals": {
        "planned": "10000000.00",
        "actual": "7100000.00",
        "remaining": "2900000.00",
        "utilizationPercent": "71.0",
        "status": "OK"
      },
      "createdAt": "2026-12-01T02:00:00.000Z",
      "updatedAt": "2026-12-18T02:00:00.000Z"
    }
  ],
  "summary": {
    "planned": "10000000.00",
    "actual": "7100000.00",
    "remaining": "2900000.00",
    "utilizationPercent": "71.0",
    "status": "OK",
    "unbudgetedNetExpenses": "2900000.00"
  }
}
```

- Item `status`: `OK` (< 80%), `WARNING` (80%–100% inclusive), `OVER` (> 100%). Same thresholds for `totals`.
- `actualAmount` = net expenses (gross − refunds) for that category in the budget month, computed from the caller's ledger.
- `summary` is `null` when no budget exists for the requested month. `unbudgetedNetExpenses` = net expenses in the month for `EXPENSE` categories that are not in the budget.
- `utilizationPercent` is `null` only when planned = 0, which cannot occur for a valid budget item.

### `POST /budgets`

```json
{
  "year": 2026,
  "month": 12,
  "notes": null,
  "items": [
    { "categoryId": "uuid", "plannedAmount": "5000000.00" },
    { "categoryId": "uuid", "plannedAmount": "2000000.00" },
    { "categoryId": "uuid", "plannedAmount": "3000000.00" }
  ]
}
```

→ `201 Budget`.

Rules: at least one item; no duplicate categories; each category must be owned, non-archived and of kind `EXPENSE`; each `plannedAmount > 0`; `month` 1–12; `year` 2000–2100; only **one active budget per user per month** → `409 BUDGET_EXISTS` (details include the existing `budgetId`).

### `GET /budgets/:id` → `200 Budget` (same shape as the list item).

### `PATCH /budgets/:id`

Body `{ "notes"?, "items"? }` → `200 Budget`. When `items` is present it fully replaces the item set atomically (same rules as creation, at least one item). `year` and `month` are immutable; delete and recreate to move a budget to another month.

### `DELETE /budgets/:id` → `204` (soft delete). Recreating a budget for the same month afterwards is allowed.

---

## 7. Annual Goals

Annual goals express a yearly intention: save a target amount, or complete a number of things. `AMOUNT` goals can link the user's savings goals and read their contributions; `COUNT` goals track a manual counter.

### Annual goal DTO

```json
{
  "id": "uuid",
  "planYear": 2027,
  "title": "Save 120,000,000 in 2027",
  "description": "Emergency fund and travel",
  "category": "SAVINGS",
  "metric": "AMOUNT",
  "targetAmount": "120000000.00",
  "targetCount": null,
  "currentCount": 0,
  "currentAmount": "60000000.00",
  "progressPercent": "50.0",
  "startDate": "2027-01-01",
  "deadline": "2027-12-31",
  "monthlyAllocationAmount": null,
  "effectiveMonthlyAllocation": "10000000.00",
  "requiredMonthlyAmount": "10000000.00",
  "status": "ACTIVE",
  "linkedSavingsGoals": [
    {
      "id": "uuid",
      "name": "Emergency Fund",
      "targetAmount": "60000000.00",
      "currentBalance": "60000000.00"
    }
  ],
  "createdAt": "2026-12-18T02:00:00.000Z",
  "updatedAt": "2026-12-18T02:00:00.000Z"
}
```

- `AMOUNT`: `targetAmount > 0`, `targetCount = null`, `currentCount = 0`; `currentAmount` = net contributions to the caller's linked savings goals with `contributionDate` in `[startDate, deadline]`; progress may exceed 100%.
- `COUNT`: `targetCount > 0`, `currentCount` 0..`targetCount`, `targetAmount = null`, `currentAmount = null`, `monthlyAllocationAmount = null`, `effectiveMonthlyAllocation = null`, `requiredMonthlyAmount = null`; progress = `currentCount / targetCount × 100`.
- `effectiveMonthlyAllocation` = stored override, else `round(targetAmount / monthsInPeriod, 2)`.
- `requiredMonthlyAmount` = remaining amount ÷ inclusive calendar months from `max(today, startDate)` through `deadline`, rounded HALF_UP; `null` when the deadline has passed; `"0.00"` when remaining ≤ 0.
- `status` ∈ `ACTIVE | ACHIEVED | MISSED | CANCELLED`. Progress reaching 100% does not auto-change status.

### Endpoints

| Method & path                                       | Description                                                                                                                                                                                                                                                                                                    |
| --------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /annual-goals?year=2027&status=&metric=`       | `{ data: AnnualGoal[], summary: { annualSavingsTarget, actualAnnualSavings, annualSavingsProgressPercent, goalCount } }`. `actualAnnualSavings` follows the F12 period rules for `planYear`; `annualSavingsTarget` sums `AMOUNT` targets for that year.                                                       |
| `POST /annual-goals`                                | Body below → `201 AnnualGoal`.                                                                                                                                                                                                                                                                                 |
| `GET /annual-goals/:id`                             | `AnnualGoal` + `linkedContributions`: the last 50 net contribution rows across linked goals (date, goal name, direction, amount).                                                                                                                                                                             |
| `PATCH /annual-goals/:id`                           | Edits any of `title, description, category, targetAmount/targetCount, startDate, deadline, planYear, monthlyAllocationAmount, status, savingsGoalIds`. `metric` is immutable. `savingsGoalIds` (AMOUNT only) replaces the linked set: removed goals detach, added goals must be active, owned, and not linked to another annual goal (`409 SAVINGS_GOAL_ALREADY_LINKED`). |
| `POST /annual-goals/:id/count-progress`             | COUNT goals only. Body `{ "currentCount": 2, "note": "Da Lat trip completed" }` → `200 AnnualGoal`; integer 0..`targetCount`.                                                                                                                                                                                  |
| `DELETE /annual-goals/:id`                          | Soft delete → `204`; linked savings goals are detached (never deleted).                                                                                                                                                                                                                                        |

**Create body**

```json
{
  "planYear": 2027,
  "title": "Save 120,000,000 in 2027",
  "description": null,
  "category": "SAVINGS",
  "metric": "AMOUNT",
  "targetAmount": "120000000.00",
  "startDate": "2027-01-01",
  "deadline": "2027-12-31",
  "monthlyAllocationAmount": null,
  "status": "ACTIVE",
  "savingsGoalIds": ["uuid"]
}
```

For `COUNT` send `targetCount` instead of `targetAmount` and omit `monthlyAllocationAmount` / `savingsGoalIds`.

Rules: `startDate` and `deadline` must both fall inside `planYear` and `startDate ≤ deadline`; `planYear` 2000–2100; `category` ∈ `SAVINGS | TRAVEL | PURCHASE | EDUCATION | HEALTH | OTHER`; `title` 1–120 chars. Errors: `422 ANNUAL_GOAL_INVALID_DATES`, `422 GOAL_INVALID_COUNT`, `409 SAVINGS_GOAL_ALREADY_LINKED`.

---

## 8. Savings Goals and Contributions

A savings goal tracks progress toward a target. Every goal is backed by a `SAVINGS` account owned by the caller; contributions and withdrawals are always recorded as a savings transfer plus a contribution row, so the ledger and the goal balance never disagree.

### DTOs

```json
// SavingsGoal
{
  "id": "uuid",
  "name": "Emergency Fund",
  "type": "EMERGENCY",
  "targetAmount": "60000000.00",
  "currency": "VND",
  "currentBalance": "10000000.00",
  "remainingAmount": "50000000.00",
  "progressPercent": "16.7",
  "startDate": "2026-12-01",
  "deadline": "2027-12-31",
  "monthlyNeeded": "3846154.00",
  "status": "ACTIVE",
  "account": {
    "id": "uuid",
    "name": "Emergency Fund — Savings",
    "type": "SAVINGS",
    "balance": "10000000.00",
    "isArchived": false
  },
  "linkedAnnualGoal": { "id": "uuid", "title": "Save 120,000,000 in 2027", "planYear": 2027 },
  "notes": null,
  "createdAt": "2026-12-01T02:00:00.000Z",
  "updatedAt": "2026-12-18T02:00:00.000Z"
}

// SavingsContribution
{
  "id": "uuid",
  "goalId": "uuid",
  "direction": "CONTRIBUTE",
  "amount": "10000000.00",
  "contributionDate": "2026-12-18",
  "note": "December top-up",
  "fromAccount": { "id": "uuid", "name": "Vietcombank", "type": "BANK" },
  "toAccount": { "id": "uuid", "name": "Emergency Fund — Savings", "type": "SAVINGS" },
  "transferId": "uuid",
  "runningBalance": "10000000.00",
  "createdAt": "2026-12-18T02:00:00.000Z"
}
```

- `type` ∈ `EMERGENCY | VACATION | EDUCATION | HOME | RETIREMENT | GADGET | OTHER`.
- `currentBalance` = Σ `CONTRIBUTE` − Σ `WITHDRAW` (non-deleted). `remainingAmount = max(0, targetAmount − currentBalance)`. `progressPercent = currentBalance / targetAmount × 100`, may exceed 100%.
- `monthlyNeeded`: `null` if `deadline` is null or before today; otherwise `ceil(max(0, targetAmount − currentBalance) / monthsRemaining)`, where `monthsRemaining` counts **inclusive calendar months from the current month through the deadline month** in the user's timezone, rounded **up** to a whole VND and serialized with 2 decimals (`"3846154.00"` above: 50,000,000 over 13 months, Dec 2026–Dec 2027). It is `"0.00"` when `targetAmount ≤ currentBalance`.
- `runningBalance` on a contribution row = chronological balance immediately after that row, ordered by `(contributionDate, createdAt, id)`.
- `status` ∈ `ACTIVE | ACHIEVED | PAUSED | CANCELLED`.

### Endpoints

| Method & path                                                               | Description                                                                                                                                                                                                                                                                                                                                                                                                    |
| --------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /savings-goals?status=&annualGoalId=`                                  | `{ data: SavingsGoal[], summary: { totalBalance, totalTarget, activeCount } }`. Active goals first, then by deadline.                                                                                                                                                                                                                                                                                          |
| `POST /savings-goals`                                                       | Body below → `201 SavingsGoal`.                                                                                                                                                                                                                                                                                                                                                                                |
| `GET /savings-goals/:id`                                                    | `SavingsGoal` + `linkedAccount` (full Account) + `recentContributions` (last 10) + `annualGoal` details.                                                                                                                                                                                                                                                                                                       |
| `PATCH /savings-goals/:id`                                                  | Body `{ name?, type?, targetAmount?, startDate?, deadline?, status?, notes?, annualGoalId? (nullable), accountId?, newAccountName? }` → `200`. `accountId` / `newAccountName` only while no non-deleted contributions exist (`409 SAVINGS_GOAL_HAS_CONTRIBUTIONS`); the new account must be (or be created as) an owned `SAVINGS` account. `annualGoalId` must reference the caller's `AMOUNT` goal not already linked to another savings goal. |
| `DELETE /savings-goals/:id`                                                 | `204` only when zero non-deleted contributions exist; else `409 SAVINGS_GOAL_HAS_CONTRIBUTIONS`. Use `PATCH status: "CANCELLED"` to close a goal with history. The linked `SAVINGS` account is never deleted automatically.                                                                                                                                                                                  |
| `POST /savings-goals/:id/contributions`                                     | Create a contribution or withdrawal → `201 { contribution: SavingsContribution, goal: { id, currentBalance, progressPercent, remainingAmount } }`.                                                                                                                                                                                                                                                            |
| `GET /savings-goals/:id/contributions?direction=&from=&to=&page=&pageSize=` | Paginated contributions with `runningBalance`.                                                                                                                                                                                                                                                                                                                                                                 |
| `PATCH /savings-contributions/:id`                                          | Body `{ amount?, contributionDate?, note?, fromAccountId? (CONTRIBUTE only), toAccountId? (WITHDRAW only) }` → `200 { contribution, goal }`. Direction and goal are immutable. Validates chronological balances.                                                                                                                                                                                               |
| `DELETE /savings-contributions/:id`                                         | Soft-deletes the contribution and its linked transfer together after validating remaining chronological balances → `204`.                                                                                                                                                                                                                                                                                     |

**Create savings goal**

```json
{
  "name": "Emergency Fund",
  "type": "EMERGENCY",
  "targetAmount": "60000000.00",
  "startDate": "2026-12-01",
  "deadline": "2027-12-31",
  "annualGoalId": null,
  "notes": null,
  "accountId": null,
  "newAccountName": null
}
```

- If both `accountId` and `newAccountName` are null/omitted, the API creates a `SAVINGS` account named `"<name> — Savings"` with `openingBalance = "0.00"` in the same database transaction.
- `accountId` must reference an owned, non-archived `SAVINGS` account (`422 VALIDATION_ERROR` with `path: "accountId"` otherwise; an archived account → `422 ACCOUNT_ARCHIVED`).
- `newAccountName` creates a new `SAVINGS` account with that name (1–60 chars); `accountId` and `newAccountName` are mutually exclusive.
- `deadline` is optional; when present it must be ≥ `startDate`. `targetAmount > 0`. Creating with a linked `annualGoalId` attaches the goal to that annual goal.

**Create contribution / withdrawal**

```json
// Contribution
{ "direction": "CONTRIBUTE", "amount": "10000000.00", "contributionDate": "2026-12-18",
  "fromAccountId": "uuid", "note": "December top-up" }

// Withdrawal
{ "direction": "WITHDRAW", "amount": "2000000.00", "contributionDate": "2026-12-20",
  "toAccountId": "uuid", "note": "Car repair" }
```

- **Contribution**: `fromAccountId` required, owned, active, not equal to the goal's linked account. Creates `Transfer(purpose = SAVINGS_CONTRIBUTION, from = fromAccountId, to = goal.accountId)` in the same database transaction.
- **Withdrawal**: `toAccountId` required, owned, active, not equal to the linked account. Amount ≤ current goal balance (`422 INSUFFICIENT_GOAL_BALANCE`). Creates `Transfer(purpose = SAVINGS_WITHDRAWAL, from = goal.accountId, to = toAccountId)`.
- The goal row is locked `FOR UPDATE` for balance checks. A contribution may push the external source account below zero (overdraft is allowed, never an error); when the write leaves a referenced external account negative, the `201` response includes the same top-level `warnings[]` array as transactions (`ACCOUNT_NEGATIVE` with `projectedBalance`). There is no dry-run mode for savings in v1; the UI shows warnings from the save response.
- `contributionDate` may be in the past (back-dated contribution); if it is earlier than an existing contribution, later rows' `runningBalance` values are recomputed on read. A withdrawal that would leave any chronological prefix balance negative → `422 INSUFFICIENT_GOAL_BALANCE`.
- Linked transfers cannot be edited or deleted through `/transfers` (`409 TRANSFER_LINKED_TO_SAVINGS`); edit them via the savings contribution endpoints.
- Errors: `422 INSUFFICIENT_GOAL_BALANCE`, `409 GOAL_BALANCE_CONFLICT` (concurrent write changed the goal balance), `422 ACCOUNT_ARCHIVED`, `422 VALIDATION_ERROR`, `404 NOT_FOUND`.

---

## 9. Events

Events are the user's plans (trips, birthdays, deadlines) with optional estimated and actual costs, schedule items, a checklist and attachments. Events are personal to the user; there are no participants or assignments.

### DTOs

```json
// EventSummary (calendar/list)
{
  "id": "uuid",
  "title": "Da Lat Trip",
  "description": "Weekend getaway",
  "location": "Da Lat",
  "category": "TRAVEL",
  "startAt": "2027-01-15T00:00:00.000Z",
  "endAt": "2027-01-17T10:00:00.000Z",
  "allDay": true,
  "status": "PLANNED",
  "reminderMinutesBefore": 1440,
  "notes": "Book before Dec 30",
  "holidayKey": null,
  "estimatedCost": "5000000.00",
  "actualCost": "4700000.00",
  "checklist": { "done": 2, "total": 5 },
  "shoppingCount": 2,
  "createdAt": "2026-12-18T02:00:00.000Z",
  "updatedAt": "2026-12-18T02:00:00.000Z"
}

// EventDetail = EventSummary +
{
  "costLines": [{
    "id": "uuid",
    "title": "Accommodation",
    "category": { "id": "uuid", "name": "Travel", "icon": "plane", "color": "#A78BFA" },
    "plannedAmount": "2000000.00",
    "actualAmount": "2000000.00",
    "variance": "0.00",
    "transaction": {
      "id": "uuid", "type": "EXPENSE", "amount": "2000000.00", "refundedAmount": "0.00",
      "transactionDate": "2027-01-10", "description": "Hotel",
      "account": { "id": "uuid", "name": "Vietcombank" }
    },
    "notes": null,
    "sortOrder": 0
  }],
  "totals": {
    "estimatedCost": "5000000.00",
    "actualCost": "4700000.00",
    "variance": "300000.00",
    "utilizationPercent": "94.0"
  },
  "scheduleItems": [
    { "id": "uuid", "title": "Check in", "startAt": "2027-01-15T06:00:00.000Z", "endAt": null, "location": "Hotel", "notes": null, "sortOrder": 0 }
  ],
  "checklistItems": [
    { "id": "uuid", "title": "Book hotel", "isDone": true, "dueDate": "2027-01-01", "sortOrder": 0 }
  ],
  "shoppingItems": [
    { "id": "uuid", "name": "Sunscreen", "status": "PLANNED", "estimatedPrice": "200000.00", "actualPrice": null, "plannedPurchaseDate": "2027-01-12", "priority": "MEDIUM" }
  ],
  "attachments": [
    { "id": "uuid", "originalName": "booking.pdf", "mimeType": "application/pdf", "sizeBytes": 102400, "createdAt": "2027-01-02T02:00:00.000Z" }
  ]
}
```

- `category` ∈ `HOLIDAY | BIRTHDAY | ANNIVERSARY | TRAVEL | APPOINTMENT | DEADLINE | PERSONAL | OTHER`.
- `status` ∈ `PLANNED | CONFIRMED | IN_PROGRESS | COMPLETED | CANCELLED`.
- `holidayKey` is `null` for ordinary events, or a stable catalog identifier (e.g., `vn-tet-nguyen-dan-2027`) for events imported from the holiday catalog or confirmed from an assistant event draft. It is read-only through `POST /events`, `PATCH /events/:id` and assistant confirms; clients cannot set it directly.
- `reminderMinutesBefore` ∈ `{null, 0, 15, 60, 1440, 10080}`.
- `lineActual` = linked transaction amount − active refunds of that transaction; 0 when unlinked. `actualAmount` on a line = `lineActual`; `variance = plannedAmount − lineActual` (positive = under budget). `totals.variance = estimatedCost − actualCost`. `totals.utilizationPercent = actualCost / estimatedCost × 100`, `null` when `estimatedCost = 0`.
- `estimatedCost = Σ plannedAmount`; `actualCost = Σ lineActual`. Totals are computed from cost lines.

### Endpoints

| Method & path                                                 | Description                                                                                                                                                                                                                                                                                                                                                          |
| ------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /events?from=&to=&category=&status=&q=`                  | Events overlapping `[from, to)` (`startAt < to AND endAt > from`) ordered by `startAt`; if `from`/`to` are omitted the current month in the user's timezone is used. `q` matches title/location. Returns `{ data: EventSummary[] }`.                                                                                                                              |
| `POST /events`                                                | Body below → `201 EventDetail`.                                                                                                                                                                                                                                                                                                                                      |
| `GET /events/:id`                                             | `200 EventDetail`.                                                                                                                                                                                                                                                                                                                                                   |
| `PATCH /events/:id`                                           | Body `{ title?, description?, location?, category?, startAt?, endAt?, allDay?, status?, reminderMinutesBefore?, notes? }` → `200 EventDetail`.                                                                                                                                                                                                                        |
| `DELETE /events/:id`                                          | `204` soft delete; detaches shopping items (`eventId → null`); keeps all linked transactions and cost lines for history; logs activity.                                                                                                                                                                                                                              |

**Create event**

```json
{
  "title": "Da Lat Trip",
  "description": "Weekend getaway",
  "location": "Da Lat",
  "category": "TRAVEL",
  "startAt": "2027-01-15T00:00:00.000Z",
  "endAt": "2027-01-17T10:00:00.000Z",
  "allDay": true,
  "status": "PLANNED",
  "reminderMinutesBefore": 1440,
  "notes": null,
  "costLines": [
    { "title": "Accommodation", "categoryId": "uuid", "plannedAmount": "2000000.00" }
  ]
}
```

- `title` 1–120 chars; `description` ≤ 2000; `location` ≤ 120; `notes` ≤ 2000.
- Either `costLines` (`[{ title, categoryId?, plannedAmount, notes? }]`) or `estimatedBudget` (creates one line `title = "General"`, `plannedAmount = estimatedBudget`) may be supplied, not both. Neither → no cost lines.
- `endAt > startAt` (`422 EVENT_TIME_INVALID`); when `allDay` is true the UI sends local midnight-to-midnight instants.
- Every referenced `categoryId` must be an owned, non-archived `EXPENSE` category (`422 CATEGORY_KIND_MISMATCH` / `422 VALIDATION_ERROR`).

### 9.1 Event cost lines

| Method & path                                 | Description                                                                                                                                                                                                                                                                                                                                                                          |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `POST /events/:id/expenses`                   | Body `{ title, categoryId?, plannedAmount, notes?, sortOrder? }` → `201 EventCostLine`. When provided, `categoryId` must be an owned, active `EXPENSE` category.                                                                                                                                                                                                                     |
| `PATCH /event-expenses/:id`                   | Body `{ title?, categoryId?, plannedAmount?, notes?, sortOrder? }` → `200 EventCostLine`.                                                                                                                                                                                                                                                                                           |
| `DELETE /event-expenses/:id`                  | `204` only when no linked transaction; otherwise `409 EVENT_EXPENSE_LINKED` (unlink first).                                                                                                                                                                                                                                                                                         |
| `POST /event-expenses/:id/link-transaction`   | Body `{ transactionId }` → `200 EventCostLine`. The transaction must be an active `EXPENSE` owned by the caller and not linked to any event line (`409 TRANSACTION_ALREADY_LINKED`). No ledger change.                                                                                                                                                                               |
| `DELETE /event-expenses/:id/link`             | Unlinks the transaction (ledger unchanged) → `200 EventCostLine`.                                                                                                                                                                                                                                                                                                                    |
| `POST /event-expenses/:id/create-transaction` | Body `{ amount, categoryId?, accountId, transactionDate, description?, notes? }` → `201 { expenseLine, transaction }`. Creates an `EXPENSE` and links it atomically. `categoryId` is required if the line has no category (otherwise it defaults to the line's category); `description` defaults to the line title; the account must be owned and active.                              |

### 9.2 Event schedule items

| Method & path                | Description                                                                                  |
| ---------------------------- | -------------------------------------------------------------------------------------------- |
| `POST /events/:id/schedule`  | Body `{ title, startAt, endAt?, location?, notes?, sortOrder? }` → `201`. `endAt ≥ startAt`. |
| `PATCH /event-schedule/:id`  | Partial edit → `200`.                                                                        |
| `DELETE /event-schedule/:id` | `204`.                                                                                       |

Schedule timestamps may be any valid instants; the UI displays them in the user's timezone. For all-day multi-day events, itinerary items remain optional enhancements.

### 9.3 Event checklist items

| Method & path                 | Description                                                                                    |
| ----------------------------- | ---------------------------------------------------------------------------------------------- |
| `POST /events/:id/checklist`  | Body `{ title, dueDate?, sortOrder? }` → `201 { id, title, isDone: false, dueDate, sortOrder }`. |
| `PATCH /event-checklist/:id`  | Body `{ title?, isDone?, dueDate?, sortOrder? }` → `200`.                                      |
| `DELETE /event-checklist/:id` | `204`.                                                                                         |

### 9.4 Vietnamese holiday catalog (D20)

A deterministic, built-in catalog of Vietnamese public holidays and common traditional observances. Dates are resolved from fixed solar dates and a versioned, vetted lunar-calendar table in code — **no provider or LLM is ever asked to compute lunar dates**. The catalog is read-only; adding a holiday creates an ordinary personal `HOLIDAY` event with a `holidayKey`.

**Holiday DTO**

```json
{
  "key": "vn-tet-duong-lich-2027",
  "year": 2027,
  "name": "Tết Dương lịch",
  "description": "Tết Dương lịch (ngày 1 tháng 1)",
  "kind": "PUBLIC_HOLIDAY",
  "calendarBasis": "SOLAR",
  "lunarDate": null,
  "startDate": "2027-01-01",
  "endDate": "2027-01-01",
  "allDay": true,
  "isOfficialDayOff": true,
  "alreadyAdded": false,
  "eventId": null,
  "catalogVersion": "2026.1"
}
```

- `kind` ∈ `PUBLIC_HOLIDAY | TRADITIONAL_OBSERVANCE`.
- `calendarBasis` ∈ `SOLAR | LUNAR`. Lunar entries include `lunarDate: { day, month, isLeapMonth }` (e.g., Tết Nguyên Đán 2027 has `{ "day": 1, "month": 1, "isLeapMonth": false }`); solar entries have `lunarDate: null`.
- `startDate`/`endDate` are calendar dates in the user's timezone (`YYYY-MM-DD`, inclusive). Multi-day holidays (Tết Nguyên Đán, starting 2027-02-06) return the vetted day span pinned in the catalog table; the default reminder lead time for import is 1 day (`1440`) unless the user chooses another allowed offset.
- `key` format: `vn-<slug>-<year>`, stable across releases. `catalogVersion` identifies the vetted date table used to compute the response.
- `alreadyAdded` is `true` when the caller has an active (non-deleted) event with the same `holidayKey`; `eventId` links that event. Deleted events do not count, so a deleted holiday can be re-imported.
- Required public holidays include Tết Dương lịch (1/1), Tết Nguyên Đán, Giỗ Tổ Hùng Vương (10/3 lunar), Ngày Giải phóng miền Nam (30/4), Ngày Quốc tế Lao động (1/5), Quốc khánh (2/9). Traditional observances include Rằm tháng Giêng (15/1 lunar), Tết Đoan Ngọ (5/5 lunar), Lễ Vu Lan (15/7 lunar), Tết Trung thu (15/8 lunar), Ông Công Ông Táo (23/12 lunar).

| Method & path                          | Description                                                                                                                                                                                                                                                                                                                         |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /calendar/holidays?year=2027`     | `200 { year, catalogVersion, data: Holiday[] }` for the requested year (default: current year in the user's timezone). Deterministic for a given year/caller; never calls a provider. Years outside the supported catalog range (2000–2100) → `422 HOLIDAY_KEY_INVALID`.                                                               |
| `POST /calendar/holidays/import`       | Body `{ keys: string[] }` (1–25 distinct keys) or `{ year: 2027, all: true }`, plus optional `reminderMinutesBefore` ∈ `{null, 0, 15, 60, 1440, 10080}` (default `1440`). Creates one new `HOLIDAY` all-day event per key (no cost lines) and returns `201 { created: EventSummary[], skipped: [{ key, reason: "ALREADY_ADDED", eventId }], reminderMinutesBefore }`. Duplicates inside the request are rejected by `422 VALIDATION_ERROR`; unknown or malformed key/year → `422 HOLIDAY_KEY_INVALID`. |

**Import rules**

- Very first action validates every key belongs to the catalog for its year; if any key is invalid, nothing is imported (`422 HOLIDAY_KEY_INVALID`, `details.invalidKeys`).
- Locks/checks each caller's active event with the same `holidayKey`. Already-added keys are skipped (batch) or, when the request contains a single explicit key and nothing else to create, the whole request returns `409 HOLIDAY_ALREADY_ADDED` with `details: { holidayKey, eventId }`. Nothing is ever updated or duplicated.
- Imported event fields: `title = holiday.name`, `description = holiday.description`, `category = "HOLIDAY"`, `allDay = true`, `status = "PLANNED"`, `startAt = startOfLocalDay(startDate)` and `endAt = startOfLocalDay(endDate + 1 day)` in the user's timezone (matching manual all-day events; a same-day holiday has `endAt = startAt + 1 day`), `reminderMinutesBefore`, `holidayKey = key`, `notes = null`.
- Partial failure is not allowed: all newly created events, activity row (`calendar.holidays_imported`), and skipped list are produced in one database transaction.
- Importing never modifies existing events. A previously deleted imported event no longer blocks re-import (its `holiday_key` is only unique among active rows). Rate limit: 20 imports/min per user.
- Errors: `404` never applies to catalog keys (invalid key is `422 HOLIDAY_KEY_INVALID`), `409 HOLIDAY_ALREADY_ADDED`, `422 VALIDATION_ERROR`, `422 HOLIDAY_KEY_INVALID`, `429 RATE_LIMITED`.

---

## 10. Shopping Planner

A per-user list of things to buy, optionally associated with an event or a savings goal. Marking an item purchased creates the matching expense transaction atomically.

### DTO

```json
{
  "id": "uuid",
  "name": "Laptop",
  "url": "https://example.com/laptop",
  "estimatedPrice": "20000000.00",
  "actualPrice": null,
  "plannedPurchaseDate": "2027-01-05",
  "priority": "HIGH",
  "status": "PLANNED",
  "notes": null,
  "event": null,
  "savingsGoal": { "id": "uuid", "name": "New Laptop Fund" },
  "transactionId": null,
  "purchasedAt": null,
  "createdAt": "2026-12-18T02:00:00.000Z",
  "updatedAt": "2026-12-18T02:00:00.000Z"
}
```

- `priority` ∈ `LOW | MEDIUM | HIGH`; `status` ∈ `PLANNED | PURCHASED | CANCELLED`.
- `event` is `{ id, title }` or `null`; `savingsGoal` is `{ id, name }` or `null` — both must be owned by the caller and active.

| Method & path                                                                                                                                                | Description                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /shopping-items?status=&priority=&eventId=&savingsGoalId=&from=&to=&search=&sort=planned_asc\|priority_desc\|price_desc&page=&pageSize=`              | `{ data: ShoppingItem[], meta, summary: { plannedEstimatedTotal, overdueCount, purchasedActualThisMonth } }`. `from`/`to` filter `plannedPurchaseDate`; overdue = `PLANNED` with a date before today. `plannedEstimatedTotal` sums estimated prices of `PLANNED` items matching the filters.                                                                                                                                                                                                                           |
| `POST /shopping-items`                                                                                                                                       | Body `{ name, url?, estimatedPrice?, plannedPurchaseDate?, priority?, eventId?, savingsGoalId?, notes? }` → `201 ShoppingItem`. `eventId` / `savingsGoalId` must exist, be owned and active (`422 VALIDATION_ERROR` with the offending `path` otherwise).                                                                                                                                                                                                                                                              |
| `GET /shopping-items/:id`                                                                                                                                    | `200 ShoppingItem`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `PATCH /shopping-items/:id`                                                                                                                                  | While `PLANNED`: `{ name?, url?, estimatedPrice?, plannedPurchaseDate?, priority?, eventId?, savingsGoalId?, notes?, status? (PLANNED↔CANCELLED) }`. While `PURCHASED`: `{ name?, url?, estimatedPrice?, notes?, savingsGoalId?, actualPrice? }`; an `actualPrice` change updates the linked transaction in the same database transaction (subject to the refund cap). While `CANCELLED`: may reopen to `PLANNED` or edit planning fields. → `200 ShoppingItem`.                                                       |
| `DELETE /shopping-items/:id`                                                                                                                                 | Soft delete only for `PLANNED` or `CANCELLED` items (`204`); a `PURCHASED` item returns `409 SHOPPING_ITEM_ALREADY_PURCHASED` (revert the purchase first).                                                                                                                                                                                                                                                                                                                                                            |
| `POST /shopping-items/:id/mark-purchased`                                                                                                                    | Body `{ actualPrice, accountId, categoryId, purchaseDate }` (all required; the web form prefills `purchaseDate` with today in the user's timezone) → `200 { item: ShoppingItem, transaction: TransactionDetail }`.                                                                                                                                                                                                                                                                                                 |
| `POST /shopping-items/:id/revert-purchase`                                                                                                                   | → `200 { item: ShoppingItem }` reset to `PLANNED` (`actualPrice`, `transactionId`, `purchasedAt` cleared). Returns `409 SHOPPING_ITEM_NOT_PURCHASED` when the item is not `PURCHASED`, and `409 SHOPPING_ITEM_HAS_REFUNDS` when the linked expense has active refunds.                                                                                                                                                                                                                                              |

**Mark purchased atomic rules**

- Locks the shopping item row. If `status = PURCHASED` or `transactionId` is set → `409 SHOPPING_ITEM_ALREADY_PURCHASED` (nothing is created). Only `PLANNED` items may be purchased; a `CANCELLED` item → `409 SHOPPING_ITEM_NOT_PLANNED`.
- `actualPrice > 0`; the account must be owned and active; the category must be owned, active and of kind `EXPENSE`; `purchaseDate` must be a valid date.
- Creates an `EXPENSE` transaction: `accountId`, `categoryId`, `amount = actualPrice`, `transactionDate = purchaseDate`, `description = item.name` (truncated to 200 chars).
- If `item.eventId` is set (and the event is active), creates one `EventExpense` line `{ eventId, title = item.name, categoryId, plannedAmount = estimatedPrice ?? "0.00", transactionId, sortOrder = next sortOrder }`, linked to the new transaction.
- Updates the item to `status = PURCHASED`, `actualPrice`, `transactionId`, `purchasedAt = now()`; writes activity `shopping.purchased`; evaluates budget notifications. All in one database transaction.
- **Revert:** if the linked transaction has active refunds → `409 SHOPPING_ITEM_HAS_REFUNDS`. Otherwise soft-delete the transaction, delete the event line created for it (if any), reset the item, and write activity. If the linked transaction was already soft-deleted, still reset the item (defensive).
- Editing a purchased item's `actualPrice` to a value below the already-refunded amount → `409 EXPENSE_HAS_REFUNDS` with `details.refundedAmount`.

---

## 11. Recurring Transactions

Templates that the hourly scheduler materialises into ordinary ledger transactions.

### DTO

```json
{
  "id": "uuid",
  "type": "INCOME",
  "amount": "30000000.00",
  "currency": "VND",
  "category": { "id": "uuid", "name": "Salary", "kind": "INCOME" },
  "account": { "id": "uuid", "name": "Vietcombank", "type": "BANK" },
  "description": "Monthly salary",
  "notes": null,
  "frequency": "MONTHLY",
  "interval": 1,
  "startDate": "2027-01-31",
  "endDate": null,
  "nextOccurrenceDate": "2027-01-31",
  "isActive": true,
  "createdAt": "2026-12-18T02:00:00.000Z",
  "updatedAt": "2026-12-18T02:00:00.000Z"
}
```

`frequency` ∈ `DAILY | WEEKLY | MONTHLY | YEARLY`; `interval` 1..12.

| Method & path                                                           | Description                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ----------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /recurring-transactions?includeInactive=true&type=`                | `{ data: RecurringRule[] }` ordered active first, next date ascending.                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `POST /recurring-transactions`                                          | Body `{ type, amount, categoryId, accountId, description, notes?, frequency, interval, startDate, endDate? }` → `201 RecurringRule`. `type` ∈ `INCOME \| EXPENSE`; category kind matches; account owned and active; `interval` 1..12; `startDate` ≥ today (user's local date); `endDate` ≥ `startDate`; `nextOccurrenceDate = startDate`. Creation does not generate immediately. An occurrence dated today is generated by the next scheduler run (within the hour). |
| `GET /recurring-transactions/:id`                                       | `200 RecurringRule` + `occurrencesCount`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `PATCH /recurring-transactions/:id`                                     | `{ amount?, categoryId?, accountId?, description?, notes?, endDate? }` — already-generated occurrences are never rewritten; `endDate` must be ≥ today (and ≥ `startDate`); if the new `endDate` falls before `nextOccurrenceDate`, the rule becomes inactive and `resume` returns `409 RECURRING_ENDED`. Schedule fields `{ frequency?, interval?, startDate? }` are accepted only while zero occurrences exist (`422 RECURRING_RULE_LOCKED` otherwise). `type` is immutable. → `200`.                      |
| `DELETE /recurring-transactions/:id`                                    | Soft delete → `204`; future generation stops; history remains.                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `POST /recurring-transactions/:id/pause`                                | `200 RecurringRule` (`isActive = false`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `POST /recurring-transactions/:id/resume`                               | `200`; if inactive because `nextOccurrenceDate > endDate` → `409 RECURRING_ENDED`; else advances `nextOccurrenceDate` to the first scheduled date ≥ today (skipping the paused period) and sets active.                                                                                                                                                                                                                                                                                                         |
| `GET /recurring-transactions/:id/occurrences?page=&pageSize=`           | Paginated `{ occurrenceDate, transactionId, generatedAt, transactionSummary }` newest first.                                                                                                                                                                                                                                                                                                                                                                                                                    |

- Schedule generation is idempotent (unique `(ruleId, occurrenceDate)`); the scheduler runs hourly; a generated transaction is an ordinary ledger record.
- Month-end rules: a rule starting on the 31st generates on the last day of shorter months and returns to the 31st afterwards.

---

## 12. Dashboard

### `GET /dashboard?year=2026&month=12`

`year` and `month` are required. All figures are computed live from the user's ledger using the same calculation services as reports and budgets. There is no grouping selector: every figure covers the caller's own data.

```json
{
  "period": { "year": 2026, "month": 12 },
  "currency": "VND",
  "generatedAt": "2026-12-18T09:00:00.000Z",
  "kpis": {
    "income": "30000000.00",
    "grossExpenses": "12000000.00",
    "refunds": "2000000.00",
    "netExpenses": "10000000.00",
    "netCashFlow": "20000000.00",
    "actualSavings": "20000000.00",
    "savingsGoalBalance": "10000000.00",
    "budget": {
      "planned": "10000000.00",
      "actual": "7100000.00",
      "remaining": "2900000.00",
      "utilizationPercent": "71.0",
      "status": "OK"
    },
    "safeToSpend": {
      "amount": "2900000.00",
      "inputs": {
        "remainingBudget": "2900000.00",
        "liquidBalances": "70000000.00",
        "plannedOutflowsRemainingThisMonth": "2000000.00"
      }
    },
    "annualSavings": {
      "year": 2026,
      "actualSavings": "120000000.00",
      "target": "150000000.00",
      "progressPercent": "80.0",
      "projectedYearEndSavings": "150000000.00",
      "projectedAttainmentPercent": "100.0"
    }
  },
  "incomeVsExpenses": [
    { "month": 1, "income": "30000000.00", "netExpenses": "18000000.00" }
  ],
  "spendingByCategory": [
    {
      "category": { "id": "uuid", "name": "Food", "icon": "utensils", "color": "#F59E0B" },
      "netAmount": "5500000.00",
      "sharePercent": "55.0"
    },
    {
      "category": { "id": "uuid", "name": "Utilities", "icon": "plug", "color": "#A78BFA" },
      "netAmount": "2500000.00",
      "sharePercent": "25.0"
    },
    {
      "category": { "id": "uuid", "name": "Transportation", "icon": "bus", "color": "#4F7DF3" },
      "netAmount": "2000000.00",
      "sharePercent": "20.0"
    }
  ],
  "netRefundCategories": [],
  "budgets": [
    {
      "id": "uuid",
      "planned": "10000000.00",
      "actual": "7100000.00",
      "remaining": "2900000.00",
      "utilizationPercent": "71.0",
      "status": "OK"
    }
  ],
  "upcomingEvents": [],
  "upcomingShopping": [],
  "alerts": [
    {
      "id": "budget:uuid:uuid:2026-12:80",
      "type": "BUDGET_NEAR_LIMIT",
      "severity": "WARNING",
      "title": "Transportation at 80%",
      "message": "1,600,000 ₫ of 2,000,000 ₫ used.",
      "linkPath": "/budgets?year=2026&month=12"
    }
  ],
  "recentActivity": []
}
```

**Field definitions**

- `kpis.*`: product formulas F2–F4, F7, F12, F13. `savingsGoalBalance` = Σ current balances of the user's non-deleted savings goals with status `ACTIVE`, `ACHIEVED` or `PAUSED` (cancelled goals excluded).
- `kpis.budget`: aggregated comparison across the user's budget for the selected month; `null` if no budget exists. `remaining` may be negative when over budget; `utilizationPercent` stays > 100.
- `kpis.safeToSpend`: **non-null only when the selected year/month is the current month in the user's timezone**, otherwise `null`. Formula F14: `max(0, min(remainingBudget, liquidBalances − plannedOutflowsRemainingThisMonth))`; if `budget` is null, `min` is skipped and the cash term is used. `liquidBalances` = balances of non-archived non-`SAVINGS` accounts. `plannedOutflowsRemainingThisMonth` = Σ `estimatedPrice` of `PLANNED` shopping items with `plannedPurchaseDate` from today through month end + Σ unlinked planned cost lines (`transactionId IS NULL`) of active events (`PLANNED`, `CONFIRMED`, `IN_PROGRESS`) starting from today through month end. If `remainingBudget` is negative, `safeToSpend` is `"0.00"`.
- `incomeVsExpenses`: exactly 12 entries (months 1–12) of the selected year; months without activity are zero.
- `spendingByCategory`: positive net-expense categories for the selected month, sorted by `netAmount` desc; `sharePercent = netAmount / Σ positive net amounts × 100` (1 decimal). Categories with a negative net amount are returned in `netRefundCategories` (`{ category, netAmount }`) and excluded from the donut/share denominator. Zero-net categories are omitted.
- `budgets`: the budget for the month, as a one-element array (or empty), ordered by `utilizationPercent` desc (reserved for future multi-budget months).
- `upcomingEvents`: next 5 non-deleted, non-cancelled, non-completed events with `endAt ≥ now`, ordered by `startAt`. Recurring annual holidays are user-created events only.
- `upcomingShopping`: next 5 `PLANNED` items, ordered by `plannedPurchaseDate` ascending (nulls last), `priority` desc, then `createdAt`.
- `recentActivity`: the 10 most recent activity entries in the same shape as `GET /activity` (Section 17).
- `alerts` (computed live, never persisted):
  - `BUDGET_OVER` / `BUDGET_NEAR_LIMIT`: current-month budget items with status `OVER` / `WARNING`. Severity DANGER / WARNING.
  - `SAVINGS_BEHIND_PACE`: current year, annual target > 0, at least one full calendar month of the year has elapsed, and `actualSavingsYTD < target × elapsedDays / daysInYear`. Severity WARNING.
  - `GOAL_DEADLINE_NEAR`: active `AMOUNT` annual goals with deadline within 7 days and progress < 100%. Severity WARNING.
  - `EVENT_SOON`: active events starting within 7 days (severity INFO).
  - `SHOPPING_OVERDUE`: `PLANNED` items with `plannedPurchaseDate < today` (one alert per item, severity WARNING).
  - `NEGATIVE_ACCOUNT_BALANCE`: any non-archived non-`SAVINGS` account with balance < 0 (severity WARNING).
  - Alert IDs are deterministic (`type:entityId[:period][:threshold]`), enabling stable React keys.
- `annualSavings`: for the selected year. `projectedYearEndSavings` / `projectedAttainmentPercent` use the default 12-month Forecast assumptions when a projection is available: past year → actual full-year savings; current year → actual YTD + projected remaining months if the horizon reaches December; next calendar year → full 12 projected months when the horizon covers it; otherwise `null`. `annualSavings` is still returned when target = 0 with `progressPercent: null`.

Other months/years: all month-based KPIs use the selected month; `safeToSpend` is `null`; alerts still describe the current month/year ("now" alerts), while event and shopping alerts are relative to now.

---

## 13. Reports and Exports

> JSON examples in this section abbreviate long arrays (for example, `monthly` and `categories`) for readability. Actual responses always contain the full arrays described beneath each example.

### 13.1 Monthly report

`GET /reports/monthly?year=2026&month=12`

```json
{
  "period": { "year": 2026, "month": 12, "from": "2026-12-01", "to": "2026-12-31" },
  "currency": "VND",
  "summary": {
    "income": "30000000.00",
    "grossExpenses": "12000000.00",
    "refunds": "2000000.00",
    "netExpenses": "10000000.00",
    "netCashFlow": "20000000.00",
    "actualSavings": "20000000.00",
    "plannedSavings": "10000000.00",
    "savingsVariance": "10000000.00",
    "transactionCount": 7
  },
  "unbudgetedNetExpenses": "2900000.00",
  "budgetTotals": {
    "planned": "10000000.00",
    "actual": "7100000.00",
    "remaining": "2900000.00",
    "utilizationPercent": "71.0",
    "status": "OK"
  },
  "budgets": [
    {
      "id": "uuid",
      "planned": "10000000.00",
      "actual": "7100000.00",
      "remaining": "2900000.00",
      "utilizationPercent": "71.0",
      "status": "OK"
    }
  ],
  "categories": [
    {
      "category": { "id": "uuid", "name": "Food", "icon": "utensils", "color": "#F59E0B" },
      "grossExpenses": "6500000.00",
      "refunds": "1000000.00",
      "netExpenses": "5500000.00",
      "sharePercent": "55.0"
    },
    {
      "category": { "id": "uuid", "name": "Utilities", "icon": "plug", "color": "#A78BFA" },
      "grossExpenses": "3500000.00",
      "refunds": "1000000.00",
      "netExpenses": "2500000.00",
      "sharePercent": "25.0"
    },
    {
      "category": { "id": "uuid", "name": "Transportation", "icon": "bus", "color": "#4F7DF3" },
      "grossExpenses": "2000000.00",
      "refunds": "0.00",
      "netExpenses": "2000000.00",
      "sharePercent": "20.0"
    }
  ]
}
```

- `plannedSavings` = planned allocation for the month (from the user's `AMOUNT` annual goals, or the stored monthly plan when present). `savingsVariance = actualSavings − plannedSavings`.
- `budgets`: the month's budget as a one-element array (same shape as the Dashboard `budgets` row), ordered by `utilizationPercent` desc. `budgetTotals` is the same values or `null` when `budgets` is empty.
- `unbudgetedNetExpenses` = net expenses in the month for expense categories not covered by the budget.
- `categories`: all expense categories with non-zero gross, refund or net activity, sorted by `netExpenses` desc; negative net values are allowed (net-refund categories).
- `sharePercent = netExpenses / Σ positive netExpenses × 100` for rows with `netExpenses > 0`; `null` for negative rows and when the positive total is 0.

### 13.2 Annual report

`GET /reports/annual?year=2026`

```json
{
  "period": { "year": 2026, "from": "2026-01-01", "to": "2026-12-31" },
  "currency": "VND",
  "summary": {
    "income": "360000000.00",
    "grossExpenses": "250000000.00",
    "refunds": "10000000.00",
    "netExpenses": "240000000.00",
    "netCashFlow": "120000000.00",
    "actualSavings": "120000000.00",
    "plannedSavings": "120000000.00",
    "savingsVariance": "0.00",
    "annualSavingsTarget": "150000000.00",
    "annualSavingsProgressPercent": "80.0",
    "targetVariance": "-30000000.00",
    "transactionCount": 86
  },
  "monthly": [
    {
      "month": 1,
      "income": "30000000.00",
      "grossExpenses": "20000000.00",
      "refunds": "0.00",
      "netExpenses": "20000000.00",
      "netCashFlow": "10000000.00",
      "actualSavings": "10000000.00",
      "plannedSavings": "10000000.00",
      "budgetPlanned": "18000000.00",
      "budgetActual": "15000000.00"
    }
  ],
  "categories": [],
  "unbudgetedNetExpenses": "60000000.00",
  "bestMonth": { "month": 3, "netCashFlow": "25000000.00" },
  "worstMonth": { "month": 8, "netCashFlow": "-4000000.00" },
  "annualGoals": [],
  "savingsGoals": []
}
```

- `monthly`: always 12 entries (Jan–Dec), zero-filled. For the current year, months after the current month show zero actuals (projections belong to Forecast). `budgetPlanned` / `budgetActual` come from the budget for that month; both `"0.00"` if none.
- `annualSavingsTarget` = sum of `AMOUNT` annual goals for the year; `annualSavingsProgressPercent` = YTD actuals through today for the current year, full year for past years, 0.0 when target > 0 for future years, `null` when target = 0. `targetVariance = actualSavings − annualSavingsTarget`; `null` when target is 0.
- `bestMonth` / `worstMonth`: among months with any ledger activity (`income + grossExpenses + refunds > 0`), max/min `netCashFlow`; ties → earliest month; `null` if the year has no activity.
- `annualGoals`: AnnualGoal DTOs for `planYear = year` (all statuses). `savingsGoals`: all non-deleted savings goals of the user (all statuses, including `CANCELLED`).
- `categories`: same rules as the monthly report over the annual range.

### 13.3 Exports

| Endpoint                      | Query                             | Response    |
| ----------------------------- | --------------------------------- | ----------- |
| `GET /reports/monthly/export` | `year, month, format=xlsx\|pdf`   | File stream |
| `GET /reports/annual/export`  | `year, format=xlsx\|pdf`          | File stream |

- Requires authentication only; there are no anonymous or public export links.
- `200` with `Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet` or `application/pdf`, `Content-Disposition: attachment; filename="finmate-monthly-2026-12.xlsx"` (monthly) or `filename="finmate-annual-2026.pdf"` (annual), and `Cache-Control: no-store`.
- Exports call the same report service. XLSX sheets: Summary, Monthly Performance, Budget Comparison, Categories, Goals. PDF includes title, period, currency, generated timestamp, KPI summary, tables of monthly performance/budgets/categories/goals, page numbers, and Vietnamese-capable Noto Sans fonts.
- Errors before streaming return the JSON error envelope (invalid query, `422 VALIDATION_ERROR`). Once streaming starts, failures terminate the response (the client shows "download failed").

---

## 14. Financial Forecast

### `POST /forecast/simulate`

Computes a cash-flow projection for the next 1–24 calendar months. No database writes occur. Request:

```json
{
  "horizonMonths": 12,
  "baselineMode": "TRAILING_3_MONTHS",
  "openingLiquidBalance": null,
  "includePlannedShopping": true,
  "includePlannedEvents": true,
  "safetyBuffer": "0.00",
  "adjustments": [
    {
      "label": "Buy laptop",
      "direction": "EXPENSE",
      "amount": "20000000.00",
      "startMonth": "2027-01",
      "endMonth": "2027-01"
    }
  ]
}
```

**Validation**

- `horizonMonths`: integer 1..24 (default 12).
- Horizon starts on the first day of **next calendar month** in the user's timezone; `startMonth` must be within the horizon. `endMonth` is optional; when present, `startMonth ≤ endMonth`, both within the horizon. Same-month start/end = one-time adjustment; otherwise monthly over the inclusive range. `direction` ∈ `INCOME | EXPENSE`; `amount > 0`; `label` 1..80 chars; at most 20 adjustments.
- `baselineMode`: `TRAILING_3_MONTHS` (default) or `CUSTOM`. For `CUSTOM`, provide `customMonthlyIncome` and `customMonthlyExpenses` (non-negative money strings). `TRAILING_3_MONTHS` must not include the custom fields.
- `openingLiquidBalance`: optional signed money string; if omitted/null, derived from the user's current liquid balances (non-archived non-`SAVINGS` accounts).
- `safetyBuffer`: optional ≥ 0, default `"0.00"`. It never changes balances; it only drives `BUFFER_BREACH` warnings.
- `includePlannedShopping`, `includePlannedEvents` default `true`.

**Response**

```json
{
  "currency": "VND",
  "horizon": {
    "startMonth": "2027-01",
    "horizonMonths": 12,
    "startDate": "2027-01-01",
    "endDate": "2027-12-31"
  },
  "assumptions": {
    "baselineMode": "TRAILING_3_MONTHS",
    "trailingMonths": ["2026-09", "2026-10", "2026-11"],
    "monthlyIncome": "30000000.00",
    "monthlyExpenses": "19000000.00",
    "openingLiquidBalance": "50000000.00",
    "openingLiquidBalanceSource": "DERIVED_CURRENT",
    "includePlannedShopping": true,
    "includePlannedEvents": true,
    "safetyBuffer": "0.00"
  },
  "months": [
    {
      "month": "2027-01",
      "openingLiquidBalance": "50000000.00",
      "baselineIncome": "30000000.00",
      "baselineExpenses": "19000000.00",
      "plannedShopping": "0.00",
      "plannedEvents": "0.00",
      "adjustmentIncome": "0.00",
      "adjustmentExpenses": "20000000.00",
      "totalIncome": "30000000.00",
      "totalExpenses": "39000000.00",
      "netCashFlow": "-9000000.00",
      "closingLiquidBalance": "41000000.00",
      "negativeCashFlow": true
    }
  ],
  "totals": {
    "income": "360000000.00",
    "expenses": "256000000.00",
    "netCashFlow": "104000000.00",
    "plannedShopping": "3000000.00",
    "plannedEvents": "5000000.00",
    "adjustmentIncome": "0.00",
    "adjustmentExpenses": "20000000.00",
    "endingLiquidBalance": "154000000.00",
    "minimumLiquidBalance": "41000000.00",
    "negativeCashFlowMonths": ["2027-01"]
  },
  "annualAssessment": [
    {
      "year": 2027,
      "annualSavingsTarget": "120000000.00",
      "projectedAnnualSavings": "104000000.00",
      "attainmentPercent": "86.7",
      "variance": "-16000000.00",
      "complete": true
    }
  ],
  "unscheduledShoppingTotal": "0.00",
  "warnings": [
    {
      "code": "NEGATIVE_CASH_FLOW",
      "month": "2027-01",
      "message": "Projected expenses exceed income."
    }
  ]
}
```

**Computation rules**

- **Trailing baseline:** for each of the 3 complete calendar months before the horizon, compute income and net expenses (F2); monthly baseline income/expenses = arithmetic mean rounded HALF_UP to 2 decimals. Fewer than 3 months of history → mean over the available months; no history → 0. `trailingMonths` lists the months actually used (may be empty). With `CUSTOM`, `trailingMonths: []`.
- **Monthly flows:**
  - `baselineIncome` / `baselineExpenses` = baseline for every month.
  - `plannedShopping` (if enabled) = Σ `estimatedPrice` of `PLANNED` items with `plannedPurchaseDate` inside the month (null prices count as 0). `unscheduledShoppingTotal` = Σ estimated price of `PLANNED` items with a null or past-due date (not projected).
  - `plannedEvents` (if enabled) = for active events (`PLANNED`, `CONFIRMED`, `IN_PROGRESS`) starting inside the month, Σ `plannedAmount` of their cost lines with `transactionId IS NULL`. Linked lines (actuals) are not added again.
  - `adjustmentIncome` / `adjustmentExpenses` = Σ matching adjustments covering the month.
  - `totalIncome = baselineIncome + adjustmentIncome`; `totalExpenses = baselineExpenses + plannedShopping + plannedEvents + adjustmentExpenses`.
  - `openingLiquidBalance` of month 1 = provided/derived opening; `netCashFlow = totalIncome − totalExpenses`; `closingLiquidBalance = opening + netCashFlow`; each following month opens at the prior closing (F15).
- **Annual assessment:** for each calendar year containing at least one horizon month, in ascending order:
  - `annualSavingsTarget` = the user's annual savings target for that year.
  - `projectedAnnualSavings`: current year → actual savings Jan 1 → today + projected net cash flow of remaining horizon months in that year (`complete = true` only if the horizon covers through December; otherwise returned with `complete: false`); future year → Σ projected net cash flow of horizon months in that year (`complete = true` only when all 12 months are covered). Past years are never returned.
  - `attainmentPercent = projectedAnnualSavings / annualSavingsTarget × 100` (`null` when target = 0); `variance = projectedAnnualSavings − annualSavingsTarget`.
- **Warnings:** per month, in chronological order: `NEGATIVE_CASH_FLOW` (net cash flow < 0), `NEGATIVE_BALANCE` (closing balance < 0), `BUFFER_BREACH` (closing balance < safetyBuffer, only when safetyBuffer > 0). One warning per code per month.
- **Side effects:** none. Calling this endpoint never creates or modifies a database row.
- Errors: `422 VALIDATION_ERROR` (month outside horizon, invalid baseline fields, negative buffer, > 20 adjustments, etc.).

---

## 15. FinMate Assistant

> **Status:** Sections 15.1–15.12 are the contract for **Increment 7** (not implemented yet). Section 15.13 (event drafts, D20) is the contract for **Increment 16** (not implemented yet). The current web build ships a local, client-only Quick Capture demo on the dashboard that never calls these endpoints.

### 15.1 Overview

FinMate Assistant turns a short free-form note — typed or dictated in Vietnamese or English — into **draft** transactions (or, in event mode, a **draft** event) that the user reviews, edits if needed, and confirms. The assistant never writes to the ledger or calendar directly: parsed items are stored as an `AgentCapture` with `PENDING` draft items (event requests as an `AgentEventDraft`), and transactions/events are created only by an explicit confirm request. Event drafts are documented in Section 15.13.

```text
 text / transcript ──► POST /assistant/captures ──► AgentCapture (PENDING) + AgentDraftItem[]
                                                         │  PATCH / DELETE items  (review & edit)
                                                         ▼
                                              POST /assistant/captures/:id/confirm
                                                         │
                                                         ▼
                                   Transaction[] (atomic) + AgentCapture (CONFIRMED)
```

- **Extraction is provider-agnostic.** A deterministic local rules parser ("rules") is always available and is the default. An optional LLM provider (`AGENT_PROVIDER` ≠ `rules`) may be configured server-side. An LLM response is only ever converted into draft items or event-draft fields; it has no tools and no database access, and it never computes Vietnamese holiday/lunar dates (those resolve from the built-in catalog, Section 9.4).
- **Fallback.** If the configured LLM provider fails, times out or returns unparseable output, the server re-parses the same text with the local rules parser, sets `provider: "rules"`, `fallbackUsed: true`, `model: null`. If both paths fail → `503 AGENT_UNAVAILABLE` and no capture is stored.
- **No direct write.** Confirm is the only endpoint that creates ledger rows, and it re-validates every item deterministically on the server (ownership, active account, category kind, amount, date). Draft fields are never trusted merely because they were stored earlier.
- **Language.** Parsing supports Vietnamese and English money phrasing (`45k`, `45 nghìn`, `45.000đ`, `1tr2`, `1,5 triệu`, `20$` → rejected as non-VND with a warning, see below). Amounts are always VND.
- **Currency.** Only `VND`; a foreign-currency mention does not produce a draft amount (that item is flagged `needsReview` and a warning is attached).

### 15.2 DTOs

**AgentCapture**

```json
{
  "id": "uuid",
  "status": "PENDING",
  "inputType": "TEXT",
  "text": "sáng nay ăn phở 45k, cà phê 30 nghìn, chiều grab 52k",
  "provider": "rules",
  "fallbackUsed": false,
  "model": null,
  "message": null,
  "createdAt": "2026-12-18T01:30:00.000Z",
  "updatedAt": "2026-12-18T01:30:00.000Z",
  "expiresAt": "2026-12-19T01:30:00.000Z",
  "confirmedAt": null,
  "discardedAt": null,
  "drafts": [
    {
      "id": "uuid",
      "position": 0,
      "type": "EXPENSE",
      "amount": "45000.00",
      "transactionDate": "2026-12-18",
      "description": "Ăn phở",
      "categoryId": "uuid",
      "categoryNameSuggestion": "Food",
      "accountId": "uuid",
      "accountNameSuggestion": "Tiền mặt",
      "confidence": 0.92,
      "needsReview": false,
      "warnings": [],
      "createdTransactionId": null
    },
    {
      "id": "uuid",
      "position": 1,
      "type": "EXPENSE",
      "amount": "30000.00",
      "transactionDate": "2026-12-18",
      "description": "Cà phê",
      "categoryId": "uuid",
      "categoryNameSuggestion": "Food",
      "accountId": "uuid",
      "accountNameSuggestion": "Tiền mặt",
      "confidence": 0.9,
      "needsReview": false,
      "warnings": [],
      "createdTransactionId": null
    },
    {
      "id": "uuid",
      "position": 2,
      "type": "EXPENSE",
      "amount": "52000.00",
      "transactionDate": "2026-12-18",
      "description": "Grab",
      "categoryId": "uuid",
      "categoryNameSuggestion": "Transportation",
      "accountId": null,
      "accountNameSuggestion": null,
      "confidence": 0.78,
      "needsReview": true,
      "warnings": ["ACCOUNT_UNRESOLVED"],
      "createdTransactionId": null
    }
  ]
}
```

**AgentDraftItem**

| Field                    | Type              | Notes                                                                                                                               |
| ------------------------ | ----------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `id`                     | uuid              | Draft item id (stable across edits).                                                                                                |
| `position`               | integer           | 0-based order within the capture; contiguous and re-numbered after a deletion.                                                      |
| `type`                   | `INCOME \| EXPENSE` | Defaults to `EXPENSE` unless income wording is detected ("lương", "thưởng", "nhận", "salary").                                     |
| `amount`                 | money string      | Positive `VND` value with 2 decimals; `null` is never stored — an unparseable amount produces a `needsReview` item? No: see below.   |
| `transactionDate`        | date `YYYY-MM-DD` | Resolved from relative phrases ("sáng nay", "hôm qua") in the user's timezone; defaults to today at capture time.                   |
| `description`            | string \| null    | 1–200 chars when present; fallback at confirm is the category name.                                                                 |
| `categoryId`             | uuid \| null      | Resolved against the caller's active categories; `null` means "needs the user's choice".                                            |
| `categoryNameSuggestion` | string \| null    | Parser suggestion even when unresolved (e.g. `"Food"`, `"Transportation"`); informational, never sent to the ledger.                |
| `accountId`              | uuid \| null      | Resolved against the caller's active accounts; `null` means "needs the user's choice".                                              |
| `accountNameSuggestion`  | string \| null    | Parser suggestion (e.g. `"Tiền mặt"`) when it could not be mapped to an owned account.                                              |
| `confidence`             | number 0..1       | Parser confidence, 2 decimals max.                                                                                                  |
| `needsReview`            | boolean           | `true` when `categoryId` or `accountId` is `null`, `confidence < 0.75`, or `warnings` is non-empty.                                  |
| `warnings`               | string[]          | Non-fatal parsing notes: `AMOUNT_ASSUMED`, `DATE_ASSUMED`, `CURRENCY_UNSUPPORTED`, `CATEGORY_UNRESOLVED`, `ACCOUNT_UNRESOLVED`, `LOW_CONFIDENCE`, `TRUNCATED`. |
| `createdTransactionId`   | uuid \| null      | Set only when the capture is confirmed.                                                                                             |

- `amount` is always present on a stored draft. A mention with no recognizable positive amount (for example "mua sách giá 20 đô") is dropped from `drafts` and reported through `capture.message`; the parser never invents an amount.
- **Resolution at parse time:** the server matches suggestions against the caller's own active categories (by normalized name and a small keyword map: "phở", "cơm", "cà phê" → Food; "grab", "xăng", "taxi" → Transportation; …) and chooses a default account only when the parser identifies one unambiguously (explicit name like "tiền mặt"/"Vietcombank") or when the caller has exactly one active non-`SAVINGS` account. Otherwise the id stays `null` and `needsReview: true`.
- `capture.message`: `null` normally. Non-null (Vietnamese user-facing sentence) when the capture has `drafts: []` to clarify why nothing was created, or when parsing had to drop or truncate items (for example `"Mình không tìm thấy khoản chi nào trong nội dung này. Bạn thử nhập lại, ví dụ: 'ăn phở 45k'."`). Zero drafts is still a successful `201`.
- `confirmedAt`, `discardedAt` are ISO timestamps in the respective terminal states, otherwise `null`.

### 15.3 Create capture

`POST /assistant/captures` (auth)

```json
{
  "text": "sáng nay ăn phở 45k, cà phê 30 nghìn, chiều grab 52k",
  "inputType": "TEXT"
}
```

- `text`: required, string; leading/trailing whitespace is trimmed, then length must be **1–2000** characters (code points). Control characters are stripped; newlines are allowed and treated as item separators.
- `inputType`: optional, `TEXT` (default) or `VOICE` (used when the text came from speech recognition). It only labels the capture for display.
- At most **20** draft items are stored per capture; additional detected items are dropped and `message` carries a notice.
- `transactionDate` resolution uses "now" in the user's timezone at creation time.
- Persists the capture and all draft items in one transaction.
- Rate-limited: **20 captures/min** and **300/day** per user (`429 RATE_LIMITED`).

Response `201 AgentCapture` (same shape as 15.2, with `status: "PENDING"` and `expiresAt = createdAt + capture TTL`, default 24 hours).

Errors: `422 VALIDATION_ERROR` (missing/empty/too-long `text`, invalid `inputType`), `503 AGENT_UNAVAILABLE` (configured provider failed and the local parser also could not run), `429 RATE_LIMITED`.

### 15.4 List captures

`GET /assistant/captures?status=&page=&pageSize=`

- `status?` ∈ `PENDING | CONFIRMED | DISCARDED | EXPIRED`; omitted returns all statuses.
- Newest first (`createdAt` desc, `id` desc); standard pagination `page=1`, `pageSize=20` (max 100).
- **AgentCaptureSummary** = the `AgentCapture` fields without `drafts`, plus `draftsCount` (integer) and `transactionsCount` (integer, number of drafts bound to a created transaction). `text` is included (the list is the user's own history).

```json
{
  "data": [
    {
      "id": "uuid",
      "status": "PENDING",
      "inputType": "TEXT",
      "text": "sáng nay ăn phở 45k, cà phê 30 nghìn, chiều grab 52k",
      "provider": "rules",
      "fallbackUsed": false,
      "model": null,
      "message": null,
      "draftsCount": 3,
      "transactionsCount": 0,
      "createdAt": "2026-12-18T01:30:00.000Z",
      "updatedAt": "2026-12-18T01:30:00.000Z",
      "expiresAt": "2026-12-19T01:30:00.000Z",
      "confirmedAt": null,
      "discardedAt": null
    }
  ],
  "meta": { "page": 1, "pageSize": 20, "total": 1, "totalPages": 1 }
}
```

### 15.5 Get capture

`GET /assistant/captures/:id` → `200 AgentCapture`. Another user's id or an unknown id → `404 NOT_FOUND`.

### 15.6 Edit a draft item

`PATCH /assistant/captures/:id/items/:itemId`

```json
{
  "type": "EXPENSE",
  "amount": "52000.00",
  "transactionDate": "2026-12-18",
  "description": "Grab đi làm",
  "categoryId": "uuid",
  "accountId": "uuid"
}
```

- All body fields are optional; at least one must be present. Editable: `type`, `amount`, `transactionDate`, `description`, `categoryId`, `accountId`.
- `categoryId` and `accountId` are nullable: sending `null` clears the binding (item becomes `needsReview: true` again with `CATEGORY_UNRESOLVED` / `ACCOUNT_UNRESOLVED`). Omitting a field leaves it unchanged.
- Validation applies to the resulting item: `type` ∈ `INCOME | EXPENSE`; `amount > 0` money string; `transactionDate` valid date (same future limit as transactions: not more than 1 year ahead); `description` nullable, ≤ 200 chars (trimmed; empty string → `null`); `categoryId` if non-null must be the caller's, non-archived, and its kind must match the **resulting** `type` (`CATEGORY_KIND_MISMATCH`); `accountId` if non-null must be the caller's and non-archived (`ACCOUNT_ARCHIVED`). Failures → `422 VALIDATION_ERROR` with `details.issues: [{ path, code, message }]`, nothing saved.
- Server recomputes `needsReview` and `warnings` (resolved suggestions drop `CATEGORY_UNRESOLVED` / `ACCOUNT_UNRESOLVED`; `confidence` is unchanged).
- Only captures with `status = PENDING` are editable. Any other status — including a `PENDING` capture whose `expiresAt` has passed but which has not yet been swept — → `409 CAPTURE_NOT_PENDING` (an expired capture is marked `EXPIRED` on this read and is never editable).
- Returns `200 AgentCapture` (full capture, drafts ordered by `position`).
- Unknown capture or item, or another user's capture → `404 NOT_FOUND`.

### 15.7 Remove a draft item

`DELETE /assistant/captures/:id/items/:itemId`

- `204`; removes the draft from a `PENDING` capture and re-numbers `position` contiguously. Idempotent only in the sense that a second call returns `404 NOT_FOUND` (the item no longer exists).
- Non-`PENDING` capture → `409 CAPTURE_NOT_PENDING`.
- If the last item is removed, the capture remains `PENDING` with `drafts: []` (and `draftsCount: 0`); it can then either be confirmed — which returns `422 CAPTURE_EMPTY` — or discarded with `DELETE /assistant/captures/:id`.

### 15.8 Confirm capture

`POST /assistant/captures/:id/confirm` (no body)

Runs in a single database transaction:

1. Lock the capture row (`SELECT … FOR UPDATE`) scoped to the caller. Not found / another user → `404 NOT_FOUND`.
2. Require `status = PENDING` and `now < expiresAt`. Otherwise: if still `PENDING` with `now ≥ expiresAt`, set `EXPIRED` and commit, then return `409 CAPTURE_NOT_PENDING`. A capture already `CONFIRMED`, `DISCARDED` or `EXPIRED` → `409 CAPTURE_NOT_PENDING`.
3. Require at least one draft item, else `422 CAPTURE_EMPTY`.
4. Validate **every** item and collect all issues (nothing is written if any item is invalid):
   - `accountId` non-null, exists, owned and not archived → codes `ACCOUNT_REQUIRED`, `ACCOUNT_NOT_FOUND`, `ACCOUNT_ARCHIVED`;
   - `categoryId` non-null, exists, owned, not archived, kind matches the item's `type` → codes `CATEGORY_REQUIRED`, `CATEGORY_NOT_FOUND`, `CATEGORY_ARCHIVED`, `CATEGORY_KIND_MISMATCH`;
   - `amount > 0`; `type` ∈ `INCOME | EXPENSE`; `transactionDate` valid.
   - Any issue → rollback and `422 CAPTURE_ITEMS_INVALID`:

     ```json
     {
       "error": {
         "code": "CAPTURE_ITEMS_INVALID",
         "message": "Some draft items are not ready to confirm.",
         "details": {
           "issues": [
             { "itemId": "uuid", "position": 2, "field": "accountId", "code": "ACCOUNT_REQUIRED", "message": "Choose an account for this item." },
             { "itemId": "uuid", "position": 3, "field": "categoryId", "code": "CATEGORY_KIND_MISMATCH", "message": "Category must be an EXPENSE category." }
           ]
         },
         "requestId": "req_01J..."
       }
     }
     ```

5. For each draft item in `position` order, create an ordinary transaction: `{ type, amount, transactionDate, description: description?.trim() || category.name (truncated to 200), notes: null, accountId, categoryId }`. No special ledger type exists; budgets, Safe-to-Spend, reports and notifications treat these exactly like manually entered transactions. Overdrafts are allowed as usual (the capture response does not include per-transaction warnings; the created rows are normal transactions).
6. Set each draft's `createdTransactionId`, set capture `status = CONFIRMED`, `confirmedAt = now()`, `updatedAt = now()`; write one activity entry `assistant.confirmed` (Section 17) with `metadata: { captureId, transactionIds, itemCount }`; evaluate budget notifications for the created rows.
7. Commit and return `200`:

```json
{
  "capture": { "id": "uuid", "status": "CONFIRMED", "confirmedAt": "2026-12-18T01:35:00.000Z", "drafts": [] },
  "transactions": [
    { "id": "uuid", "type": "EXPENSE", "amount": "45000.00", "transactionCurrency": "VND", "transactionDate": "2026-12-18", "description": "Ăn phở" },
    { "id": "uuid", "type": "EXPENSE", "amount": "30000.00", "transactionDate": "2026-12-18", "description": "Cà phê" },
    { "id": "uuid", "type": "EXPENSE", "amount": "52000.00", "transactionDate": "2026-12-18", "description": "Grab đi làm" }
  ]
}
```

- `capture` is the full confirmed `AgentCapture` (all drafts kept for audit, `createdTransactionId` populated); `transactions` are full `TransactionDetail` objects in draft `position` order. (The snippets above shorten `capture.drafts` and the transaction objects for readability; actual responses contain the complete DTOs.)
- **Exactly once under concurrency:** the row lock serialises concurrent confirms. The second request sees `CONFIRMED` and receives `409 CAPTURE_NOT_PENDING`; exactly one set of transactions is ever created. Repeating the confirm after success also returns `409 CAPTURE_NOT_PENDING`.
- After confirmation a capture is immutable: item edits/deletes return `409 CAPTURE_NOT_PENDING`, and the capture cannot be discarded. Ledger changes (edit/delete a created transaction) are done through `/transactions` and never modify the capture.
- Errors: `404 NOT_FOUND`, `409 CAPTURE_NOT_PENDING`, `422 CAPTURE_EMPTY`, `422 CAPTURE_ITEMS_INVALID`, `429 RATE_LIMITED` (confirm is limited to 30/min).

### 15.9 Discard capture

`DELETE /assistant/captures/:id`

- `204`; a `PENDING` or `EXPIRED` capture becomes `DISCARDED` with `discardedAt = now()`. Soft status change only: the text and draft rows are retained for audit (subject to retention below) and are excluded from `PENDING` views. No transactions are created.
- Already `DISCARDED` → `204` (idempotent). `CONFIRMED` → `409 CAPTURE_NOT_PENDING` (confirmed captures cannot be discarded).
- Unknown id / another user → `404 NOT_FOUND`.

### 15.10 Optional speech-to-text endpoint

`POST /assistant/transcriptions` (auth, `multipart/form-data`)

| Part          | Type   | Rules                                                                                                     |
| ------------- | ------ | --------------------------------------------------------------------------------------------------------- |
| `audio`       | file   | Required. ≤ 5 MB. Allowed: WebM (`audio/webm`), MP4/M4A (`audio/mp4`, `audio/x-m4a`), WAV (`audio/wav`), OGG (`audio/ogg`). Content is verified by magic bytes, not by declared type. |

- Available only when `TRANSCRIPTION_PROVIDER` is configured (not `none`). Otherwise → `503 TRANSCRIPTION_DISABLED`.
- Returns `200`:

```json
{ "transcript": "sáng nay ăn phở 45k, cà phê 30 nghìn, chiều grab 52k", "provider": "openai" }
```

- `transcript` is plain text (≤ 2000 chars, trimmed; longer output is truncated to 2000 chars for the follow-up `POST /assistant/captures`).
- Errors: `422 VALIDATION_ERROR` (missing/empty `audio` part, zero-byte file), `413 ATTACHMENT_TOO_LARGE` (> 5 MB), `415 UNSUPPORTED_MEDIA_TYPE` (same media-type convention as `POST /attachments`), `503 TRANSCRIPTION_DISABLED`, `502 TRANSCRIPTION_FAILED` (provider error or timeout), `429 RATE_LIMITED` (10/min per user).
- **Audio is not stored.** The upload is streamed to the configured provider and discarded; it is never written to attachment storage. Temporary buffering is in-memory (or an ephemeral request buffer removed in a `finally` block).
- **Web default path:** the primary voice flow uses the browser Web Speech API. The client sends the recognized text directly to `POST /assistant/captures` with `{ "text": "…", "inputType": "VOICE" }`; no audio upload is involved. This endpoint exists as a fallback for browsers without Web Speech support.
- Transcription never creates a capture by itself; the client posts the returned `transcript` as `text` with `inputType: "VOICE"`.

### 15.11 Lifecycle and state rules

```text
                   confirm (all valid)            ┌───────────┐
              ┌───────────────────────────────────►│ CONFIRMED │  terminal, immutable
              │                                    └───────────┘
 ┌─────────┐  │  DELETE /captures/:id              ┌───────────┐
 │ PENDING ├──┼───────────────────────────────────►│ DISCARDED │  terminal
 └────┬────┘  │                                    └───────────┘
      │       │  expiresAt reached                ┌───────────┐
      └───────┴───────────────────────────────────►│ EXPIRED   │  terminal (cleanup job)
                 (no auto-confirm; drafts never    └───────────┘
                  become transactions by timer)
```

| State       | Mutable?          | Confirmable? | Listed by default? | Retention                                              |
| ----------- | ----------------- | ------------ | ------------------ | ------------------------------------------------------ |
| `PENDING`   | Yes (items only)  | Yes          | Yes                | until confirmed/discarded/expired                      |
| `CONFIRMED` | No                | No           | Yes                | text + drafts kept **30 days**, then purged; ledger rows remain forever |
| `DISCARDED` | No                | No           | Yes                | text + drafts kept **30 days**, then purged            |
| `EXPIRED`   | No                | No           | Yes                | text + drafts kept **30 days** after expiry, then purged |

- **TTL:** `AGENT_DRAFT_TTL_HOURS` (default **24**, allowed 1–168). `expiresAt` is fixed at creation and never extended by edits.
- **Expiry job:** a periodic cleanup job marks `PENDING` captures with `expiresAt ≤ now()` as `EXPIRED`. Reads treat an unswept expired capture as expired (never editable or confirmable). Nothing is ever auto-confirmed or auto-created.
- **Retention job:** a daily job deletes capture text and draft rows 30 days after the terminal timestamp, keeping only an anonymised counter for metrics if desired. Created transactions and their activity entries are unaffected.
- **Limits:** text 1–2000 chars; ≤ 20 draft items; ≤ 5 MB audio; rate limits per 15.3–15.10. Event drafts (`15.13`) share the TTL, cleanup and 30-day retention policy.

### 15.12 Privacy and security

- Only the capture **text** and the caller's **category and account names** (never ids, balances, transactions, email or profile) may be sent to the configured LLM provider. In event mode, only the event request text, today's date/timezone, allowed event categories/reminder options and (when relevant) the requested year's public holiday names/keys may be sent — never the caller's existing events, balances, notes or attachments. The default rules parser sends nothing anywhere.
- Provider selection, API keys and model names live in server environment configuration (`AGENT_PROVIDER`, `AGENT_MODEL`, `TRANSCRIPTION_PROVIDER`), never in the client.
- Raw capture/event-draft text and transcripts are never written to application logs; logs contain only capture/draft id, user id (pseudonymous), provider, latency and item count. Error telemetry redacts user content.
- Draft output from an LLM is treated as untrusted input: length caps, enum checks, and full ownership/existence re-validation at confirm. Holiday/lunar dates from provider output are ignored; the server resolves them from the deterministic catalog only.
- Every read and write is bound to the caller's `userId`; cross-user capture/draft ids return `404`. Sub-resources (`/items/:itemId`) must belong to the capture in the path, and the capture/draft must belong to the caller.

### 15.13 Assistant event drafts (D20)

Turns a free-form Vietnamese/English event request into a **single pending event draft** that the user reviews, edits and explicitly confirms. The assistant never creates, edits, deletes or reschedules an existing event; confirming creates exactly one new `events` row (status `PLANNED`, no cost lines).

```text
 text ──► POST /assistant/event-drafts ──► AgentEventDraft (PENDING)
                                               │  PATCH /assistant/event-drafts/:id
                                               ▼
                                 POST /assistant/event-drafts/:id/confirm
                                               │
                                               ▼
                              EventDetail (new, atomic) + draft CONFIRMED
```

**AgentEventDraft**

```json
{
  "id": "uuid",
  "status": "PENDING",
  "text": "thêm Tết Dương lịch 2027, nhắc trước 1 tuần",
  "provider": "rules",
  "fallbackUsed": false,
  "model": null,
  "title": "Tết Dương lịch",
  "description": "Tết Dương lịch (ngày 1 tháng 1)",
  "location": null,
  "category": "HOLIDAY",
  "startAt": "2026-12-31T17:00:00.000Z",
  "endAt": "2027-01-01T17:00:00.000Z",
  "allDay": true,
  "reminderMinutesBefore": 10080,
  "notes": null,
  "holidayKey": "vn-tet-duong-lich-2027",
  "holiday": { "key": "vn-tet-duong-lich-2027", "name": "Tết Dương lịch", "year": 2027, "startDate": "2027-01-01", "endDate": "2027-01-01" },
  "warnings": [],
  "needsReview": false,
  "createdAt": "2026-12-20T02:00:00.000Z",
  "updatedAt": "2026-12-20T02:00:00.000Z",
  "expiresAt": "2026-12-21T02:00:00.000Z",
  "confirmedAt": null,
  "discardedAt": null,
  "createdEventId": null
}
```

- Field rules match `POST /events` (Section 9): `title` 1–140 chars; `description` ≤ 2000; `location` ≤ 120; `notes` ≤ 2000; `category` ∈ event categories; `allDay` boolean; `reminderMinutesBefore` ∈ `{null, 0, 15, 60, 1440, 10080}`; `startAt`/`endAt` ISO timestamps; `endAt > startAt`.
- `holidayKey` / `holiday` are server-computed. If the request names a Vietnamese holiday recognized by the Section 9.4 catalog and a year in catalog range, the server sets `category = HOLIDAY`, `allDay = true`, `holidayKey`, `startAt`/`endAt` from the catalog's local dates in the user's timezone, and `reminderMinutesBefore = 1440` unless the request specifies another standard option. The provider supplies only the extracted holiday name/year (or alias); it never supplies a date. If no holiday year is stated, the next upcoming occurrence in the user's timezone is used and a warning `YEAR_INFERRED` is added. If the catalog has no vetted date for the requested year, `startAt`/`endAt` stay `null`, `holidayKey`/`holiday` stay `null`, `needsReview = true` and `warnings` includes `HOLIDAY_DATE_UNRESOLVED`; no date is invented.
- For non-holiday requests: relative dates ("ngày mai", "tuần sau", "12/3") resolve in the user's timezone at creation time; ambiguous or absent dates leave `startAt`/`endAt` `null` with `needsReview = true` and warning `DATE_UNRESOLVED` (never a silent guess). All-day requests set `allDay = true` with local midnight boundaries and `endAt` exclusive (next day for a single-day event); duration defaults to 1 day when `endAt` is absent and a warning `DURATION_ASSUMED` is added.
- `warnings` ∈ { `YEAR_INFERRED`, `DATE_UNRESOLVED`, `DURATION_ASSUMED`, `REMINDER_DEFAULTED`, `HOLIDAY_DATE_UNRESOLVED`, `LOW_CONFIDENCE`, `TRUNCATED` }. `needsReview` is true when any field required for confirmation is missing/unresolved or confidence < 0.75.
- `expiresAt = createdAt + AGENT_DRAFT_TTL_HOURS` (default 24h, allowed 1–168) and is never extended by edits. `status` ∈ `PENDING | CONFIRMED | DISCARDED | EXPIRED`.

| Method & path                               | Description                                                                                                                                                                                                                                                                                                                                                                                                              |
| ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /assistant/event-drafts`              | Body `{ text }` (trimmed, 1–2000 chars; invalid → `422 VALIDATION_ERROR`). Creates a `PENDING` draft; no event is created. Provider failure/fallback follows the capture rules (`503 AGENT_UNAVAILABLE` when total failure; nothing persisted). Rate limit: 20/min/user + 200/day/user. Response `201 AgentEventDraft`.                                         |
| `GET /assistant/event-drafts?status=&page=&pageSize=` | Paginated list of the caller's event drafts, newest first (`createdAt` desc, `id` desc), optional `status` filter; standard `meta`. Cross-user drafts never appear.                                                                                                                                                                                                                                         |
| `GET /assistant/event-drafts/:id`           | `200 AgentEventDraft`; unknown or another user's id → `404 NOT_FOUND`.                                                                                                                                                                                                                                                                                                                                                   |
| `PATCH /assistant/event-drafts/:id`         | Partial edit of `{ title?, description?, location?, category?, startAt?, endAt?, allDay?, reminderMinutesBefore?, notes? }`; `holidayKey`/`holiday` are not editable. Only `PENDING` and not expired drafts are editable (else `409 EVENT_DRAFT_NOT_PENDING`). Field validation failures → `422 VALIDATION_ERROR` with `details.issues`, nothing saved; server recomputes `needsReview`/`warnings` for cleared fields. Returns `200 AgentEventDraft`. |
| `POST /assistant/event-drafts/:id/confirm`  | No body. Runs in one DB transaction: lock draft row `FOR UPDATE` scoped to caller (`404` if missing/foreign); require `status = PENDING` and `now < expiresAt` (else, if expired while still `PENDING`, set `EXPIRED` and commit, then return `409 EVENT_DRAFT_NOT_PENDING`); validate the full event payload — `title` 1–140 non-empty, `description`/`location`/`notes` limits, valid `category`, `startAt` and `endAt` non-null ISO timestamps with `endAt > startAt`, `allDay` boolean, `reminderMinutesBefore` in the allowed set → any failure returns `422 EVENT_DRAFT_INVALID` with `details.issues` and creates nothing. If `holidayKey` is present and the caller already has an active (non-deleted) event with that key → `409 HOLIDAY_ALREADY_ADDED` with `details: { holidayKey, eventId }`, creates nothing. Otherwise create one new event (`status = PLANNED`, fields copied, `holidayKey` when present, no cost lines), set draft `status = CONFIRMED`, `confirmedAt = now()`, `createdEventId = event.id`, write activity `assistant.event_draft.confirmed` (`metadata: { draftId, eventId }`), commit, and return `200 { draft: AgentEventDraft, event: EventDetail }`. Repeat/concurrent confirm returns `409 EVENT_DRAFT_NOT_PENDING`; row lock guarantees exactly one event. Rate limit: 30/min/user. |
| `DELETE /assistant/event-drafts/:id`        | Discard: `204`; `PENDING` or `EXPIRED` becomes `DISCARDED` with `discardedAt = now()`, no event created; already `DISCARDED` → `204` (idempotent); `CONFIRMED` → `409 EVENT_DRAFT_NOT_PENDING`; unknown/foreign → `404 NOT_FOUND`.                                                                                                                                                                                  |

- **Immutable after terminal state:** confirmed, discarded and expired drafts are read-only and retained 30 days like captures, then purged by the daily retention job. Confirmed drafts keep `createdEventId`; the created event remains forever even if the draft is later purged or the event is later deleted by the user (deleting the event is allowed and follows Section 9; it does not resurrect the draft).
- **No existing-event mutations:** event drafts never update, cancel, reschedule or delete any event. There is no endpoint to apply an event draft onto an existing event.
- **Isolation:** every read/write filters by session `userId`; cross-user ids return `404 NOT_FOUND`; payloads omit `userId` and never include other users' events.
- **Rate limits and errors:** `404 NOT_FOUND`, `409 EVENT_DRAFT_NOT_PENDING`, `409 HOLIDAY_ALREADY_ADDED`, `422 VALIDATION_ERROR`, `422 EVENT_DRAFT_INVALID`, `503 AGENT_UNAVAILABLE`, `429 RATE_LIMITED`.

---

## 16. Notifications

Notifications are generated internally for the authenticated user by jobs and mutations (budget thresholds, event reminders, shopping due/overdue, goal deadlines). There is no public create endpoint. Every notification belongs to exactly one user and is always persisted **in-app first**; optional external channels (Web Push, Email, Zalo ZNS; D21) fan out asynchronously from that in-app row and never replace or suppress it.

### 16.0 Notification center (in-app)

| Method & path                                            | Description                                                                                                        |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `GET /notifications?unreadOnly=false&page=1&pageSize=20` | `{ data: Notification[], meta, unreadCount }` for the caller, newest first.                                        |
| `POST /notifications/:id/read`                           | Marks one notification owned by the caller read → `200 Notification`. Unknown or another user's id → `404 NOT_FOUND`. |
| `POST /notifications/read-all`                           | Marks all of the caller's unread notifications read → `200 { "updated": 4 }`.                                     |

**Notification**

```json
{
  "id": "uuid",
  "type": "BUDGET_NEAR_LIMIT",
  "title": "Transportation at 80%",
  "body": "1,600,000 ₫ of 2,000,000 ₫ used.",
  "linkPath": "/budgets?year=2026&month=12",
  "readAt": null,
  "createdAt": "2026-12-18T02:00:00.000Z"
}
```

- `type` ∈ `BUDGET_NEAR_LIMIT | BUDGET_EXCEEDED | EVENT_REMINDER | SHOPPING_DUE | GOAL_DEADLINE | SYSTEM | REPORT_DIGEST` (`REPORT_DIGEST`: Milo Email Digest, §16.5).
- `linkPath` is an in-app route (never an external URL).
- `unreadCount` counts all unread notifications of the caller, independent of the page or `unreadOnly` filter.
- **Retention:** notifications (read or unread) older than 60 days are removed by the daily clean-up job together with their delivery ledger rows.
- Budget notifications are de-duplicated per budget item and threshold per month (an item crossing 80% produces one `BUDGET_NEAR_LIMIT`, crossing 100% one `BUDGET_EXCEEDED`). Event reminders are de-duplicated per event/start/offset and produced only by the deterministic 5-minute scheduler job, never by an AI provider.
- `SYSTEM` notifications are informational (e.g., test messages) and are never sent to external channels by the normal fan-out; only the explicit test endpoint in 16.4 dispatches them.

### 16.1 Notification preferences

Per-user channel, type and quiet-hours preferences. Defaults: **all external channels disabled**, no notification types selected for any external channel, quiet hours disabled (stored defaults `22:00`–`07:00` in the user's timezone). In-app notifications are mandatory and cannot be disabled.

**NotificationPreferences**

```json
{
  "channels": {
    "webPush": { "enabled": false, "available": true },
    "email": { "enabled": false, "available": true },
    "zalo": { "enabled": false, "available": false }
  },
  "types": { "webPush": ["EVENT_REMINDER"], "email": [], "zalo": [] },
  "quietHours": { "enabled": false, "start": "22:00", "end": "07:00", "timezone": "Asia/Ho_Chi_Minh" }
}
```

- `available` is server-derived and read-only: Web Push requires `NOTIFY_WEB_PUSH_ENABLED=true` with VAPID keys; Email requires `NOTIFY_EMAIL_ENABLED=true` with a configured provider and `EMAIL_FROM`; Zalo requires `NOTIFY_ZALO_ENABLED=true` with Zalo OA/app/template configuration. It does not guarantee the user has an active browser subscription or linked Zalo identity (see 16.2–16.3).
- External notification type groups: `EVENT_REMINDER`, `BUDGET_THRESHOLD` (covers in-app `BUDGET_NEAR_LIMIT` and `BUDGET_EXCEEDED`), `SHOPPING_DUE`, `GOAL_DEADLINE`.

| Method & path                    | Description                                                                                                                                                                                                                                                                                                                                                                                       |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /notifications/preferences` | `200 NotificationPreferences` for the caller. When no row exists, defaults are returned without exposing or accepting `userId`.                                                                                                                                                                                                                                                                    |
| `PATCH /notifications/preferences` | Body partial `{ channels?: { webPush?: boolean, email?: boolean, zalo?: boolean }, types?: { webPush?: ExternalType[], email?: ExternalType[], zalo?: ExternalType[] }, quietHours?: { enabled?: boolean, start?: "HH:mm", end?: "HH:mm" } }`. Enabling a server-disabled/unavailable channel → `422 NOTIFICATION_CHANNEL_UNAVAILABLE` (nothing saved). `start`/`end` are 24-hour `HH:mm` and must differ; a window may cross midnight (e.g., `22:00`–`07:00`). Unknown properties or invalid types → `422 VALIDATION_ERROR`. Enabling Zalo without a linked Zalo identity is allowed as a preference but deliveries are recorded `SKIPPED` (`ZALO_NOT_LINKED`) until linking completes. Writes activity `notification.preferences_updated`. Returns `200 NotificationPreferences`. |

- Preferences are unique per user. Reading/updating only ever affects the caller's row; payloads omit `userId`.
- Changing preferences affects **future** notifications only; already-created delivery rows are never rewritten.

### 16.2 Web Push subscriptions

Browser/PWA push subscriptions registered after the user explicitly enables the channel and grants notification permission. Requires HTTPS (or localhost in development). Subscription endpoints are treated as sensitive credentials: returned only to their owning user, never logged and never included in notification payloads.

**WebPushSubscription**

```json
{
  "id": "uuid",
  "endpoint": "https://fcm.googleapis.com/fcm/send/...",
  "userAgent": "Mozilla/5.0 ...",
  "createdAt": "2026-12-20T02:00:00.000Z",
  "lastUsedAt": null,
  "lastFailureAt": null
}
```

| Method & path                                      | Description                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `GET /notifications/web-push/config`              | `200 { enabled: boolean, publicKey: string \| null }`. `publicKey` is the VAPID public key when Web Push is enabled, else `null`. Contains no private key or subject.                                                                                                                                                                                                                                                              |
| `GET /notifications/web-push/subscriptions`       | `200 { data: WebPushSubscription[] }` for the caller, newest first.                                                                                                                                                                                                                                                                                                                                                                |
| `POST /notifications/web-push/subscriptions`      | Body `{ endpoint, keys: { p256dh, auth }, userAgent? }` from `PushSubscription.toJSON()`. Endpoint must be `https` URL, `p256dh`/`auth` non-empty strings (else `422 VALIDATION_ERROR`); Web Push disabled → `422 NOTIFICATION_CHANNEL_UNAVAILABLE`. Upserts per `(userId, sha256(endpoint))`, rotating keys if the same browser re-subscribes (no duplicate rows). Creates one subscription row and writes activity `notification.web_push_subscribed`. Returns `201 WebPushSubscription` (or `200` when updating an existing subscription). Rate limit: 30/min/user. |
| `DELETE /notifications/web-push/subscriptions/:id` | `204`; deletes the caller's subscription. Unknown/another user's id or repeating the delete → `404 NOT_FOUND`. Writes activity `notification.web_push_unsubscribed`. No preference change: if the channel remains enabled with no subscriptions, deliveries are recorded `SKIPPED` (`NO_SUBSCRIPTION`).                                                                                                                                        |

- **Pruning:** a push service `404` or `410` response removes (or marks disabled) the subscription in the same worker cycle and records the delivery `FAILED` with `lastErrorCode = "SUBSCRIPTION_GONE"`; other subscriptions of the user are unaffected.
- **Idempotency:** delivery per `(notificationId, channel)` is enforced by the delivery ledger in 16.4; multiple browser subscriptions of the same user count as one channel and at most one `SENT` delivery row is recorded for the notification's `WEB_PUSH` channel. Subscription lookup/order is deterministic (`created_at ASC, id ASC`); fan-out stops at the first subscription accepted by the push service.

### 16.3 Zalo ZNS link

Zalo ZNS delivery requires the user to link a Zalo identity through the server-configured Zalo Official Account. Linking requires `NOTIFY_ZALO_ENABLED=true` and Zalo OA/app/template configuration (`ZALO_APP_ID`, `ZALO_APP_SECRET`, `ZALO_OA_ID`, `ZALO_ZNS_TEMPLATE_ID`, `ZALO_OA_LINK_URL`); when disabled/unconfigured every link endpoint returns `422 NOTIFICATION_CHANNEL_UNAVAILABLE`. ZNS messages require an approved template and incur provider fees.

| Method & path                              | Description                                                                                                                                                                                                                                                                                                                                                                                                                |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /notifications/zalo`                  | `200 { enabled: boolean, linked: boolean, linkedAt: string \| null, zaloDisplayName: string \| null }`. No provider tokens or raw identity ids are returned.                                                                                                                                                                                                                                                                |
| `POST /notifications/zalo/link`            | Starts a link: requires Zalo configured (`422 NOTIFICATION_CHANNEL_UNAVAILABLE` otherwise). Creates a single-use, user-owned state valid for 10 minutes in `zalo_link_states` (only its hash is stored; any previous unused state of the caller is invalidated). Returns `201 { authorizeUrl, state, expiresAt }` where `authorizeUrl` points to the configured Zalo OA link flow with `state`. Rate limit: 10/min/user. |
| `POST /notifications/zalo/link/complete`   | Body `{ state, code }`. Validates that the state exists, belongs to the caller, is unused and not expired (else `422 VALIDATION_ERROR`, details code `ZALO_STATE_INVALID`, nothing linked). Exchanges `code` with the Zalo provider; provider unavailable/error → `503 NOTIFICATION_PROVIDER_UNAVAILABLE` and the state remains usable until expiry. On success stores only the provider identity reference/follower id (never Zalo access tokens unless required for sending, in which case encrypted at rest and never returned), marks state used, writes activity `notification.zalo_linked`, and returns `200 { linked: true, linkedAt, zaloDisplayName }`. |
| `DELETE /notifications/zalo/link`          | `204` (idempotent even if not linked); clears the caller's stored Zalo identity reference, invalidates pending link states and sets the `zalo` channel preference to disabled. Future deliveries are `SKIPPED` (`ZALO_NOT_LINKED`). Writes activity `notification.zalo_unlinked`.                                                                                                                                        |

- Link states are cleared by a periodic cleanup job after expiry and are never reusable; a concurrent complete of the same state allows exactly one success.
- Cross-user access to a state or link returns `404 NOT_FOUND` for resource routes and does not reveal whether the state exists.
- Enabling Zalo delivery without a linked identity is allowed as a preference but yields deliveries recorded `SKIPPED` with `ZALO_NOT_LINKED`.

### 16.4 Delivery ledger, retries and test

**NotificationDelivery**

```json
{
  "id": "uuid",
  "notificationId": "uuid",
  "channel": "WEB_PUSH",
  "status": "SENT",
  "attemptCount": 1,
  "maxAttempts": 3,
  "lastErrorCode": null,
  "lastAttemptAt": "2026-12-18T02:00:05.000Z",
  "sentAt": "2026-12-18T02:00:05.000Z",
  "createdAt": "2026-12-18T02:00:01.000Z",
  "updatedAt": "2026-12-18T02:00:05.000Z"
}
```

- `channel` ∈ `WEB_PUSH | EMAIL | ZALO_ZNS`.
- `status` ∈ `PENDING | SENT | FAILED | SKIPPED | SUPPRESSED_QUIET_HOURS | SUPERSEDED`.
- `lastErrorCode` is a generic code (`PROVIDER_TIMEOUT`, `PROVIDER_REJECTED`, `PROVIDER_UNAVAILABLE`, `SUBSCRIPTION_GONE`, `NO_SUBSCRIPTION`, `ZALO_NOT_LINKED`, `CHANNEL_DISABLED`, `NO_EMAIL_PROVIDER`, `QUIET_HOURS`) — never raw provider bodies or user data.

| Method & path                                      | Description                                                                                                                                                                                                                                                                                                                                                                                       |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /notifications/deliveries?channel=&status=&page=&pageSize=` | `200 { data: NotificationDelivery[], meta }` — the caller's external delivery ledger newest first (`createdAt` desc, `id` desc), optionally filtered by `channel` (`WEB_PUSH \| EMAIL \| ZALO_ZNS`) and `status`; standard pagination (`pageSize` default 20, max 100). Contract for **Increment 17** (D21, not implemented yet). Invalid filter values → `422 VALIDATION_ERROR`. Uses the `(user_id, created_at DESC)` / `(user_id, channel, created_at DESC)` indexes. |
| `GET /notifications/:id/deliveries`               | `200 { data: NotificationDelivery[] }` ordered by `channel` (one row per channel), for a notification owned by the caller. Unknown/foreign notification id → `404 NOT_FOUND`.                                                                                                                                                                                                                    |
| `POST /notifications/deliveries/:id/retry`        | Manual retry of one caller-owned delivery: allowed only when `status = FAILED` and the channel is still available (else `422 VALIDATION_ERROR` / `422 NOTIFICATION_CHANNEL_UNAVAILABLE`; foreign/unknown id → `404`). Resets **the same** ledger row to `PENDING` with `attemptCount = 0` (never creates a second row for the same `(notificationId, channel)`), enqueues dispatch, and returns `202 NotificationDelivery`. Rate limit: 10/min/user. |
| `POST /notifications/test`                        | Body `{ channel }` (`WEB_PUSH \| EMAIL \| ZALO_ZNS`). Creates a generic `SYSTEM` in-app notification (e.g., title "Thông báo thử FinMate", body "Đây là thông báo thử từ FinMate.", linkPath `/settings/notifications`) and synchronously attempts one delivery on `channel` with generic test copy only. Channel disabled server-side or not enabled by the user or Zalo not linked → `422 NOTIFICATION_CHANNEL_UNAVAILABLE`. Provider failure → records `FAILED` delivery and returns `503 NOTIFICATION_PROVIDER_UNAVAILABLE` with `details: { notificationId, deliveryId }`. Success → `200 { notificationId, deliveryId, status: "SENT" }`. Rate limit: 5/min/user. |

**Fan-out and idempotency rules**

- Unique constraint `(notificationId, channel)` on `notification_deliveries`; a unique violation means a duplicate dispatch attempt is skipped, never sent twice.
- **Eligibility:** for each external channel in fixed order `WEB_PUSH → EMAIL → ZALO_ZNS`, if the server channel is disabled or the user's preference/channel is off or the notification type (mapped to its external group) is not selected → no dispatch attempt is required (no row, or historical `SKIPPED` row only if a row was pre-created). For notification types `BUDGET_NEAR_LIMIT`/`BUDGET_EXCEEDED` map to external type `BUDGET_THRESHOLD`; `EVENT_REMINDER`, `SHOPPING_DUE`, `GOAL_DEADLINE` map to themselves; `SYSTEM` never auto-fans out.
- **Quiet hours:** when enabled and the notification creation time in the user's timezone falls inside `[start, end)` (wrapping midnight when `start > end`), the external delivery row is recorded `SUPPRESSED_QUIET_HOURS`; in-app delivery is never suppressed.
- **Retries:** transient provider failures (timeout, 5xx, rate limit) are retried asynchronously up to `maxAttempts = 3` total attempts with exponential backoff; the ledger row stays `PENDING` between attempts. Non-retryable failures (invalid subscription, rejected template) become `FAILED` immediately. `sentAt` is set once when status becomes `SENT`; later attempts for the same pair are refused.
- **Payload privacy:** every external payload is built from a generic template by notification type plus `linkPath`: Web Push JSON `{ title, body, url }`, Email subject/body, Zalo ZNS template data. Payloads contain **only** notification type, generic Vietnamese copy and in-app link — never amounts, balances, account names, transaction descriptions, event titles/notes, assistant text or the user's email address/Zalo identity in visible content. Logs record notification/delivery ids, channel, status and error code only.
- **Isolation:** preferences, subscriptions, link states, link identity and deliveries are all scoped to `user_id = session userId`; cross-user ids return `404 NOT_FOUND`.
- Rate limits and errors: `404 NOT_FOUND`, `422 VALIDATION_ERROR`, `422 NOTIFICATION_CHANNEL_UNAVAILABLE`, `503 NOTIFICATION_PROVIDER_UNAVAILABLE`, `429 RATE_LIMITED`.

### 16.5 Milo Email Digest

Opt-in periodic email telling the user that their report for the last complete period is ready (report_next_phase §4.3.11, option A). The email is **generic** (BR-39): period label, deep link, manage and unsubscribe links — no amounts, no user/account/category/event/goal names, no assistant content, no images or tracking pixel, no attachments. Recipient is always the account email (`users.email`), resolved server-side; no endpoint accepts a recipient.

**EmailDigestPreferences**

```json
{
  "enabled": true,
  "available": true,
  "frequency": "MONTHLY",
  "sendTime": "08:00",
  "timezone": "Asia/Ho_Chi_Minh",
  "recipientEmail": "minh.anh@example.com",
  "nextSendAt": "2027-01-01T01:00:00.000Z"
}
```

- `available` = the server Email channel is configured (`NOTIFY_EMAIL_ENABLED` + provider + `EMAIL_FROM`). `frequency` ∈ `MONTHLY | WEEKLY`. `sendTime` is local `HH:mm` in `timezone` (the user's). `nextSendAt` is `null` when disabled or unavailable.
- Periods (user timezone): `MONTHLY` = previous calendar month, due on the 1st at `sendTime`; `WEEKLY` = previous ISO week Mon–Sun, due Monday at `sendTime`. A missed digest is caught up while still inside the next period. Enabling the digest or changing its frequency starts a fresh window (a period that fell due before that moment is never sent); a period is never sent twice, including after switching frequency back and forth.

| Method & path                                  | Description |
| ---------------------------------------------- | ----------- |
| `GET /email-digests/preferences`                | `200 EmailDigestPreferences`. Defaults: disabled, `MONTHLY`, `08:00`. |
| `PATCH /email-digests/preferences`              | Strict body `{ enabled?, frequency?, sendTime? }` → `200 EmailDigestPreferences`. Enabling while the Email channel is unavailable → `422 NOTIFICATION_CHANNEL_UNAVAILABLE` (frequency/time can still be saved). Writes activity `notification.email_digest_updated` in the same transaction. |
| `GET /email-digests/preview?frequency=`         | `200 { subject, text, html, periodLabel, linkPath }` for the last complete period (`frequency` defaults to the saved one). |
| `POST /email-digests/test`                      | Sends the last complete period's digest to the account email now (needs the channel, not the toggle): creates a `REPORT_DIGEST` in-app notification + one `EMAIL` delivery. `200 { notificationId, deliveryId, status: "SENT" }`; channel unavailable → `422 NOTIFICATION_CHANNEL_UNAVAILABLE`; provider failure → `503 NOTIFICATION_PROVIDER_UNAVAILABLE` with `details: { notificationId, deliveryId }`. Rate limit: 5/min/user. |
| `GET /email-digests/deliveries?page=&pageSize=` | `200 { data: NotificationDelivery[], meta }` — the caller's `EMAIL` deliveries of `REPORT_DIGEST` notifications, newest first. |
| `POST /email-digests/unsubscribe`               | **Public.** Strict body `{ token }` → `200 { unsubscribed: true }`, idempotent (already off → same response). Invalid/expired/tampered token → `422 VALIDATION_ERROR` with `details.code = "EMAIL_DIGEST_TOKEN_INVALID"`. POST only — a GET never unsubscribes, so link scanners can't. Writes activity `notification.email_digest_unsubscribed` when it changed something. Rate limit: 20/min/IP. |

**Scheduling and delivery**

- A 15-minute job (off under `NODE_ENV=test`; a run still in progress makes the next tick a no-op) visits users with the digest enabled while the Email channel is available. When a period is due and the time is outside the user's enabled quiet hours, it inserts the in-app `REPORT_DIGEST` notification (title e.g. "Báo cáo tháng 11/2026 đã sẵn sàng", `dedupeKey = email_digest:{frequency}:{periodKey}`, `periodKey` `2026-11` or ISO `2026-W53`) together with its single `EMAIL` delivery, then dispatches it through the §16.4 engine (claim-before-send, bounded retries). The unique `(user_id, dedupe_key)` makes concurrent runs safe. Inside quiet hours the digest is **deferred** to a later tick, not suppressed. One user's failure never blocks the others.
- Email: subject `FinMate: Báo cáo tháng 11/2026 của bạn đã sẵn sàng` / `FinMate: Báo cáo tuần 14/12–20/12/2026 của bạn đã sẵn sàng` (test sends prefixed `[Email thử]`); text/plain + escaped HTML parts; CTA `${WEB_ORIGIN}/reports?tab=monthly&year=&month=` (weekly: `/transactions?period=custom&from=&to=`); footer with the reason, `${WEB_ORIGIN}/settings?tab=notifications` and `${WEB_ORIGIN}/email-digest/unsubscribe?token=…`.
- Unsubscribe token: `{userId}.{exp}.{sig}`, `sig` = base64url HMAC-SHA256 over `email_digest_unsubscribe:{userId}:{exp}` with a purpose-bound key derived from `JWT_ACCESS_SECRET`; 60-day expiry; constant-time compare; no email address inside.

---

## 17. Activity

A reverse-chronological audit feed of the caller's own actions and system-generated entries (recurring generations, notification-producing events, assistant confirmations). It replaces the former grouping-based activity endpoint; there is no `/activity` per-workspace routing. Activity rows are immutable and always filtered to the caller.

### `GET /activity`

Query: `cursor?` (opaque), `limit?` (default 30, max 100), `entityType?`, `action?`.

- `entityType` ∈ `transaction | transfer | account | category | budget | annual_goal | savings_goal | savings_contribution | event | event_expense | shopping_item | recurring_rule | assistant_capture | assistant_event_draft | notification_preference | web_push_subscription | zalo_link`.
- `action` is a dotted verb such as `transaction.created`, `transaction.updated`, `transaction.deleted`, `refund.created`, `transfer.created`, `budget.created`, `budget.updated`, `goal.contributed`, `goal.withdrawn`, `event.created`, `event.deleted`, `shopping.purchased`, `shopping.reverted`, `recurring.generated`, `assistant.confirmed`, `assistant.event_draft.confirmed`, `assistant.event_draft.discarded`, `calendar.holidays_imported`, `notification.preferences_updated`, `notification.web_push_subscribed`, `notification.web_push_unsubscribed`, `notification.zalo_linked`, `notification.zalo_unlinked`, `account.archived`, `category.archived`.

```json
{
  "data": [
    {
      "id": "1234",
      "actor": { "userId": "uuid", "displayName": "Alex" },
      "action": "shopping.purchased",
      "entityType": "shopping_item",
      "entityId": "uuid",
      "summary": "Purchased “Laptop” for 19,500,000 ₫",
      "metadata": { "amount": "19500000.00", "transactionId": "uuid" },
      "createdAt": "2026-12-18T09:00:00.000Z"
    }
  ],
  "pageInfo": { "nextCursor": "1233", "hasMore": true }
}
```

- System-generated entries (scheduler, clean-up, assistant pipeline notifications) have `"actor": null`; user-initiated entries have the user as `actor`.
- `summary` is a short human-readable sentence in the user's locale; `metadata` is a small JSON object of relevant ids and amounts, never secrets.
- Cursor pagination: pass `cursor=pageInfo.nextCursor` for the next page; `hasMore` is `false` and `nextCursor` is `null` on the last page. Results are ordered by `id` descending (bigint sequence).
- Errors: `422 VALIDATION_ERROR` (invalid `limit`, unknown `entityType`), `404 NOT_FOUND` does not apply (the feed is always the caller's).
- Activity retention: 24 months, then purged by the daily job.

---

## 18. Health

### `GET /health` (public)

`200 { "status": "ok", "db": "up", "storage": "writable", "version": "0.1.0" }`

- `503` with `"status": "degraded"` (and the failing component set to `"down"` / `"unwritable"`) when the database or storage check fails.
- No secrets, stack traces, metrics, environment values or financial data are exposed. The endpoint is not rate-limited.
- API prefix for all routes in this document is `/api/v1` (so this is `GET /api/v1/health`).

---

## 19. Endpoint Summary

All routes are prefixed with `/api/v1`. **Auth** column: "public" = no token; otherwise Bearer access token required. No endpoint accepts a grouping id, identity override or visibility selector.

| Group                 | Endpoints                                                                                                                                                                                                                                                                                                                      |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Auth                  | `POST /auth/register` (public), `POST /auth/login` (public), `POST /auth/refresh` (public, cookie), `POST /auth/logout`, `POST /auth/logout-all`, `GET /auth/me`, `POST /auth/change-password`                                                                                                                                  |
| Profile               | `PATCH /users/me`                                                                                                                                                                                                                                                                                                              |
| Categories            | `GET /categories`, `POST /categories`, `PATCH /categories/:id`, `DELETE /categories/:id`                                                                                                                                                                                                                                       |
| Accounts              | `GET /accounts`, `POST /accounts`, `GET /accounts/:id`, `PATCH /accounts/:id`, `DELETE /accounts/:id`, `GET /accounts/:id/activity`                                                                                                                                                                                         |
| Transfers             | `GET /transfers`, `POST /transfers`, `PATCH /transfers/:id`, `DELETE /transfers/:id`                                                                                                                                                                                                                                          |
| Transactions          | `GET /transactions`, `POST /transactions(?dryRun=true)`, `GET /transactions/:id`, `PATCH /transactions/:id`, `DELETE /transactions/:id`, `POST /transactions/:id/refunds`                                                                                                                                                    |
| Attachments           | `POST /attachments`, `GET /attachments`, `GET /attachments/:id`, `DELETE /attachments/:id`                                                                                                                                                                                                                                     |
| Budgets               | `GET /budgets`, `POST /budgets`, `GET /budgets/:id`, `PATCH /budgets/:id`, `DELETE /budgets/:id`                                                                                                                                                                                                                               |
| Annual goals          | `GET /annual-goals`, `POST /annual-goals`, `GET /annual-goals/:id`, `PATCH /annual-goals/:id`, `DELETE /annual-goals/:id`, `POST /annual-goals/:id/count-progress`                                                                                                                                                            |
| Savings               | `GET /savings-goals`, `POST /savings-goals`, `GET /savings-goals/:id`, `PATCH /savings-goals/:id`, `DELETE /savings-goals/:id`, `POST /savings-goals/:id/contributions`, `GET /savings-goals/:id/contributions`, `PATCH /savings-contributions/:id`, `DELETE /savings-contributions/:id`                                     |
| Events                | `GET /events`, `POST /events`, `GET /events/:id`, `PATCH /events/:id`, `DELETE /events/:id`                                                                                                                                                                                                                                   |
| Event cost lines      | `POST /events/:id/expenses`, `PATCH /event-expenses/:id`, `DELETE /event-expenses/:id`, `POST /event-expenses/:id/link-transaction`, `DELETE /event-expenses/:id/link`, `POST /event-expenses/:id/create-transaction`                                                                                                          |
| Event schedule        | `POST /events/:id/schedule`, `PATCH /event-schedule/:id`, `DELETE /event-schedule/:id`                                                                                                                                                                                                                                         |
| Event checklist       | `POST /events/:id/checklist`, `PATCH /event-checklist/:id`, `DELETE /event-checklist/:id`                                                                                                                                                                                                                                     |
| Calendar holidays     | `GET /calendar/holidays?year=`, `POST /calendar/holidays/import`                                                                                                                                                                                                                                                             |
| Shopping              | `GET /shopping-items`, `POST /shopping-items`, `GET /shopping-items/:id`, `PATCH /shopping-items/:id`, `DELETE /shopping-items/:id`, `POST /shopping-items/:id/mark-purchased`, `POST /shopping-items/:id/revert-purchase`                                                                                                     |
| Recurring             | `GET /recurring-transactions`, `POST /recurring-transactions`, `GET /recurring-transactions/:id`, `PATCH /recurring-transactions/:id`, `DELETE /recurring-transactions/:id`, `POST /recurring-transactions/:id/pause`, `POST /recurring-transactions/:id/resume`, `GET /recurring-transactions/:id/occurrences`             |
| Dashboard             | `GET /dashboard`                                                                                                                                                                                                                                                                                                                |
| Reports               | `GET /reports/monthly`, `GET /reports/annual`, `GET /reports/monthly/export`, `GET /reports/annual/export`                                                                                                                                                                                                                     |
| Forecast              | `POST /forecast/simulate`                                                                                                                                                                                                                                                                                                       |
| FinMate Assistant     | `POST /assistant/captures`, `GET /assistant/captures`, `GET /assistant/captures/:id`, `PATCH /assistant/captures/:id/items/:itemId`, `DELETE /assistant/captures/:id/items/:itemId`, `POST /assistant/captures/:id/confirm`, `DELETE /assistant/captures/:id`, `POST /assistant/transcriptions` (optional, provider-gated), `POST /assistant/event-drafts`, `GET /assistant/event-drafts`, `GET /assistant/event-drafts/:id`, `PATCH /assistant/event-drafts/:id`, `POST /assistant/event-drafts/:id/confirm`, `DELETE /assistant/event-drafts/:id` |
| Notifications         | `GET /notifications`, `POST /notifications/:id/read`, `POST /notifications/read-all`                                                                                                                                                                                                                                           |
| Notification prefs & deliveries | `GET /notifications/preferences`, `PATCH /notifications/preferences`, `GET /notifications/web-push/config`, `GET /notifications/web-push/subscriptions`, `POST /notifications/web-push/subscriptions`, `DELETE /notifications/web-push/subscriptions/:id`, `GET /notifications/zalo`, `POST /notifications/zalo/link`, `POST /notifications/zalo/link/complete`, `DELETE /notifications/zalo/link`, `GET /notifications/deliveries`, `GET /notifications/:id/deliveries`, `POST /notifications/deliveries/:id/retry`, `POST /notifications/test` |
| Activity              | `GET /activity`                                                                                                                                                                                                                                                                                                                 |
| Health                | `GET /health` (public)                                                                                                                                                                                                                                                                                                          |

---

## 20. API Approval Notes

- [ ] Approve the removal of all grouping, pairing, invitation, visibility-selector and actor-role concepts from the API surface; ownership is `userId` from the access token only, and cross-user ids return `404 NOT_FOUND`.
- [ ] Approve `POST /auth/register` seeding the 15 per-user default categories in the same transaction as user creation, and returning only `{ user, accessToken, expiresIn }`.
- [ ] Approve the assistant contract (Section 15) as the Increment 7 target: draft-only writes, `confirm` as the sole ledger-writing call, 24h capture TTL, 20-item cap, and the token/rate-limit numbers listed there.
- [ ] Confirm the shopping state errors: `SHOPPING_ITEM_ALREADY_PURCHASED` (409) on repeat purchase or deleting a purchased item; `SHOPPING_ITEM_NOT_PLANNED` (409) when marking a `CANCELLED` item purchased; `SHOPPING_ITEM_NOT_PURCHASED` (409) when reverting an item that is not purchased; `SHOPPING_ITEM_HAS_REFUNDS` (409) when reverting an item whose linked expense has active refunds; `SHOPPING_ITEM_HAS_REFUNDS` on `PATCH` pricing below the refunded amount.
- [ ] Confirm immutable fields after creation: transaction `type` / `accountId`; annual goal `metric`; savings contribution `direction` / `goalId`; recurring rule `type`; shopping item `status` lifecycle (via mark-purchased / revert only); attachment `ownerType` / `ownerId`.
- [ ] Confirm `PATCH /transactions/:id` amount syncing to a linked shopping item's `actualPrice`, and the refund cap (`amount ≥ refundedAmount`, category locked while refunds exist).
- [ ] Confirm transfer `purpose` is server-assigned and that savings-linked transfers are editable only through contribution endpoints (`409 TRANSFER_LINKED_TO_SAVINGS` on `/transfers`).
- [ ] Confirm export formats, filenames (`finmate-monthly-YYYY-MM.{ext}`, `finmate-annual-YYYY.{ext}`) and report field names match frontend needs before coding.
- [ ] Confirm `GET /activity` cursor pagination and the `entityType` / `action` vocabularies listed in Section 17, plus the 24-month retention.
- [ ] Confirm whether `POST /assistant/transcriptions` ships in Increment 7 or is deferred (the web voice path uses the browser Web Speech API and does not depend on it).
- [ ] Approve the D20 contracts: deterministic Vietnamese holiday catalog (`GET /calendar/holidays`, `POST /calendar/holidays/import` with `holidayKey` idempotency) and assistant event drafts (`/assistant/event-drafts`, explicit confirm only, never edits/deletes existing events).
- [ ] Approve the D21 contracts: in-app-first notifications with opt-in/default-off Web Push, Email and Zalo ZNS; per-user channel/type/quiet-hours preferences; `(notificationId, channel)` delivery ledger; privacy-preserving generic payloads; planned rollout order In-app → Web Push → Email → Zalo ZNS.





