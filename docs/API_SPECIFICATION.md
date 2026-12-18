# CoupleOS — API Specification

> **Status:** Approved · **Version:** 1.0 (v1) · **Date:** 2026-12-18
> **Base URL:** `/api/v1` · **Format:** JSON UTF-8 · **Auth:** Bearer access token + HttpOnly refresh cookie
> **Companion docs:** [PRD.md](./PRD.md) · [SYSTEM_ARCHITECTURE.md](./SYSTEM_ARCHITECTURE.md) · [DATABASE_DESIGN.md](./DATABASE_DESIGN.md)

---

## 1. Conventions

### 1.1 Transport rules

- All endpoints except `POST /auth/register`, `POST /auth/login`, `POST /auth/refresh`, and `GET /health` require `Authorization: Bearer <accessToken>` unless noted.
- All space endpoints additionally require an active membership; the server derives `spaceId`, actor slot, and role from the session. **No request body accepts `spaceId`, `ownerMemberId`, or `createdBy`.** Scope is requested explicitly as `SHARED`, `PERSONAL_A`, or `PERSONAL_B` (write) or `COMBINED | SHARED | PERSONAL_A | PERSONAL_B` (filter).
- JSON property names are `camelCase`. Unknown body properties are stripped by validation.
- **Money** is a decimal string with exactly 2 decimals: `"5000000.00"`. Never a JSON number. Requests accept `"5000000"`, `"5000000.00"`, or `"5000000.5"` and normalize; amounts required positive must be `> 0`.
- **Dates**: `YYYY-MM-DD` (no timezone). **Timestamps**: ISO-8601 UTC (`2026-12-18T08:00:00.000Z`). **Month**: `YYYY-MM`.
- Percentages in responses are decimal strings with 1 decimal (`"86.7"`) or `null` when undefined (division by zero).
- Lists: `{ "data": [...], "meta": { "page": 1, "pageSize": 20, "total": 120, "totalPages": 6 } }` unless a different structure is documented (activity uses cursor pagination; budgets/shopping include a `summary`). Single resources return the object directly; creation returns `201`, updates `200`, deletes `204`.

### 1.2 Error envelope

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
- Resources outside the caller's space return `404 NOT_FOUND` (no existence leak). In-space writes forbidden by scope/ownership return `403 FORBIDDEN_SCOPE` / `FORBIDDEN_ACCOUNT` / `FORBIDDEN_ROLE`.
- `409` = state conflict; `422` = semantic/business validation failure; `429` = rate limit (`Retry-After` header); `500 INTERNAL_ERROR` is generic.

### 1.3 Error code index

| HTTP | Code                                                                                                                       | When                                        |
| ---: | -------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
|  401 | `UNAUTHENTICATED`, `TOKEN_EXPIRED`, `INVALID_CREDENTIALS`, `REFRESH_TOKEN_INVALID`                                         | Auth failures                               |
|  403 | `FORBIDDEN_ROLE`, `FORBIDDEN_SCOPE`, `FORBIDDEN_ACCOUNT`                                                                   | Actor lacks role/ownership/account access   |
|  404 | `NOT_FOUND`                                                                                                                | Missing or out-of-space resource            |
|  409 | `EMAIL_TAKEN`, `ALREADY_IN_SPACE`, `SPACE_REQUIRED`, `SPACE_FULL`                                                          | Account/space state                         |
|  409 | `ACCOUNT_HAS_ACTIVITY`, `CATEGORY_IN_USE`                                                                                  | Delete blocked; archive instead             |
|  409 | `EXPENSE_HAS_REFUNDS`, `TRANSACTION_LINKED`, `TRANSACTION_LINKED_TO_SHOPPING_ITEM`                                         | Transaction delete blocked                  |
|  409 | `TRANSFER_LINKED_TO_SAVINGS`                                                                                               | Edit/delete savings-owned transfer directly |
|  409 | `BUDGET_EXISTS`                                                                                                            | Second active budget for same scope/month   |
|  409 | `SAVINGS_GOAL_HAS_CONTRIBUTIONS`, `GOAL_BALANCE_CONFLICT`, `SAVINGS_GOAL_ALREADY_LINKED`                                   | Savings/goal state conflicts                |
|  409 | `EVENT_EXPENSE_LINKED`, `TRANSACTION_ALREADY_LINKED`                                                                       | Event cost link conflicts                   |
|  409 | `SHOPPING_ITEM_ALREADY_PURCHASED`, `SHOPPING_ITEM_NOT_PLANNED`, `SHOPPING_ITEM_NOT_PURCHASED`, `SHOPPING_ITEM_HAS_REFUNDS` | Shopping purchase/revert/delete state       |
|  409 | `RECURRING_HAS_OCCURRENCES`, `RECURRING_ENDED`, `CONCURRENT_MODIFICATION`                                                  | Recurring/concurrency                       |
|  422 | `VALIDATION_ERROR`                                                                                                         | Schema/format validation                    |
|  422 | `UNSUPPORTED_CURRENCY`, `CATEGORY_KIND_MISMATCH`, `CATEGORY_SYSTEM_PROTECTED`                                              | Configuration semantics                     |
|  422 | `REFUND_ORIGINAL_INVALID`, `REFUND_EXCEEDS_ORIGINAL`                                                                       | Refund rules                                |
|  422 | `TRANSFER_SAME_ACCOUNT`, `ACCOUNT_ARCHIVED`, `ACCOUNT_GOAL_SCOPE_MISMATCH`                                                 | Account/transfer semantics                  |
|  422 | `INSUFFICIENT_GOAL_BALANCE`, `ANNUAL_GOAL_INVALID_DATES`, `GOAL_INVALID_COUNT`                                             | Goals                                       |
|  422 | `EVENT_LINK_INVALID`, `EVENT_TIME_INVALID`                                                                                 | Event invariants                            |
|  422 | `SHOPPING_SCOPE_MISMATCH`                                                                                                  | Event/goal scope mismatch                   |
|  422 | `RECURRING_RULE_LOCKED`                                                                                                    | Schedule edit after occurrences exist       |
|  422 | `ATTACHMENT_LIMIT_REACHED`, `ATTACHMENT_TYPE_NOT_ALLOWED`; 413 `ATTACHMENT_TOO_LARGE`                                      | Uploads                                     |
|  429 | `RATE_LIMITED`                                                                                                             | Throttling                                  |
|  500 | `INTERNAL_ERROR`                                                                                                           | Unexpected failure                          |

### 1.4 Scope semantics reference

| API `scope` (write) | Stored `ownerMemberId` | Actor allowed to write |
| ------------------- | ---------------------- | ---------------------- |
| `SHARED`            | `NULL`                 | Both members           |
| `PERSONAL_A`        | Member in slot A       | Slot A only            |
| `PERSONAL_B`        | Member in slot B       | Slot B only            |

Every write referencing an account requires the account to be a shared account or a personal account owned by the actor. `COMBINED` is valid only for read filters and means all scopes.

---

## 2. Authentication and Profile

### `POST /auth/register`

Body: `{ "email": "alex@example.com", "password": "••••••••••", "displayName": "Alex" }`

- Creates user; sets refresh cookie; returns `201`:

```json
{
  "user": {
    "id": "uuid",
    "email": "alex@example.com",
    "displayName": "Alex",
    "timezone": "Asia/Ho_Chi_Minh",
    "locale": "en"
  },
  "accessToken": "eyJ...",
  "expiresIn": 900
}
```

Errors: `422 VALIDATION_ERROR`, `409 EMAIL_TAKEN`, `429 RATE_LIMITED`.

### `POST /auth/login`

Body: `{ "email", "password" }` → `200` same shape as register. Generic `401 INVALID_CREDENTIALS` for wrong email or password. New refresh-token family + cookie.

### `POST /auth/refresh`

No body; refresh cookie required. Rotates token, returns `200 { "accessToken", "expiresIn": 900 }` and sets a new refresh cookie. Reuse of a revoked token → `401 REFRESH_TOKEN_INVALID` and family revoked; cookie cleared.

### `POST /auth/logout` → `204`, revokes current family, clears cookie.

### `POST /auth/logout-all` (auth) → `204`, revokes all families for the user, clears cookie.

### `GET /auth/me` (auth)

```json
{
  "user": {
    "id": "uuid",
    "email": "alex@example.com",
    "displayName": "Alex",
    "timezone": "Asia/Ho_Chi_Minh",
    "locale": "en"
  },
  "membership": {
    "spaceId": "uuid",
    "memberId": "uuid",
    "slot": "A",
    "role": "OWNER",
    "spaceName": "Our Home"
  }
}
```

`membership` is `null` when the user has not created or joined a space.

### `PATCH /users/me` (auth)

Body: any of `{ "displayName", "timezone" (IANA), "locale" }` → `200` user. Email change is out of scope for v1.

