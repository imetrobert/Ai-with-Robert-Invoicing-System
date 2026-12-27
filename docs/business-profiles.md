# Business profiles

## Idea
- `invoices.brand` = the look, service catalog and number series (seniors, business, hub).
- A **business profile** = who sends the invoice. Profiles link to a **legal entity** (owner name, NEQ, address,
  tax status). Profiles of the same person share one entity, so those facts are typed once. Another entity starts
  blank: nothing is copied into it.
- Your own (primary) entity's GST/QST registration stays on the Tax settings page.
- Not registered = small supplier: new and draft invoices cannot charge or show GST/QST.
- NEQ is checked for 10 digits only. While blank the app shows "NEQ pending"; clients see nothing.
- Tax Summary and Expenses do not split by legal entity. Look at that before invoicing for a second entity.

## History
- Leaving Draft (or being emailed) freezes the sender, profile, language and brand. Going back to Draft does not
  unfreeze them. Lines and totals can still be edited by hand, as before.
- Invoices without a profile keep the old look, with the address and phone typed under "Invoices made before
  profiles" (lock them once checked). Old records never recorded the sender, so nothing is backfilled.

## Database contract (applied by the Supabase AI assistant, before the app)
| Object | What the app needs |
|---|---|
| `legal_entities`, `business_profiles` | select, insert, update for signed-in accounts with app `invoicing`; nothing for anon; no delete |
| `invoices.profile_id`, `.issuer_snapshot`, `.issuer_locked` | set by the app (`profile_id` only) and by the freeze trigger |
| `invoices` policy | accounts with app `invoicing` only |
| `invoice_settings.legacy_address`, `.legacy_phone`, `.legacy_locked` | locked values cannot change |
| `invoice_issuer_for(p_id uuid)` | RPC used by the signed-in app |
| `invoice_public_v.issuer` | what a client link receives |

Sender fields a client can receive: brand, operating_name, legal_name_en/fr, display_mode, tagline_en/fr,
footer_en/fr, website, email, phone, owner_name, neq, address_line, city, province, postal_code, country
(old invoices: address and phone only). Never: private_notes, filing_reference, entity label, tax settings.

`supabase/schema.sql` does not include this step yet.

## Rollback
1. Revert the robot's commit on GitHub (the app goes back to how it was).
2. In the Supabase AI assistant: remove the freeze trigger and restore the earlier `invoices` policy if needed.
   Leave the new tables and columns in place; the old app ignores them. Hub invoices would look like Seniors ones.

## French wording
Service names and descriptions: `nameFr` / `descriptionFr` in `src/lib/services.js`. Choosing a service fills the
line in the invoice language; switching language changes only text still equal to the catalog. Typed text,
notes and existing invoices are never translated.
