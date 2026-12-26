## Context

A case page whose complaint copy is missing (`complaint_summary_unavailability.reason` is `missing_copy`) shows "We don’t have a copy of the complaint, so we couldn’t automatically generate a summary." and a donation sentence (`ComplaintSummaryUnavailable.astro`). The case page also shows the cause number and the court, and a "Primary source" link (`primary_source_url`), which for a CourtListener case opens that case on CourtListener.

All 1,978 civil cases in the database on 2026-12-20 have a `primary_source_url` on CourtListener, and every one is in a federal court (`court` is a district or circuit court code; checked 2026-12-20). Intake writes the reason `missing_copy` only for a case whose `primary_source_url` is a CourtListener docket (`complaintSummaryResolvers`), so every case page that links here has a link to the case on CourtListener. Each time intake loads new cases it searches complaints again, and it asks CourtListener for a case's documents again after 120 days, so a complaint a visitor shares reaches the site without being sent to us.

PACER has federal court documents only. Its fees change on 2027-01-01, from 10 to 12 cents a page, and the amount that is not billed from $30 to $40 every three months. These figures are background for decision 3; they are not page text. Signing up for a PACER account costs nothing.

## Decisions

1. **Address.** `/help-center/court-documents/`, built with `PageShell`, `pagePath` and `buildWebPage` as `src/pages/help-center/index.astro` is. Breadcrumbs: Home → Help Center (`/help-center/`) → Court documents.
2. **Links to it.** Each is a plain internal link.
   - Help Center: a fourth row in the quick links table. Goal: **Help get court documents**. Recommended action: "Learn how to get a missing complaint", all of it the link to the page.
   - Footer: in the Support list of `SiteLayout.astro`, the next item after "Help center", with the text "Court documents". The existing "Help center" link keeps its href `/help-center`.
   - Case page: in `ComplaintSummaryUnavailable.astro`, only when `reason` is `missing_copy`, a new paragraph before the donation sentence: "[Learn how you can help us get this complaint](/help-center/court-documents/)." The donation sentence does not change and still shows for every reason.
3. **No fee amounts.** The page says that PACER charges by the page for most documents, with a limit for each document, and that small amounts every three months are not billed, and links to PACER's pricing page for the amounts.
4. **External links** open in a new tab as the footer's do: `target="_blank"`, `rel="noopener noreferrer"`, visible text that ends "(external)", and an `aria-label` of the link text without "(external)" followed by "(external link, opens in a new tab)". Visible text: "Get RECAP (external)", "CourtListener (external)", "Open a PACER account (external)", "See PACER's prices (external)". The `/donate/` link opens in the same tab. They are https://free.law/recap/, https://www.courtlistener.com/, https://pacer.uscourts.gov/register-account and https://pacer.uscourts.gov/pacer-pricing-how-fees-work (each returned a page on 2026-12-20).
5. **Copy.** 8th-grade reading level. It does not say that anyone checks or verifies documents. The page uses the word "documents" for what PACER sells. Each section is a `section.py-vh-2` with an `h2.ipc-section-title.mb-3`, the Help Center's markup; the new headings are not numbered, because the sections are not steps.

## Page text

Title: "Help Us Get Court Documents | PoliceConduct.org". Meta description: "How to get a missing complaint from PACER and share it on CourtListener with RECAP, a free browser add-on."

The heading is the page's H1; each `###` below renders as an H2.

Heading: **Help Us Get Court Documents**
Lede: Many court documents cost money. You can help make them free for everyone.

### What is a complaint?

A complaint is the first document filed in a lawsuit. It says who is being sued and why. An amended complaint is a later, changed version that replaces it.

### Why some complaints are missing

Documents of federal court cases are on PACER, the courts' own website. PACER charges by the page for most documents. CourtListener, run by the nonprofit Free Law Project, shares court documents for free, but only the ones someone has already bought and shared. The civil cases on our site come from CourtListener. When it does not have a case's complaint, we cannot summarize the lawsuit, and we may miss officers it names.

### Share what you buy: install RECAP

RECAP is a free add-on for your web browser on a computer, from Free Law Project. It does not work on a phone. With RECAP on, most documents you buy on PACER are added to CourtListener, where anyone can read them for free. It also shows you when a document is already free, so you do not pay for it. [Get RECAP](https://free.law/recap/)

### Get a missing complaint

These steps work only when our case page's "Open source" link goes to CourtListener. State court documents are not on PACER.

Before you start, on a computer, open a free PACER account and install RECAP. [Open a PACER account](https://pacer.uscourts.gov/register-account)

1. Find the case under [Civil cases](/civil-cases/) on our site. On our page for the case, use the Open source link next to Primary source to open the case on [CourtListener](https://www.courtlistener.com/).
2. Find the complaint in the list of documents. It is usually document 1. If the list has an amended complaint, get the latest one instead: it is the one we read.
3. If the complaint is not free, use CourtListener's link to buy it on PACER, with RECAP turned on. PACER charges by the page (see What it costs). RECAP then adds it to CourtListener.

You do not need to send it to us.

### What it costs

PACER charges by the page for most documents, with a limit on what one document can cost. If you spend only a little in three months, PACER does not bill you. [See PACER's prices](https://pacer.uscourts.gov/pacer-pricing-how-fees-work)

### Prefer to give money?

Donations can help us buy court documents and make them free on CourtListener. [Donate](/donate/)

## Risks

- RECAP's install steps and browser list can change. The page links to Free Law Project's own page for them.
- The owner confirmed on 2026-12-20 that donations can be used for court documents.