### `POST /auth/change-password` (auth)

Body: `{ "currentPassword", "newPassword" }` → `204`; revokes all refresh families except the current one.

---

## 3. Couple Spaces, Invites and Activity

### `POST /spaces`

Body: `{ "name": "Our Home", "timezone": "Asia/Ho_Chi_Minh" }` → `201` SpaceDetail. Creates space, owner membership in slot A, seeds the 15 default categories — all in one transaction. Errors: `409 ALREADY_IN_SPACE`.

### `GET /spaces/current`

```json
{
  "id": "uuid",
  "name": "Our Home",
  "defaultCurrency": "VND",
  "timezone": "Asia/Ho_Chi_Minh",
  "members": [
    {
      "memberId": "uuid",
      "userId": "uuid",
      "displayName": "Alex",
      "email": "alex@example.com",
      "slot": "A",
      "role": "OWNER",
      "joinedAt": "…"
    },
    {
      "memberId": "uuid",
      "userId": "uuid",
      "displayName": "Jamie",
      "email": "jamie@example.com",
      "slot": "B",
      "role": "MEMBER",
      "joinedAt": "…"
    }
  ],
  "invite": { "active": true, "expiresAt": "2026-12-25T…" },
  "stats": { "accounts": 4, "activeEvents": 3, "activeGoals": 2, "shoppingPlanned": 5 }
}
```

`invite` metadata is visible to both members; the raw code is never returned again after generation.

### `POST /spaces/current/invite` (OWNER) → `201 { "code": "K7M4P9QX2D", "expiresAt": "…" }` (7 days). Invalidates any previous code.

### `DELETE /spaces/current/invite` (OWNER) → `204`.

### `POST /spaces/join`

Body: `{ "code": "K7M4P9QX2D" }` → `201` SpaceDetail. Locks space; verifies code hash, expiry, member count < 2, and caller has no membership; inserts member in slot B with `MEMBER`; clears invite; logs activity. Errors: `409 ALREADY_IN_SPACE`, `409 SPACE_FULL`, `422 VALIDATION_ERROR` (invalid/expired code uses same generic message "Invite code is invalid or expired"). Rate limited.

### `PATCH /spaces/current` (OWNER)

Body: `{ "name"?, "timezone"? }` → `200` SpaceDetail.

### `GET /activity`

Query: `cursor` (opaque), `limit` (default 30, max 100), `actorUserId?`, `entityType?`.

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

System-generated entries have `actor: null`. Both members can read all space activity.

---

## 4. Categories

| Method & path                                                | Auth   | Description                                                                                                                                                     |
| ------------------------------------------------------------ | ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /categories?kind=INCOME\|EXPENSE&includeArchived=false` | member | List categories ordered by `sortOrder`, `name`. Returns `{ data: Category[] }`.                                                                                 |
| `POST /categories`                                           | member | Body `{ kind, name, icon?, color? }` → `201 Category` (custom). Duplicate name (case-insensitive) within kind → `409`.                                          |
| `PATCH /categories/:id`                                      | member | Body `{ name?, icon?, color?, isArchived? }` → `200`. Archiving a system category → `422 CATEGORY_SYSTEM_PROTECTED`. Unarchive allowed.                         |
| `DELETE /categories/:id`                                     | member | Custom + no referencing transactions/templates/budgets/events/savings goals → `204`; otherwise `409 CATEGORY_IN_USE`; system → `422 CATEGORY_SYSTEM_PROTECTED`. |

`Category`: `{ id, kind, name, icon, color, isSystem, isArchived, sortOrder }`. Archived categories remain on historical records but are excluded from new-entry selectors.

---

## 5. Accounts and Transfers

### 5.1 Accounts

| Method & path                                              | Description                                                                                                                                                                   |
| ---------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /accounts?scope=COMBINED&type=&includeArchived=false` | `{ data: Account[], summary: { totalBalance, liquidBalance } }`; balances computed (F1).                                                                                      |
| `POST /accounts`                                           | Body `{ name, type, scope, openingBalance, color?, icon?, notes? }` → `201 Account`. `scope` must be `SHARED` or actor's personal scope; `openingBalance` any signed decimal. |
| `GET /accounts/:id`                                        | `AccountDetail` with balance composition.                                                                                                                                     |
| `PATCH /accounts/:id`                                      | Body `{ name?, color?, icon?, notes?, openingBalance?, isArchived? }` → `200`. `type` and `scope` immutable. Archiving sets `archivedAt`; unarchiving allowed.                |
| `DELETE /accounts/:id`                                     | Only when no transactions, transfers, recurring rules, savings goals or contributions reference it → `204`; else `409 ACCOUNT_HAS_ACTIVITY`.                                  |
| `GET /accounts/:id/activity?from=&to=&page=&pageSize=`     | Unified ledger timeline.                                                                                                                                                      |

**Account**

```json
{
  "id": "uuid",
  "name": "Shared Bank",
  "type": "BANK",
  "scope": "SHARED",
  "ownerMemberId": null,
  "openingBalance": "50000000.00",
  "currency": "VND",
  "balance": "25400000.00",
  "color": "#4F7DF3",
  "icon": "landmark",
  "notes": null,
  "isArchived": false,
  "archivedAt": null,
  "createdAt": "…",
  "updatedAt": "…"
}
```

**AccountDetail** adds:

```json
"composition": { "openingBalance": "50000000.00", "income": "30000000.00", "refunds": "2000000.00", "expenses": "12000000.00", "transfersIn": "15000000.00", "transfersOut": "47700000.00", "currentBalance": "25400000.00" },
"activityCount": 42
```

`GET /accounts/:id/activity` item:

```json
{
  "kind": "TRANSACTION",
  "id": "uuid",
  "businessDate": "2026-12-03",
  "subtype": "EXPENSE",
  "amount": "12000000.00",
  "direction": "OUT",
  "description": "Groceries",
  "category": { "id": "uuid", "name": "Food", "icon": "utensils", "color": "#F59E0B" },
  "transfer": null,
  "counterpartyAccount": null,
  "counterpartyName": null,
  "runningBalance": "48000000.00",
  "createdAt": "…"
}
```

For transfers: `kind = "TRANSFER"`, `subtype = purpose`, `direction = "OUT" | "IN"`, `counterpartyAccount = { id, name }`; `direction = "IN"` for a transfer whose `toAccountId` is this account. `runningBalance` is computed in chronological order across the full history, with the requested filter range applied only to returned rows; the first returned row includes the opening running balance implicitly via its own `runningBalance`.

### 5.2 Transfers

