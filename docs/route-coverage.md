# Accounting for missing URLs

The redirect build (`scripts/build-redirects.mjs`) compares the sitemap of `www` with the pages of a new build. Every URL on `www` must be a page in the new build, redirect to one, or have a listed reason to return 404.

`route-absences.json` lists the URLs that are left out on purpose. For a reviewed URL that the new build will not have, add its exact path and the reason. For example (illustrative only):

```json
[
  {
    "path": "/personnel/example-123/",
    "reason": "Not populated by intake; no scheduled return."
  }
]
```

A listed URL returns the normal 404 page and gets no redirect, even if it had one before. The entry does not generate a page, declare permanent removal, or promise when a profile will return. Keep absent URLs out of the new sitemap and internal links.

List each exact URL, including absent child pages. Entries do not cover prefixes or wildcards. When the page returns, it is served and the old entry can be removed.

Add only reviewed URLs from a sitemap comparison. A URL with no page, no redirect and no reason fails the redirect build by name, and the production deploy stops before it uploads anything.

To see the comparison for the build in `dist/` without writing anything, run `npm run redirects:build -- <commit> --derive` with the commit in `.release/id`. The result is saved in `.release/redirect-build/`.
