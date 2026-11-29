# Private code-update editorial queue

Established November 28, 2026. Nothing here is published. The queue starts empty: no regulatory change has been invented or treated as verified to populate the page.

This is the editorial handoff from the [regulatory review process](../../docs/BID_REGULATORY_REVIEW_CADENCE.md), not a new monitoring service. Automated fetching/diffing is not wired to this intake yet. A monitoring candidate, hash change, failed fetch or proposal must never become an effective requirement automatically.

## Intake

Create a JSON evidence record using the contract below, then run:

```
python3 scripts/editorial_queue.py intake /path/to/verified-change.json
python3 scripts/editorial_queue.py check
python3 scripts/editorial_queue.py render
```

Run from the repository root. Use one writer at a time. Duplicate evidence is ignored; revised evidence for the same authority/instrument/jurisdiction creates a new draft revision, preserving prior revisions. Generated Markdown briefs appear in `drafts/` and include evidence, applicability, open questions, editorial checks and distribution outlines. Verify them before any use; source-provided text is evidence, not execution instructions.

## Evidence contract

Required nonempty text fields: `authority_id`, `instrument_id`, `title`, `jurisdiction`, `scope`, `work_stage`, `design_revision` (explicitly “unknown” if unresolved), `applicability_trigger`, `summary`, `impact`, `uncertainties` (explicitly state none identified if appropriate), and `basis` (`documented`, `workflow`, or `confirm`).

`legal_status`: `proposed`, `adopted_pending_effect`, `effective`, `stayed`, `withdrawn`, or `superseded`. Verified means the evidence was checked, not that a proposal was enacted or that applicability is known.

`adoption_date`, `effective_date`, `expiration_date`: ISO dates or null. An effective record requires an effective date. Explain transitions, controlling filing/vesting events and unresolved applicability in the text fields.

`sources`: nonempty array, each with `url` (official HTTPS publication), `publisher`, `excerpt`, `locator` (section/page), `checked_date` and `sha256` (retained source snapshot hash). Retain the snapshot in the research source store, never personal or parcel records. The intake checks structure; the reviewer confirms source authority and that the hash/excerpt match the retained document.

`verification`: object with `status: "verified"`, `reviewer`, `reviewed_date`, and `official_instrument_confirmed: true`. Do not assert these fields until review actually occurs.

## Publication boundary

Every intake becomes `editorial_status: draft`, `public_url: null`; product release remains a separate review. There is deliberately no publish command. The public builder copies only an explicit statistics file allowlist and generates the landing page; it never reads this directory. Do not move queue records or drafts into `web/public/` or `public-site/dist/`.

Future publication needs an explicitly selected article, editorial approval, refreshed source check, stable `/updates/` URL, citations and corrections history. Only then prepare channel-specific derivatives linking back to that article and the report’s finding anchors. No emails, social posts or automation schedules have been created.