| Method & path                                                | Description                                                                                                                                                                                           |
| ------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /transfers?accountId=&scope=&from=&to=&page=&pageSize=` | Page of transfers (non-deleted).                                                                                                                                                                      |
| `POST /transfers`                                            | Body `{ fromAccountId, toAccountId, amount, transferDate, description?, scope? }` → `201 Transfer`. `scope` defaults to source account scope; if provided must be `SHARED` or actor's personal scope. |
| `PATCH /transfers/:id`                                       | Body `{ amount?, transferDate?, description?, scope?, fromAccountId?, toAccountId? }` → `200`; both accounts must remain accessible/different; blocked for savings-linked transfers.                  |
| `DELETE /transfers/:id`                                      | `204`; `409 TRANSFER_LINKED_TO_SAVINGS` if linked to a contribution.                                                                                                                                  |

`Transfer`: `{ id, amount, currency, transferDate, description, scope, purpose, fromAccount: { id, name, type }, toAccount: { id, name, type }, createdBy, createdAt, updatedAt }`.
Errors: `422 TRANSFER_SAME_ACCOUNT`, `422 VALIDATION_ERROR`, `403 FORBIDDEN_ACCOUNT`, `409 TRANSFER_LINKED_TO_SAVINGS`, `422 ACCOUNT_ARCHIVED` when a referenced account is archived.

---

## 6. Transactions, Refunds and Attachments

### 6.1 List transactions

`GET /transactions`
Query: `from?`, `to?` (inclusive date range), `type?` (`INCOME|EXPENSE|REFUND`), `scope=COMBINED|SHARED|PERSONAL_A|PERSONAL_B`, `categoryId?`, `accountId?`, `createdByUserId?`, `minAmount?`, `maxAmount?`, `search?` (≥2 chars, matches description), `linkedEventId?`, `sort=date_desc|date_asc|amount_desc|amount_asc` (default `date_desc`), `page=1`, `pageSize=20` (max 100).
Returns paginated `TransactionListItem[]`:

```json
{
  "id": "uuid",
  "type": "EXPENSE",
  "amount": "12000000.00",
  "currency": "VND",
  "transactionDate": "2026-12-03",
  "description": "Monthly groceries",
  "scope": "SHARED",
  "account": { "id": "uuid", "name": "Shared Bank", "type": "BANK" },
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
  "createdAt": "…",
  "updatedAt": "…",
  "links": {
    "originalTransactionId": null,
    "recurringRuleId": null,
    "eventId": null,
    "shoppingItemId": null
  }
}
```

For non-expense rows, `refundedAmount`/`remainingRefundable` are `null`. For refunds, `links.originalTransactionId` is set and `amount` is positive.

### 6.2 Create transaction

`POST /transactions` (optional `?dryRun=true`)
Body:

```json
{
  "type": "EXPENSE",
  "amount": "12000000.00",
  "categoryId": "uuid",
  "transactionDate": "2026-12-03",
  "scope": "SHARED",
  "accountId": "uuid",
  "description": "Monthly groceries",
  "notes": null
}
```

- `type` is `INCOME` or `EXPENSE` (refunds use the refund endpoint).
- Validation: `description` 1–200 chars; `notes` ≤ 2000 chars; the category must match the transaction type (`422 CATEGORY_KIND_MISMATCH`); the account must exist, be active, belong to the same space and be usable by the actor (`403 FORBIDDEN_ACCOUNT` / `422 ACCOUNT_ARCHIVED`); the scope must be writable by the actor (`403 FORBIDDEN_SCOPE`).
- **Normal response `201 TransactionDetail`** (see 6.3). If the movement makes the account balance negative, the response includes a top-level `"warnings": [{ "code": "ACCOUNT_NEGATIVE", "message": "…", "projectedBalance": "-2000000.00" }]` (not an error).
- **`?dryRun=true`** (`200`): performs all validation without writing and returns `{ "valid": true, "warnings": [...], "projectedAccountBalance": "-2000000.00" }`. Used by the UI before confirming an overdraft.

### 6.3 Get transaction detail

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
  "scope": "SHARED",
  "ownerMemberId": null,
  "account": {
    "id": "uuid",
    "name": "Shared Bank",
    "type": "BANK",
    "scope": "SHARED",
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
      "createdAt": "…"
    }
  ],
  "attachments": [
    {
      "id": "uuid",
      "originalName": "receipt.pdf",
      "mimeType": "application/pdf",
      "sizeBytes": 102400,
      "createdAt": "…"
    }
  ],
  "links": {
    "originalTransaction": null,
    "recurring": null,
    "event": { "id": "uuid", "title": "Da Lat Trip", "expenseLineId": "uuid" },
    "shoppingItem": { "id": "uuid", "name": "Laptop" }
  },
  "createdBy": { "userId": "uuid", "displayName": "Alex" },
  "createdAt": "…",
  "updatedAt": "…",
  "deletedAt": null
}
```

`remainingRefundable` = original amount − active refunds (only for `EXPENSE`). For `REFUND`, `links.originalTransaction = { id, description, amount, transactionDate }`. For `INCOME`, refund fields are `null`.

### 6.4 Update / delete transaction

- `PATCH /transactions/:id` — editable fields: `amount?`, `categoryId?`, `transactionDate?`, `description?`, `notes?`. `type`, `scope`, `accountId` are immutable after creation (delete and re-create to move funds or change ownership).
  - If the transaction has active refunds: `amount` must be ≥ `refundedAmount`; `categoryId` cannot change (refunds mirror category); other fields editable.
  - If linked to a shopping item: an `amount` change also updates `shoppingItem.actualPrice` in the same transaction.
  - Returns `200 TransactionDetail` (with `warnings` if applicable).
- `DELETE /transactions/:id` → `204`; soft delete. Blocked:
  - `409 EXPENSE_HAS_REFUNDS` for an original expense with active refunds.
  - `409 TRANSACTION_LINKED` when linked to an active event cost line (unlink first).
  - `409 TRANSACTION_LINKED_TO_SHOPPING_ITEM` when it is a purchase transaction (use revert purchase).
  - Refunds themselves can be deleted freely (restores refundable capacity). Recurring-generated transactions can be deleted; the occurrence row remains so they are never regenerated.
- Updating/deleting also requires the actor to satisfy the record's scope and funding-account ownership (including shared records funded from a personal account — only that account's owner may modify them).

### 6.5 Refunds

`POST /transactions/:id/refunds`
Body: `{ "amount": "2000000.00", "transactionDate": "2026-12-05", "description": "Refund: Monthly groceries" }` (`description` optional, defaults to `"Refund: " + original.description`, max 200).

- `:id` must be an active `EXPENSE`. Result `201 TransactionDetail` of the **refund** record (or `{ refund, original }`):

```json
{
  "refund": {
    "id": "uuid",
    "amount": "2000000.00",
    "currency": "VND",
    "transactionDate": "2026-12-05",
    "description": "Refund: Monthly groceries",
    "scope": "SHARED",
    "category": { "…": "copied" },
    "account": { "…": "copied" },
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

- Rules: amount > 0 and ≤ original.amount − active refunds; original active and `EXPENSE`; original locked `FOR UPDATE`; refund copies scope/category/account/currency; date may be any valid date (not restricted to original month); cannot exceed remaining; actor must satisfy write predicate for the original expense (since the refund credits the same account).
- Errors: `422 REFUND_ORIGINAL_INVALID`, `422 REFUND_EXCEEDS_ORIGINAL`, `403 FORBIDDEN_SCOPE`/`FORBIDDEN_ACCOUNT`, `404`.
- Refund deletion uses `DELETE /transactions/:id` on the refund id.

### 6.6 Attachments

| Method & path             | Description                                                                                                                                                                                                   |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /attachments`       | `multipart/form-data`: `file` (≤ 5 MB; JPEG/PNG/WebP/PDF verified by magic bytes), `ownerType` (`TRANSACTION                                                                                                  | EVENT`), `ownerId`. Actor must have write access to the owner (transaction ledger predicate or event write access). Max 5 active attachments per owner. → `201 Attachment`. |
| `GET /attachments/:id`    | Streams file bytes with `Content-Type` from validated MIME, `Content-Disposition: attachment; filename="…"`, `X-Content-Type-Options: nosniff`. Any space member may download attachments of visible records. |
| `DELETE /attachments/:id` | Soft delete metadata → `204`; actor needs write access to the owner.                                                                                                                                          |

`Attachment`: `{ id, originalName, mimeType, sizeBytes, ownerType, ownerId, uploadedBy, createdAt }`. Storage keys are never exposed.
Errors: `413 ATTACHMENT_TOO_LARGE`, `422 ATTACHMENT_TYPE_NOT_ALLOWED`, `422 ATTACHMENT_LIMIT_REACHED`.

---

## 7. Budgets

### `GET /budgets?year=2026&month=12&scope=COMBINED`

`year` and `month` required. Returns active budgets for the month (filtered by scope when not `COMBINED`) plus a cross-budget summary:

