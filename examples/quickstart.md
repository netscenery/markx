# Harbor Checkout Service

This sample is a long-lived design spec. Open it in the MarkX desktop app to try the outline, diagnostics, comments, and PDF or Word export. You can also point `npx -y markx-mcp` at this file and call `markx_outline`, then `markx_read` on one section.

Harbor Checkout accepts card and wallet payments for the Harbor storefront. This document is the source of truth for the public API, the payment state machine, and the rollout plan.

## Goals

- Charge a customer once per checkout session.
- Keep the storefront Markdown and OpenAPI notes in one repository.
- Make retries safe when the network drops after the processor accepts a charge.
- Give support a stable section to cite when a payment is disputed.

Out of scope for this revision: subscriptions, in-person terminals, and marketplace split payouts.

## Architecture

The service sits between the storefront and two processors. The storefront never talks to a processor directly.

```mermaid
flowchart LR
    Storefront[Storefront] --> API[Checkout API]
    API --> Ledger[(Payment ledger)]
    API --> Card[Card processor]
    API --> Wallet[Wallet processor]
    Support[Support console] --> API
```

### Checkout API

The API creates a checkout session, confirms payment, and returns a receipt. Every write is idempotent on `session_id`.

See [Payment states](#payment-states) for the allowed transitions, and [Retries](#retries) for the client contract.

### Ledger

The ledger stores one row per session. Amounts are integer minor units. Currency is ISO 4217.

| Field | Type | Notes |
| --- | --- | --- |
| `session_id` | string | Storefront-generated, unique |
| `amount` | integer | Minor units, greater than 0 |
| `currency` | string | `USD`, `EUR`, or `CNY` |
| `state` | string | See [Payment states](#payment-states) |
| `processor_ref` | string | Empty until the processor accepts the charge |

### Processors

Card charges go to the card processor. Wallet charges go to the wallet processor. Both adapters implement the same `Charge` and `Refund` methods so the API does not branch on processor-specific payloads.

## Payment states

A session starts as `created`. Confirmation moves it to `pending`, then to `paid` or `failed`. A paid session may later become `refunded`.

```mermaid
stateDiagram-v2
    [*] --> created
    created --> pending: confirm
    pending --> paid: processor accepted
    pending --> failed: processor declined
    paid --> refunded: refund
    failed --> [*]
    refunded --> [*]
```

| State | Meaning | Next states |
| --- | --- | --- |
| `created` | Session exists, no charge yet | `pending` |
| `pending` | Charge submitted | `paid`, `failed` |
| `paid` | Funds captured | `refunded` |
| `failed` | Processor declined or timed out after a confirmed decline | none |
| `refunded` | Full refund recorded | none |

Support should cite the session id and the current state. Do not cite a heading number such as "see section 3.2"; those numbers change when headings move.

## API

### Create a session

`POST /v1/sessions`

```json
{
  "session_id": "chk_8f2a",
  "amount": 2599,
  "currency": "USD",
  "customer_id": "cus_19"
}
```

The response repeats the session and sets `state` to `created`. A second create with the same `session_id` returns the existing session.

### Confirm payment

`POST /v1/sessions/{session_id}/confirm`

```json
{
  "method": "card",
  "token": "tok_live_example"
}
```

The handler writes `pending`, calls the processor, then writes `paid` or `failed`. If the process crashes after the processor accepts the charge, recovery reads `processor_ref` and finishes the ledger write.

### Read a session

`GET /v1/sessions/{session_id}` returns the ledger row. The storefront polls this endpoint after a wallet redirect.

## Retries

Clients may retry create and confirm. The rules:

1. Retry create with the same `session_id` and the same amount.
2. Retry confirm only while the session is `created` or `pending`.
3. Stop retrying when the session is `paid`, `failed`, or `refunded`.
4. Use exponential backoff starting at 200 ms, capped at 5 s.

```go
func nextBackoff(attempt int) time.Duration {
    delay := 200 * time.Millisecond
    for i := 0; i < attempt; i++ {
        delay *= 2
        if delay > 5*time.Second {
            return 5 * time.Second
        }
    }
    return delay
}
```

A timeout is not a decline. If confirm times out, read the session before sending another charge.

## Errors

| Code | HTTP | When it happens | Client action |
| --- | --- | --- | --- |
| `invalid_amount` | 400 | Amount is missing or not positive | Fix the request |
| `unknown_session` | 404 | `session_id` was never created | Create the session first |
| `conflict` | 409 | Confirm arrived after a terminal state | Read the session |
| `processor_unavailable` | 503 | Adapter timed out | Retry with backoff |

## Rollout

### Phase 1

Ship create, confirm, and read for card payments in USD. Keep wallet behind a flag.

### Phase 2

Enable wallet payments and EUR. Add the support console read path.

### Phase 3

Enable CNY and full refunds. Remove the wallet flag after one week of clean metrics.

## Operations

On-call watches three signals: confirm latency, `processor_unavailable` rate, and sessions stuck in `pending` for more than two minutes.

A stuck `pending` session is recovered by reading `processor_ref`. If the processor has no record, the session moves to `failed` and the storefront asks the customer to try again.

## References

- Public API notes live next to this spec in the same repository.
- Processor adapter contracts are in [Processors](#processors).
- Retry timing is in [Retries](#retries).

This sample keeps standard Markdown. To store stable section IDs, convert it with `markx convert examples/quickstart.md --to mx`. The optional `.mx` form is in [`quickstart.mx`](quickstart.mx).
