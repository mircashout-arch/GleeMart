# Honey Credits

GleeMart-funded, nontransferable promotional credit toward eligible GleeMart orders. This is not Uber Eats Cash, a gift card, cash withdrawal, or credit on an external account.

## Configure after merging
1. Confirm persistent PostgreSQL is healthy. No new schema migration is required; the existing durable JSON table is used with transactional row locking.
2. Ensure the bot has Manage Server (to read invite usage), Guild Members intent, and permissions to send messages in tickets. Invite events also depend on Discord's channel invite event permissions.
3. As server owner, run `/honey setup verified_role:<actual verification role>`. Optional `first_order_bonus:true` enables a manually approved $0.50 bonus per referred customer’s first authorized completed paid order. Off by default.
4. New, unambiguously attributed non-bot referrals earn $0.05 after at least 72 hours in the guild AND verification. Accounts must be at least 7 days old at join. No historic invite backfill. Ambiguous/vanity/expired invites or joins missed during downtime are not credited. Discord cannot reliably identify all alternate accounts; staff should monitor abuse. Users can use existing Discord invite links where attributable.
5. Members use `/honey balance`, `/honey referrals`, `/honey leaderboard`. Eligible invite earnings are checked every 15 minutes; DMs are best-effort.
6. In a verified and unpaid Uber Eats ticket, press **Redeem Honey Credits** to request the maximum available eligible credit or use `/honey redeem amount:1.00` to choose an amount. Minimum $1.00; at least $0.01 of the price must remain payable. Staff must review and honor the GleeMart-funded adjustment before pressing **Staff: Confirm Credit Applied**. Payment confirmation uses the resulting net GleeMart price and blocks pending requests.
7. Before approval, staff or the customer can cancel a request; customers can also use `/honey cancel ticket_id:<id>` from another channel. One request per ticket; if a request was cancelled, open a new ticket to request credit again. For an approved promotion that was not used (e.g. cancelled order), the server owner can audit and restore it with `/honey restore ticket_id:<id> reason:<reason>`. This never creates paid credit. Restoration is manual, once only.
8. If enabled, only the server owner can issue the optional first-order bonus via `/honey bonus customer:<member> reference:<unique completed order reference>` after independently verifying the customer's first legitimate paid completed order. It is not automatically inferred from order placement.

Run `node --test tests/honeyCredits.test.js` for the ledger tests. Review the new commands and test on a private server before using with customers.