```json
{
  "data": [
    {
      "id": "uuid",
      "year": 2026,
      "month": 12,
      "scope": "SHARED",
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
          "category": { "id": "uuid", "name": "Household", "icon": "home", "color": "#A78BFA" },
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
      "createdBy": { "userId": "uuid", "displayName": "Alex" },
      "createdAt": "…",
      "updatedAt": "…"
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

Status per item/budget: `OK` (<80%), `WARNING` (80%–100% inclusive), `OVER` (>100%). `summary` is `null` when no budgets exist for the filter. Utilisation is `null` only when planned = 0 (cannot occur for valid budgets).

### `POST /budgets`

```json
{
  "scope": "SHARED",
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

→ `201 Budget`. Rules: scope writable by actor; at least one item; no duplicate categories; each category must be an active (non-archived) `EXPENSE` category; amounts > 0; one active budget per scope/month → `409 BUDGET_EXISTS`.

### `GET /budgets/:id` → `200 Budget` (same shape as list item).

### `PATCH /budgets/:id`

Body `{ "notes"?, "items"? }` → `200 Budget`. If `items` is present it fully replaces the existing item set atomically (at least one, same rules). `scope`, `year`, `month` are immutable; delete and recreate to change them.

### `DELETE /budgets/:id` → `204` (soft delete).

---

## 8. Annual Goals

### Annual goal DTO

```json
{
  "id": "uuid",
  "planYear": 2027,
  "scope": "SHARED",
  "title": "Save 120,000,000 in 2027",
  "description": "Household safety net",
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
  "createdBy": { "userId": "uuid", "displayName": "Alex" },
  "createdAt": "…",
  "updatedAt": "…"
}
```

- `AMOUNT`: `targetAmount` > 0, `targetCount = null`, `currentCount = 0`; `currentAmount` = net contributions to linked savings goals with `contributionDate` in `[startDate, deadline]`; progress = F8. May exceed 100%.
- `COUNT`: `targetCount` > 0, `currentCount` 0..targetCount, `targetAmount = null`, `currentAmount = null`, `monthlyAllocationAmount = null`, `effectiveMonthlyAllocation = null`, `requiredMonthlyAmount = null`, progress = count/target.
- `effectiveMonthlyAllocation` = stored override or `round(targetAmount / monthsInPeriod, 2)` (F9). `requiredMonthlyAmount` = F10 (remaining / inclusive calendar months from `max(today, startDate)` through deadline; `null` if deadline passed; `"0.00"` if remaining ≤ 0).

### Endpoints

| Method & path                                                | Description                                                                                                                                                                                                                                                                                                                                                                 |
| ------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /annual-goals?year=2027&scope=COMBINED&status=&metric=` | `{ data: AnnualGoal[], summary: { annualSavingsTarget, actualAnnualSavings, annualSavingsProgressPercent, goalCount } }`. `actualAnnualSavings` follows F12 period rules; `summary` uses requested scope.                                                                                                                                                                   |
| `POST /annual-goals`                                         | Body below → `201 AnnualGoal`.                                                                                                                                                                                                                                                                                                                                              |
| `GET /annual-goals/:id`                                      | `AnnualGoal` + `linkedContributions`: last 50 net contribution rows across linked goals (date, goal name, direction, amount) for context.                                                                                                                                                                                                                                   |
| `PATCH /annual-goals/:id`                                    | Edits any of `title, description, category, targetAmount/targetCount, startDate, deadline, planYear, monthlyAllocationAmount, status, savingsGoalIds`. `metric` immutable. `savingsGoalIds` (AMOUNT only) replaces the linked set: removed goals detach; added goals must be active, same scope, and not linked to another annual goal (`409 SAVINGS_GOAL_ALREADY_LINKED`). |
| `POST /annual-goals/:id/count-progress`                      | COUNT goals only. Body `{ "currentCount": 2, "note": "Da Lat trip completed" }` → `200 AnnualGoal`; integer 0..targetCount.                                                                                                                                                                                                                                                 |
| `DELETE /annual-goals/:id`                                   | Soft delete → `204`; linked savings goals are detached.                                                                                                                                                                                                                                                                                                                     |

Create body:

```json
{
  "scope": "SHARED",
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

For COUNT send `targetCount` instead of `targetAmount` and omit `monthlyAllocationAmount`/`savingsGoalIds`.
Rules: `startDate` and `deadline` must both fall inside `planYear`, `startDate ≤ deadline`; `planYear` 2000–2100. Changing `planYear` requires dates inside it. Errors: `422 ANNUAL_GOAL_INVALID_DATES`, `422 GOAL_INVALID_COUNT`, `409 SAVINGS_GOAL_ALREADY_LINKED`.

---

## 9. Savings Goals and Contributions

### DTOs

```json
// SavingsGoal
{ "id": "uuid", "name": "Emergency Fund", "type": "EMERGENCY", "scope": "SHARED",
  "targetAmount": "60000000.00", "currency": "VND",
  "currentBalance": "10000000.00", "remainingAmount": "50000000.00", "progressPercent": "16.7",
  "startDate": "2026-12-01", "deadline": "2027-12-31",
  "monthlyNeeded": "3846154.00", "status": "ACTIVE",
  "account": { "id": "uuid", "name": "Emergency Fund — Savings", "type": "SAVINGS", "scope": "SHARED", "balance": "10000000.00", "isArchived": false },
  "linkedAnnualGoal": { "id": "uuid", "title": "Save 120,000,000 in 2027", "planYear": 2027 },
  "notes": null, "createdBy": { "userId": "uuid", "displayName": "Alex" }, "createdAt": "…", "updatedAt": "…" }

// SavingsContribution
{ "id": "uuid", "goalId": "uuid", "direction": "CONTRIBUTE", "amount": "10000000.00",
  "contributionDate": "2026-12-18", "note": "December top-up",
  "fromAccount": { "id": "uuid", "name": "Shared Bank", "type": "BANK" },
  "toAccount": { "id": "uuid", "name": "Emergency Fund — Savings", "type": "SAVINGS" },
  "transferId": "uuid", "runningBalance": "10000000.00",
  "createdBy": { "userId": "uuid", "displayName": "Alex" }, "createdAt": "…" }
```

- `currentBalance` = Σ CONTRIBUTE − Σ WITHDRAW (non-deleted). `remainingAmount = max(0, targetAmount − currentBalance)`. `progressPercent = currentBalance / targetAmount × 100`. `monthlyNeeded`: `null` if `deadline` is null or before today; otherwise `ceil(max(0, targetAmount − currentBalance) / monthsRemaining)`, where `monthsRemaining` counts **inclusive calendar months from the current month through the deadline month** in the space timezone, rounded **up** to a whole VND and serialized with 2 decimals (`"3846154.00"` in the example: 50,000,000 over 13 months, Dec 2026–Dec 2027). It is `"0.00"` when `targetAmount ≤ currentBalance`.
- `runningBalance` in a contribution row = chronological balance immediately after that row, ordered by `(contributionDate, createdAt, id)`.

### Endpoints

| Method & path                                                               | Description                                                                                                                                                                                                             |
| --------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /savings-goals?scope=COMBINED&status=&annualGoalId=`                   | `{ data: SavingsGoal[], summary: { totalBalance, totalTarget, activeCount } }`.                                                                                                                                         |
| `POST /savings-goals`                                                       | Body below → `201 SavingsGoal`.                                                                                                                                                                                         |
| `GET /savings-goals/:id`                                                    | `SavingsGoal` + `linkedAccount` (full account) + `recentContributions` (last 10) + `annualGoal` details.                                                                                                                |
| `PATCH /savings-goals/:id`                                                  | Body `{ name?, type?, targetAmount?, startDate?, deadline?, status?, notes?, annualGoalId? (nullable), accountId?                                                                                                       | newAccountName? }`→`200`. `scope` immutable. Changing account is allowed only while no non-deleted contributions exist (`409 SAVINGS_GOAL_HAS_CONTRIBUTIONS`otherwise); new account must be/created as`SAVINGS`in the same scope.`annualGoalId` must be same scope (AMOUNT goals only) and not already linked to another annual goal. |
| `DELETE /savings-goals/:id`                                                 | `204` only when zero non-deleted contributions exist; else `409 SAVINGS_GOAL_HAS_CONTRIBUTIONS`. Use `PATCH status: "CANCELLED"` to close a goal with history.                                                          |
| `POST /savings-goals/:id/contributions`                                     | Create contribution or withdrawal → `201 { contribution: SavingsContribution, goal: { id, currentBalance, progressPercent, remainingAmount } }`.                                                                        |
| `GET /savings-goals/:id/contributions?direction=&from=&to=&page=&pageSize=` | Paginated contributions with `runningBalance`.                                                                                                                                                                          |
| `PATCH /savings-contributions/:id`                                          | Body `{ amount?, contributionDate?, note?, fromAccountId? (CONTRIBUTE only), toAccountId? (WITHDRAW only) }` → `200 { contribution, goal }`. Direction and goal immutable. Validates chronological balances (F7/BR-17). |
| `DELETE /savings-contributions/:id`                                         | Soft-deletes contribution + linked transfer together after validating remaining chronological balances → `204`.                                                                                                         |

**Create savings goal**

```json
{
  "scope": "SHARED",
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

- If both `accountId` and `newAccountName` are null/omitted, the API creates a `SAVINGS` account named `"<name> — Savings"` in the same scope with opening balance `"0.00"`.
- `accountId` must reference an accessible, non-archived `SAVINGS` account in the same space whose scope matches the goal scope (`422 ACCOUNT_GOAL_SCOPE_MISMATCH`).
- `deadline` optional but if provided ≥ `startDate`.

**Create contribution / withdrawal**

```json
// Contribution
{ "direction": "CONTRIBUTE", "amount": "10000000.00", "contributionDate": "2026-12-18",
  "fromAccountId": "uuid", "note": "December top-up" }
// Withdrawal
{ "direction": "WITHDRAW", "amount": "2000000.00", "contributionDate": "2026-12-20",
  "toAccountId": "uuid", "note": "Car repair" }
```

- Contribution: `fromAccountId` required and usable by actor, active, same space, not equal to the goal's linked account. Creates `Transfer(purpose = SAVINGS_CONTRIBUTION, from = fromAccountId, to = goal.accountId, scope = goal.scope, ownerMemberId = goal.ownerMemberId)`.
- Withdrawal: `toAccountId` required and usable by actor, active, same space, not equal to the linked account. Amount ≤ current goal balance (`422 INSUFFICIENT_GOAL_BALANCE`). Creates `Transfer(purpose = SAVINGS_WITHDRAWAL, from = goal.accountId, to = toAccountId, scope = goal.scope)`.
- Goal row locked `FOR UPDATE`. A contribution may push the external source account below zero (overdraft is allowed). When the write leaves a referenced external account with a negative balance, the `201` response includes the same top-level `warnings[]` array as transactions (`ACCOUNT_NEGATIVE` with `projectedBalance`). There is no dry-run mode for savings in v1; the UI shows warnings from the save response.
- Writes touching a personal account require the actor to own that account.
- Errors: `422 INSUFFICIENT_GOAL_BALANCE`, `409 GOAL_BALANCE_CONFLICT`, `403 FORBIDDEN_ACCOUNT`, `422 ACCOUNT_ARCHIVED`, `422 VALIDATION_ERROR`.

---

## 10. Events

### DTOs

```json
// EventSummary (calendar/list)
{ "id": "uuid", "title": "Da Lat Trip", "category": "TRAVEL", "status": "PLANNED", "scope": "SHARED",
  "startAt": "2027-01-15T00:00:00.000Z", "endAt": "2027-01-17T10:00:00.000Z", "allDay": true,
  "location": "Da Lat", "reminderMinutesBefore": 1440,
  "participants": [{ "memberId": "uuid", "userId": "uuid", "displayName": "Alex", "slot": "A" }],
  "estimatedCost": "5000000.00", "actualCost": "0.00",
  "checklist": { "done": 2, "total": 5 }, "shoppingCount": 2 }

// EventDetail = EventSummary +
{ "description": "Weekend getaway", "notes": "Book before Dec 30",
  "costLines": [{
    "id": "uuid", "title": "Accommodation", "category": { "id": "uuid", "name": "Travel", "icon": "plane", "color": "#A78BFA" },
    "plannedAmount": "2000000.00", "actualAmount": "2000000.00", "variance": "0.00",
    "transaction": { "id": "uuid", "type": "EXPENSE", "amount": "2000000.00", "refundedAmount": "0.00", "transactionDate": "2027-01-10", "description": "Hotel", "account": { "id": "uuid", "name": "Shared Bank" } },
    "notes": null, "sortOrder": 0
  }],
  "totals": { "estimatedCost": "5000000.00", "actualCost": "4700000.00", "variance": "300000.00", "utilizationPercent": "94.0" },
  "scheduleItems": [{ "id": "uuid", "title": "Check in", "startAt": "…", "endAt": null, "location": "Hotel", "notes": null, "sortOrder": 0 }],
  "checklistItems": [{ "id": "uuid", "title": "Book hotel", "isDone": true, "assignedMember": { "memberId": "uuid", "displayName": "Alex" }, "dueDate": "2027-01-01", "sortOrder": 0 }],
  "shoppingItems": [{ "id": "uuid", "name": "Sunscreen", "status": "PLANNED", "estimatedPrice": "200000.00", "actualPrice": null, "plannedPurchaseDate": "2027-01-12", "priority": "MEDIUM" }],
  "attachments": [{ "id": "uuid", "originalName": "booking.pdf", "mimeType": "application/pdf", "sizeBytes": 102400, "createdAt": "…" }],
  "createdBy": { "userId": "uuid", "displayName": "Alex" }, "createdAt": "…", "updatedAt": "…" }
```

- `lineActual` = linked transaction amount − active refunds of that transaction; 0 if unlinked. `actualAmount` on a line is `lineActual`; `variance = plannedAmount − lineActual` (positive = under budget). `totals.variance = estimatedCost − actualCost`. `totals.utilizationPercent = actualCost / estimatedCost × 100` (null if estimated = 0). Total actual may be negative only in pathological refund scenarios and is not clamped.
- `estimatedCost = Σ plannedAmount`; `actualCost = Σ lineActual`.

### Endpoints

| Method & path                                                                    | Description                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| -------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /events?from=&to=&scope=COMBINED&category=&status=&participantMemberId=&q=` | Events overlapping `[from, to)` (`startAt < to AND endAt > from`) ordered by `startAt`; provide both or defaults to current month in space timezone. Returns `{ data: EventSummary[] }`.                                                                                                                                                                                                                                                     |
| `POST /events`                                                                   | Body below → `201 EventDetail`.                                                                                                                                                                                                                                                                                                                                                                                                              |
| `GET /events/:id`                                                                | `200 EventDetail`.                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `PATCH /events/:id`                                                              | Body `{ title?, description?, location?, category?, startAt?, endAt?, allDay?, status?, reminderMinutesBefore?, notes?, participantMemberIds? }` → `200 EventDetail`. `scope` immutable. If `participantMemberIds` is present it replaces the participant set: shared events must keep 1–2 participants; personal events may include only the owner slot as participant. Defaults on creation: shared → both members, personal → owner only. |
| `DELETE /events/:id`                                                             | `204` soft delete; detaches shopping items (`eventId → null`), keeps all linked transactions; activity logged.                                                                                                                                                                                                                                                                                                                               |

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
  "scope": "SHARED",
  "status": "PLANNED",
  "reminderMinutesBefore": 1440,
  "notes": null,
  "participantMemberIds": ["memberA-uuid", "memberB-uuid"],
  "estimatedBudget": "5000000.00"
}
```

- Either `costLines` (`[{ title, categoryId?, plannedAmount, notes? }]`) or `estimatedBudget` (creates one line `title = "General"`, `plannedAmount = estimatedBudget`) may be supplied, not both. Neither → no cost lines.
- `endAt > startAt` (`422 EVENT_TIME_INVALID`); `reminderMinutesBefore` ∈ `{null, 0, 15, 60, 1440, 10080}`; category valid; `status` default `PLANNED`.
- Default participants: shared → both members; personal → owner.
- Writes require scope ownership (personal) / membership (shared).

### 10.1 Event cost lines

| Method & path                                 | Description                                                                                                                                                                                                                                                                                                                                                                             |
| --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /events/:id/expenses`                   | Body `{ title, categoryId?, plannedAmount, notes?, sortOrder? }` → `201 EventCostLine`. Category must be an active `EXPENSE` category.                                                                                                                                                                                                                                                  |
| `PATCH /event-expenses/:id`                   | Body `{ title?, categoryId?, plannedAmount?, notes?, sortOrder? }` → `200 EventCostLine`.                                                                                                                                                                                                                                                                                               |
| `DELETE /event-expenses/:id`                  | `204` only when no linked transaction; otherwise `409 EVENT_EXPENSE_LINKED` (unlink first).                                                                                                                                                                                                                                                                                             |
| `POST /event-expenses/:id/link-transaction`   | Body `{ transactionId }` → `200 EventCostLine`. Transaction must be active `EXPENSE`, same scope as event, not linked to any event line (`409 TRANSACTION_ALREADY_LINKED`); actor needs event write access (no account permission needed because ledger is unchanged).                                                                                                                  |
| `DELETE /event-expenses/:id/link`             | Unlinks the transaction (ledger unchanged) → `200 EventCostLine`.                                                                                                                                                                                                                                                                                                                       |
| `POST /event-expenses/:id/create-transaction` | Body `{ amount, categoryId?, accountId, transactionDate, description?, notes? }` → `201 { expenseLine, transaction }`. Creates an `EXPENSE` in the event's scope and links it atomically. `categoryId` required if the line has no category (otherwise defaults to line category); description defaults to line title. Account must be usable by actor; ledger write predicate applies. |

### 10.2 Event schedule items

| Method & path                | Description                                                                                  |
| ---------------------------- | -------------------------------------------------------------------------------------------- |
| `POST /events/:id/schedule`  | Body `{ title, startAt, endAt?, location?, notes?, sortOrder? }` → `201`. `endAt ≥ startAt`. |
| `PATCH /event-schedule/:id`  | Partial edit → `200`.                                                                        |
| `DELETE /event-schedule/:id` | `204`.                                                                                       |

Schedule timestamps may be any timezone-valid instants; UI displays them in the space timezone. For all-day multi-day events, itinerary items remain optional enhancements.

### 10.3 Event checklist items

| Method & path                 | Description                                                                                                                                                 |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /events/:id/checklist`  | Body `{ title, assignedMemberId?, dueDate?, sortOrder? }` → `201`. Assignee must be a space member; personal events may be assigned only to the owner slot. |
| `PATCH /event-checklist/:id`  | Body `{ title?, isDone?, assignedMemberId?, dueDate?, sortOrder? }` → `200`.                                                                                |
| `DELETE /event-checklist/:id` | `204`.                                                                                                                                                      |

---

## 11. Shopping Planner

### DTO

```json
{
  "id": "uuid",
  "name": "Laptop",
  "url": "https://…",
  "scope": "PERSONAL_A",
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
  "createdBy": { "userId": "uuid", "displayName": "Alex" },
  "createdAt": "…",
  "updatedAt": "…"
}
```

| Method & path                                                                                                                                                | Description                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /shopping-items?status=&scope=COMBINED&priority=&eventId=&savingsGoalId=&from=&to=&search=&sort=planned_asc\|priority_desc\|price_desc&page=&pageSize=` | `{ data: ShoppingItem[], meta, summary: { plannedEstimatedTotal, overdueCount, purchasedActualThisMonth } }`. `from`/`to` filter `plannedPurchaseDate`; overdue = `PLANNED` with date before today. `plannedEstimatedTotal` sums estimated prices of `PLANNED` items matching the scope/search filters.                                                                                                                                                                                                                |
| `POST /shopping-items`                                                                                                                                       | Body `{ scope, name, url?, estimatedPrice?, plannedPurchaseDate?, priority?, eventId?, savingsGoalId?, notes? }` → `201 ShoppingItem`. `eventId`/`savingsGoalId` must exist, be active and share the item's scope (`422 SHOPPING_SCOPE_MISMATCH`).                                                                                                                                                                                                                                                                     |
| `GET /shopping-items/:id`                                                                                                                                    | `200 ShoppingItem`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `PATCH /shopping-items/:id`                                                                                                                                  | While `PLANNED`: `{ name?, url?, estimatedPrice?, plannedPurchaseDate?, priority?, eventId?, savingsGoalId?, notes?, status? (PLANNED↔CANCELLED) }`. While `PURCHASED`: `{ name?, url?, estimatedPrice?, notes?, savingsGoalId?, actualPrice? }`; an `actualPrice` change updates the linked transaction in the same DB transaction (subject to refund cap and permissions, since it changes the ledger). While `CANCELLED`: may reopen to `PLANNED` or edit planning fields. `scope` immutable. → `200 ShoppingItem`. |
| `DELETE /shopping-items/:id`                                                                                                                                 | Soft delete only for `PLANNED` or `CANCELLED` items (`204`); a `PURCHASED` item returns `409 SHOPPING_ITEM_ALREADY_PURCHASED` (revert the purchase first).                                                                                                                                                                                                                                                                                                                                                             |
| `POST /shopping-items/:id/mark-purchased`                                                                                                                    | Body `{ actualPrice, accountId, categoryId, purchaseDate }` (all required; the web form prefills `purchaseDate` with today in the space timezone) → `200 { item: ShoppingItem, transaction: TransactionDetail }`.                                                                                                                                                                                                                                                                                                      |
| `POST /shopping-items/:id/revert-purchase`                                                                                                                   | → `200 { item: ShoppingItem }` reset to `PLANNED` (`actualPrice`, `transactionId`, `purchasedAt` cleared). Returns `409 SHOPPING_ITEM_NOT_PURCHASED` when the item is not `PURCHASED`, and `409 SHOPPING_ITEM_HAS_REFUNDS` when the linked expense has active refunds.                                                                                                                                                                                                                                                 |

**Mark purchased atomic rules**

- Locks the shopping item row. If `status = PURCHASED` or `transactionId` is set → `409 SHOPPING_ITEM_ALREADY_PURCHASED` (nothing is created). Only `PLANNED` items may be purchased; a `CANCELLED` item → `409 SHOPPING_ITEM_NOT_PLANNED`.
- `actualPrice > 0`; account usable by actor, active; category active `EXPENSE`; `purchaseDate` valid.
- Creates `EXPENSE` transaction: `scope = item.scope`, `accountId`, `categoryId`, `amount = actualPrice`, `transactionDate = purchaseDate`, `description = item.name` (truncated to 200), `createdBy = actor`.
- If `item.eventId` is set (event active): creates one `EventExpense` line `{ eventId, title = item.name, categoryId, plannedAmount = estimatedPrice ?? "0.00", transactionId, sortBy = next sortOrder }`. Event scope matches by prior validation.
- Updates item `status = PURCHASED`, `actualPrice`, `transactionId`, `purchasedAt = now()`; writes activity `shopping.purchased`; budget notifications triggered. All in one DB transaction.
- **Revert:** if linked transaction has active refunds → `409 SHOPPING_ITEM_HAS_REFUNDS`. Otherwise soft-delete the transaction, delete the event line created for it (if any), reset item, write activity. If the linked transaction was already soft-deleted somehow → still reset item (defensive).
- Editing a purchased item's `actualPrice` to a value below the already-refunded amount → `409 EXPENSE_HAS_REFUNDS` with details `refundedAmount`.

---

## 12. Recurring Transactions

### DTO

```json
{
  "id": "uuid",
  "scope": "PERSONAL_A",
  "type": "INCOME",
  "amount": "30000000.00",
  "currency": "VND",
  "category": { "id": "uuid", "name": "Salary", "kind": "INCOME" },
  "account": { "id": "uuid", "name": "Alex Bank", "type": "BANK" },
  "description": "Monthly salary",
  "notes": null,
  "frequency": "MONTHLY",
  "interval": 1,
  "startDate": "2027-01-31",
  "endDate": null,
  "nextOccurrenceDate": "2027-01-31",
  "isActive": true,
  "createdBy": { "userId": "uuid", "displayName": "Alex" },
  "createdAt": "…",
  "updatedAt": "…"
}
```

| Method & path                                                           | Description                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ----------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /recurring-transactions?includeInactive=true&scope=COMBINED&type=` | `{ data: RecurringRule[] }` ordered active first, next date ascending.                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `POST /recurring-transactions`                                          | Body `{ scope, type, amount, categoryId, accountId, description, notes?, frequency, interval, startDate, endDate? }` → `201 RecurringRule`. `type` ∈ `INCOME                                                                                                                                                                                                                                                                                                                                        | EXPENSE`; category kind matches; account usable by actor and active; `interval`1..12;`startDate`≥ today (space local date);`endDate`≥`startDate`; `nextOccurrenceDate = startDate`. Creation does not generate immediately. An occurrence dated today is generated by the next scheduler run (within the hour). |
| `GET /recurring-transactions/:id`                                       | `200 RecurringRule` + `occurrencesCount`.                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `PATCH /recurring-transactions/:id`                                     | `{ amount?, categoryId?, accountId?, description?, notes?, endDate? }` — already-generated occurrences are never rewritten; `endDate` must be ≥ today (and ≥ `startDate`); if the new `endDate` falls before `nextOccurrenceDate`, the rule becomes inactive and `resume` returns `409 RECURRING_ENDED`. Schedule fields `{ frequency?, interval?, startDate? }` are accepted only while zero occurrences exist (`422 RECURRING_RULE_LOCKED` otherwise). `scope` and `type` are immutable. → `200`. |
| `DELETE /recurring-transactions/:id`                                    | Soft delete → `204`; future generation stops; history remains.                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `POST /recurring-transactions/:id/pause`                                | `200 RecurringRule` (`isActive = false`).                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `POST /recurring-transactions/:id/resume`                               | `200`; if already inactive because `nextOccurrenceDate > endDate` → `409 RECURRING_ENDED`; else advance `nextOccurrenceDate` to first scheduled date ≥ today (skip paused period), set active.                                                                                                                                                                                                                                                                                                      |
| `GET /recurring-transactions/:id/occurrences?page=&pageSize=`           | Paginated `{ occurrenceDate, transactionId, generatedAt, transactionSummary }` newest first.                                                                                                                                                                                                                                                                                                                                                                                                        |

Schedule generation is idempotent (unique `(ruleId, occurrenceDate)`); the job runs hourly; a generated transaction is an actual ledger record. Pausing/resuming and editing templates require the same write predicate as creation.

---

## 13. Dashboard

### `GET /dashboard?year=2026&month=12&scope=COMBINED`

`year` and `month` required; `scope` defaults to `COMBINED`. All figures are computed live from the shared calculation services (same code paths as reports and budgets).

```json
{
  "period": { "year": 2026, "month": 12 },
  "scope": "COMBINED",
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
  "incomeVsExpenses": [{ "month": 1, "income": "30000000.00", "netExpenses": "18000000.00" }],
  "spendingByCategory": [
    {
      "category": { "id": "uuid", "name": "Food", "icon": "utensils", "color": "#F59E0B" },
      "netAmount": "5500000.00",
      "sharePercent": "55.0"
    },
    {
      "category": { "id": "uuid", "name": "Household", "icon": "home", "color": "#A78BFA" },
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
      "scope": "SHARED",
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

- `kpis.*`: PRD formulas F2–F4, F7, F13 and F12. `savingsGoalBalance` = Σ current balances of non-deleted savings goals with status `ACTIVE`, `ACHIEVED` or `PAUSED` in scope (cancelled goals excluded).
- `kpis.budget`: aggregated budget comparison across all budgets in scope for the selected month (per-budget scope actuals summed); `null` if no budgets exist. `remaining` may be negative when over budget; `utilizationPercent` stays >100.
- `kpis.safeToSpend`: **non-null only when the selected year/month is the current month in the space timezone**, otherwise `null`. Formula F14: `max(0, min(remainingBudget, liquidBalances − plannedOutflowsRemainingThisMonth))`; if `budget` is null, `min` is skipped and the cash term is used. `liquidBalances` = balances of non-SAVINGS accounts in scope. `plannedOutflowsRemainingThisMonth` = Σ `estimatedPrice` of `PLANNED` shopping items with `plannedPurchaseDate` from today through month end + Σ unlinked planned cost lines (`transactionId IS NULL`) of active events (`PLANNED`, `CONFIRMED`, `IN_PROGRESS`) starting from today through month end, both scope-filtered. If `remainingBudget` is negative, `safeToSpend` is `"0.00"`.
- `incomeVsExpenses`: exactly 12 entries (months 1–12) of the selected year; months without activity are zero.
- `spendingByCategory`: positive net-expense categories for the selected month, sorted by `netAmount` desc; `sharePercent = netAmount / Σ positive net amounts × 100` (1 decimal). Categories with net amount < 0 are returned in `netRefundCategories` (`{ category, netAmount }`) and excluded from the donut/share denominator. Zero-net categories are omitted.
- `budgets`: up to 5 budgets, ordered by `utilizationPercent` desc. For scope filters other than `COMBINED`, only budgets in the requested scope are returned.
- `upcomingEvents`: next 5 non-deleted, non-cancelled, non-completed events with `endAt ≥ now`, ordered by `startAt`, scope-filtered. Recurring annual holidays are user-created events only.
- `upcomingShopping`: next 5 `PLANNED` items scope-filtered, ordered by `plannedPurchaseDate` ascending nulls last, `priority` desc, then `createdAt`.
- `alerts` (computed live, scope-filtered, never persisted as such):
  - `BUDGET_OVER` / `BUDGET_NEAR_LIMIT`: current-month budget items with status `OVER` / `WARNING` (scope of each budget). Severity DANGER / WARNING.
  - `SAVINGS_BEHIND_PACE`: current year, annual target > 0, at least one full calendar month of the year has elapsed, and `actualSavingsYTD < target × elapsedDays / daysInYear`. Severity WARNING.
  - `GOAL_DEADLINE_NEAR`: active `AMOUNT` annual goals with deadline within 7 days and progress < 100%. Severity WARNING.
  - `EVENT_SOON`: active events starting within 7 days (severity INFO).
  - `SHOPPING_OVERDUE`: `PLANNED` items with `plannedPurchaseDate < today` (one alert per item, severity WARNING).
  - `NEGATIVE_ACCOUNT_BALANCE`: any non-SAVINGS account in scope with balance < 0 (severity WARNING).
  - Alert IDs are deterministic (`type:entityId[:period][:threshold]`), enabling stable React keys.
- `annualSavings`: for the selected year in scope. `projectedYearEndSavings` / `projectedAttainmentPercent` use the default 12-month Forecast assumptions when the year projection is available: past year → actual full-year savings; current year → actual YTD + projected remaining months if horizon reaches December; next calendar year → full 12 projected months when horizon covers it; otherwise `null`. `annualSavings` is still returned when target = 0 with `progressPercent: null`.

Other window/year months: all month-based KPIs use the selected month; `safeToSpend` returns `null`; `alerts` still show current-month budget alerts and current-year pacing regardless of selected period (they are "now" alerts), while event/shopping alerts are relative to now.

---

## 14. Reports and Exports

> JSON examples in this section abbreviate long arrays (for example, `monthly` and `categories`) for readability. Actual responses always contain the full arrays described beneath each example.

### 14.1 Monthly report

`GET /reports/monthly?year=2026&month=12&scope=COMBINED`

```json
{
  "period": { "year": 2026, "month": 12, "from": "2026-12-01", "to": "2026-12-31" },
  "scope": "COMBINED",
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
      "scope": "SHARED",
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
      "category": { "id": "uuid", "name": "Household", "icon": "home", "color": "#A78BFA" },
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

- `plannedSavings` = F9/D10 monthly planned savings in scope for the month. `savingsVariance = actualSavings − plannedSavings`.
- `budgets`: one entry per active budget in scope for the month, same summary shape as Dashboard `budgets` (`id, scope, planned, actual, remaining, utilizationPercent, status`), ordered by `utilizationPercent` desc. `budgetTotals` aggregates these entries (each row's actual is computed for its own budget scope) and is `null` when `budgets` is empty.
- `unbudgetedNetExpenses` = net expenses in scope/month for expense categories not covered by any active budget for that scope. In `COMBINED`, an expense category is budgeted if it appears in a budget of its own scope; unbudgeted expenses are computed per record scope and then summed, so a shared Food budget does not mark personal Food spending as budgeted.
- `categories`: all expense categories with non-zero gross, refund or net activity, sorted by `netExpenses` desc; negative net values allowed (net-refund categories).
- `sharePercent = netExpenses / Σ positive netExpenses × 100` for rows with `netExpenses > 0`; `null` for negative rows and when the positive total is 0.

### 14.2 Annual report

`GET /reports/annual?year=2026&scope=COMBINED`

```json
{
  "period": { "year": 2026, "from": "2026-01-01", "to": "2026-12-31" },
  "scope": "COMBINED",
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

- `monthly`: always 12 entries (Jan–Dec), zero-filled. For the current year, months after the current month show zero actuals (not projections; projections belong to Forecast). `budgetPlanned`/`budgetActual` are sums across active budgets in scope for that month (actuals per budget scope; `"0.00"` if none).
- `annualSavingsTarget` = F11; `annualSavingsProgressPercent` = F12 (YTD through today for the current year, full year for past years, 0.0 when target > 0 for future years, `null` when target = 0). `targetVariance = actualSavings − annualSavingsTarget`; it is `null` when `annualSavingsTarget` is 0.
- `bestMonth` / `worstMonth`: among months with any ledger activity (`income + grossExpenses + refunds > 0`), max/min `netCashFlow`; tie → earliest month; `null` if no activity in the year.
- `annualGoals`: AnnualGoal DTOs for `planYear = year` in scope (all statuses). `savingsGoals`: all non-deleted savings goals in scope, regardless of whether they are linked to an annual goal (all statuses, including `CANCELLED`).
- `categories`: same rules as monthly report but annual range.

### 14.3 Exports

| Endpoint                      | Query                                  | Response    |
| ----------------------------- | -------------------------------------- | ----------- |
| `GET /reports/monthly/export` | `year, month, scope, format=xlsx\|pdf` | File stream |
| `GET /reports/annual/export`  | `year, scope, format=xlsx\|pdf`        | File stream |

- `200` with `Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet` or `application/pdf`, `Content-Disposition: attachment; filename="coupleos-annual-2026-COMBINED.xlsx"`, `Cache-Control: no-store`.
- Exports call the same report service and scope logic. XLSX sheets: Monthly/Annual Summary, Monthly Performance, Budget Comparison, Categories, Goals. PDF includes title, scope label, period, currency, generated timestamp, KPI summary, tables of monthly performance/budgets/categories/goals, page numbers, and Vietnamese-capable Noto Sans fonts.
- Errors before streaming return the JSON error envelope (invalid query, `404` if no space membership). Once streaming starts, failures terminate the response (client shows download failed).

---

## 15. Financial Forecast

### `POST /forecast/simulate`

No database writes. Request:

```json
{
  "scope": "COMBINED",
  "months": 12,
  "baseline": { "mode": "TRAILING_3_MONTHS" },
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

- `scope`: `COMBINED | SHARED | PERSONAL_A | PERSONAL_B`; `months`: integer 1..24.
- Horizon starts on the first day of **next calendar month** in the space timezone; `adjustments` max 20. `startMonth` must be within horizon. `endMonth` optional; if present, `startMonth ≤ endMonth`, both within horizon. Same-month start/end = one-time adjustment; otherwise monthly over the inclusive range. `direction` ∈ `INCOME | EXPENSE`; `amount > 0`; `label` 1..80 chars.
- `baseline`: `TRAILING_3_MONTHS` (default) or `CUSTOM`. For `CUSTOM`, `monthlyIncome` and `monthlyExpenses` are required non-negative money strings.
- `openingLiquidBalance`: optional signed money string; if omitted/null, derived from current liquid balances in scope.
- `safetyBuffer`: optional ≥ 0; default `"0.00"`. It does not change balances; it only drives `BUFFER_BREACH` warnings.
- `includePlannedShopping`, `includePlannedEvents` default `true`.

**Response**

```json
{
  "scope": "COMBINED",
  "currency": "VND",
  "horizon": {
    "startMonth": "2027-01",
    "months": 12,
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

- **Trailing baseline:** for each of the 3 complete calendar months before the horizon, compute income and net expenses (F2) in scope; monthly baseline income/expenses = arithmetic mean rounded HALF_UP to 2 decimals. Fewer than 3 months of history → mean over available months; no history → 0. `trailingMonths` lists the months actually used (may be empty). With `CUSTOM`, `trailingMonths: []`.
- **Monthly flows:**
  - `baselineIncome`/`baselineExpenses` = baseline for every month.
  - `plannedShopping` (if enabled) = Σ `estimatedPrice` of active `PLANNED` items in scope with `plannedPurchaseDate` inside the month (null prices count as 0). `unscheduledShoppingTotal` = Σ estimated price of `PLANNED` items in scope with null or past-due dates (not projected).
  - `plannedEvents` (if enabled) = for active events (`PLANNED`, `CONFIRMED`, `IN_PROGRESS`) in scope starting inside the month, Σ `plannedAmount` of their cost lines with `transactionId IS NULL`. Linked lines (actuals) are not added again.
  - `adjustmentIncome`/`adjustmentExpenses` = Σ matching adjustments covering the month.
  - `totalIncome = baselineIncome + adjustmentIncome`; `totalExpenses = baselineExpenses + plannedShopping + plannedEvents + adjustmentExpenses`.
  - `openingLiquidBalance` of month 1 = provided/derived opening; `netCashFlow = totalIncome − totalExpenses`; `closingLiquidBalance = opening + netCashFlow`; each next month opens at prior closing (F15).
- **Annual assessment:** for each calendar year containing at least one horizon month, in ascending order:
  - `annualSavingsTarget` = F11 for that year/scope.
  - `projectedAnnualSavings`:
    - Current year: actual savings Jan 1 → today + projected net cash flow of remaining horizon months in that year. `complete = true` only if horizon covers through December; otherwise it is partial but still returned with `complete: false` (months already elapsed are actuals).
    - Future year: Σ projected net cash flow of horizon months in that year. `complete = true` only when all 12 months are covered.
    - Past years are never returned.
  - `attainmentPercent = projectedAnnualSavings / annualSavingsTarget × 100` (null when target = 0); `variance = projectedAnnualSavings − annualSavingsTarget`.
- **Warnings:** per month sorted chronologically: `NEGATIVE_CASH_FLOW` (net cash flow < 0), `NEGATIVE_BALANCE` (closing balance < 0), `BUFFER_BREACH` (closing balance < safetyBuffer, only when safetyBuffer > 0). Dedupe one warning per code per month.
- **Side effects:** none. Calling this endpoint must not create or modify any database row.
- Errors: `422 VALIDATION_ERROR` (month outside horizon, invalid baseline fields, negative buffer, > 20 adjustments, etc.).

---

## 16. Notifications

| Method & path                                            | Description                                                                                                  |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `GET /notifications?unreadOnly=false&page=1&pageSize=20` | `{ data: Notification[], meta, unreadCount }` for the authenticated user in the current space, newest first. |
| `POST /notifications/:id/read`                           | Marks one notification owned by the caller read → `200 Notification`. Not found/not owned → `404`.           |
| `POST /notifications/read-all`                           | Marks all caller notifications in the space read → `200 { "updated": 4 }`.                                   |

`Notification`: `{ id, type, title, body, linkPath, readAt, createdAt }`; `type` ∈ `BUDGET_NEAR_LIMIT | BUDGET_EXCEEDED | EVENT_REMINDER | SHOPPING_DUE | GOAL_DEADLINE | SYSTEM`. Notification creation is internal (jobs and mutations); there is no public create endpoint. Retention: all notifications (read or unread) older than 60 days are removed by the daily clean-up job.

---

## 17. Health

### `GET /health` (public)

`200 { "status": "ok", "db": "up", "storage": "writable", "version": "0.1.0" }`; `503` with `status: "degraded"` when DB or storage check fails. No secrets, stack traces, metrics or financial data are exposed.

---

## 18. Endpoint Summary

| Group            | Endpoints                                                                                                                                                                                                                                                                                                       |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Auth             | `POST /auth/register`, `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`, `POST /auth/logout-all`, `GET /auth/me`, `PATCH /users/me`, `POST /auth/change-password`                                                                                                                                  |
| Space            | `POST /spaces`, `GET /spaces/current`, `PATCH /spaces/current`, `POST /spaces/current/invite`, `DELETE /spaces/current/invite`, `POST /spaces/join`, `GET /activity`                                                                                                                                            |
| Categories       | `GET /categories`, `POST /categories`, `PATCH /categories/:id`, `DELETE /categories/:id`                                                                                                                                                                                                                        |
| Accounts         | `GET /accounts`, `POST /accounts`, `GET /accounts/:id`, `PATCH /accounts/:id`, `DELETE /accounts/:id`, `GET /accounts/:id/activity`                                                                                                                                                                             |
| Transfers        | `GET /transfers`, `POST /transfers`, `PATCH /transfers/:id`, `DELETE /transfers/:id`                                                                                                                                                                                                                            |
| Transactions     | `GET /transactions`, `POST /transactions(?dryRun=true)`, `GET /transactions/:id`, `PATCH /transactions/:id`, `DELETE /transactions/:id`, `POST /transactions/:id/refunds`                                                                                                                                       |
| Attachments      | `POST /attachments`, `GET /attachments/:id`, `DELETE /attachments/:id`                                                                                                                                                                                                                                          |
| Budgets          | `GET /budgets`, `POST /budgets`, `GET /budgets/:id`, `PATCH /budgets/:id`, `DELETE /budgets/:id`                                                                                                                                                                                                                |
| Annual goals     | `GET /annual-goals`, `POST /annual-goals`, `GET /annual-goals/:id`, `PATCH /annual-goals/:id`, `DELETE /annual-goals/:id`, `POST /annual-goals/:id/count-progress`                                                                                                                                              |
| Savings          | `GET /savings-goals`, `POST /savings-goals`, `GET /savings-goals/:id`, `PATCH /savings-goals/:id`, `DELETE /savings-goals/:id`, `POST /savings-goals/:id/contributions`, `GET /savings-goals/:id/contributions`, `PATCH /savings-contributions/:id`, `DELETE /savings-contributions/:id`                        |
| Events           | `GET /events`, `POST /events`, `GET /events/:id`, `PATCH /events/:id`, `DELETE /events/:id`                                                                                                                                                                                                                     |
| Event cost lines | `POST /events/:id/expenses`, `PATCH /event-expenses/:id`, `DELETE /event-expenses/:id`, `POST /event-expenses/:id/link-transaction`, `DELETE /event-expenses/:id/link`, `POST /event-expenses/:id/create-transaction`                                                                                           |
| Event itinerary  | `POST /events/:id/schedule`, `PATCH /event-schedule/:id`, `DELETE /event-schedule/:id`                                                                                                                                                                                                                          |
| Event checklist  | `POST /events/:id/checklist`, `PATCH /event-checklist/:id`, `DELETE /event-checklist/:id`                                                                                                                                                                                                                       |
| Shopping         | `GET /shopping-items`, `POST /shopping-items`, `GET /shopping-items/:id`, `PATCH /shopping-items/:id`, `DELETE /shopping-items/:id`, `POST /shopping-items/:id/mark-purchased`, `POST /shopping-items/:id/revert-purchase`                                                                                      |
| Recurring        | `GET /recurring-transactions`, `POST /recurring-transactions`, `GET /recurring-transactions/:id`, `PATCH /recurring-transactions/:id`, `DELETE /recurring-transactions/:id`, `POST /recurring-transactions/:id/pause`, `POST /recurring-transactions/:id/resume`, `GET /recurring-transactions/:id/occurrences` |
| Dashboard        | `GET /dashboard`                                                                                                                                                                                                                                                                                                |
| Reports          | `GET /reports/monthly`, `GET /reports/annual`, `GET /reports/monthly/export`, `GET /reports/annual/export`                                                                                                                                                                                                      |
| Forecast         | `POST /forecast/simulate`                                                                                                                                                                                                                                                                                       |
| Notifications    | `GET /notifications`, `POST /notifications/:id/read`, `POST /notifications/read-all`                                                                                                                                                                                                                            |
| Health           | `GET /health`                                                                                                                                                                                                                                                                                                   |

---

## 19. API Approval Notes

- [ ] Confirm shopping state errors: `SHOPPING_ITEM_ALREADY_PURCHASED` (409) on repeat purchase, revert-after-revert, or deleting a purchased item; `SHOPPING_ITEM_NOT_PLANNED` (409) when marking a `CANCELLED` item purchased; `SHOPPING_ITEM_NOT_PURCHASED` (409) when reverting an item that is not purchased; `SHOPPING_ITEM_HAS_REFUNDS` (409) when reverting an item whose linked expense has active refunds.
- [ ] Confirm immutable fields after creation: transaction `type/scope/accountId`; event `scope`; annual goal `metric`; savings goal `scope`; savings contribution `goalId/direction`; recurring rule `scope/type`.
- [ ] Confirm `PATCH /transactions/:id` amount syncing to a linked shopping item's `actualPrice`.
- [ ] Confirm optional `scope` on `POST/PATCH /transfers` and its default to the source account scope.
- [ ] Confirm export formats and report field names match frontend needs before coding.
