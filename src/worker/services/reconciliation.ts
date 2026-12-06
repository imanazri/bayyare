// Settle verified payments via the atomic SQL function; flag late/under/overpaid for review (§8, §10) — see docs/PLAN.md.
// Services hold business logic; they call adapters and take userId from the verified session. TODO
export {};
