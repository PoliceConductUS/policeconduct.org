import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, mkdir, writeFile, rm } from "node:fs/promises";
import { transform } from "@astrojs/compiler-rs";
import { experimental_AstroContainer as AstroContainer } from "astro/container";

test("renders escaped complaint narrative with a compact citation", async () => {
  const source = new URL(
    "../src/components/AiComplaintSummary.astro",
    import.meta.url,
  );
  const directory = new URL("../.cache/summary-render-test/", import.meta.url);
  await mkdir(directory, { recursive: true });
  const compiled = transform(await readFile(source, "utf8"), {
    filename: source.pathname,
    internalURL: "astro/compiler-runtime",
    inlineComponentAssets: true,
    resultScopedSlot: true,
    resolvePath: (specifier) => specifier,
  });
  const modulePath = new URL("component.mts", directory);
  await writeFile(modulePath, compiled.code);
  try {
    const { default: Component } = await import(modulePath.href);
    const container = await AstroContainer.create();
    const html = await container.renderToString(Component, {
      props: {
        summary: {
          summary:
            "Plaintiff alleges <script>alert('unsafe')</script> caused harm.",
          source: {
            sourcePage: "https://example.org/docket/3/",
            url: "https://example.org/complaint.pdf",
            documentNumber: "3",
            filingDate: "2025-01-02",
            retrievedAt: "2026-01-02T12:00:00Z",
            confidence: "Complaint allegations only",
            sha1: "a".repeat(40),
            sha256: "b".repeat(64),
          },
          generatedAt: "2026-01-02",
          model: "synthetic-model",
          limitations: "No findings of fact.",
          support: [{ paragraph: 1, pages: "1–2" }],
          proceduralContext: [
            {
              text: "A later motion was filed.",
              url: "https://example.org/docket/4/",
              sourceDate: "2025-02-01",
              retrievedAt: "2026-01-02T12:00:00Z",
              confidence: "Docket metadata only",
            },
          ],
        },
      },
    });
    assert.match(html, /AI-generated summary of the complaint/);
    assert.doesNotMatch(html, /The following summarizes/);
    assert.match(html, /Plaintiff alleges/);
    assert.match(html, /&lt;script&gt;/);
    assert.doesNotMatch(html, /<script\b/i);
    assert.match(html, /href="https:\/\/example.org\/docket\/3\/"/);
    assert.match(html, /Read the complaint/);
    for (const omitted of [
      "Separate procedural context",
      "A later motion was filed",
      "Confidence:",
      "SHA-256",
      "Retrieved",
      "synthetic-model",
      "Complaint page references",
    ])
      assert.ok(!html.includes(omitted));

    // A minimal summary: text and one link only.
    const minimal = await container.renderToString(Component, {
      props: {
        summary: {
          summary: "Plaintiff alleges a minimal claim.",
          source: { sourcePage: "https://example.org/docket/5/" },
        },
      },
    });
    assert.match(
      minimal,
      /<h2[^>]*>AI-generated summary of the complaint<\/h2>/,
    );
    assert.match(minimal, /<p[^>]*>Plaintiff alleges a minimal claim\.<\/p>/);
    assert.match(
      minimal,
      /<a href="https:\/\/example.org\/docket\/5\/"[^>]*>Read the complaint<\/a>/,
    );
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("missing-copy and processing states give honest copy and a donation link", async () => {
  const source = new URL(
    "../src/components/ComplaintSummaryUnavailable.astro",
    import.meta.url,
  );
  const directory = new URL(
    "../.cache/unavailable-render-test/",
    import.meta.url,
  );
  await mkdir(directory, { recursive: true });
  const compiled = transform(await readFile(source, "utf8"), {
    filename: source.pathname,
    internalURL: "astro/compiler-runtime",
    inlineComponentAssets: true,
    resultScopedSlot: true,
    resolvePath: (specifier) => specifier,
  });
  const modulePath = new URL("component.mts", directory);
  await writeFile(modulePath, compiled.code);
  try {
    const { default: Component } = await import(modulePath.href);
    const container = await AstroContainer.create();
    for (const reason of [
      "missing_copy",
      "pending",
      "retrieval_failed",
      "authentication_failed",
      "generation_failed",
      "available_unsummarized",
    ]) {
      const html = await container.renderToString(Component, {
        props: {
          unavailability: {
            reason,
            sourceUrl: "https://example.org/complaint.pdf",
          },
        },
      });
      assert.match(html, /href="\/donate\/"/);
      if (reason === "missing_copy") {
        assert.match(html, /don’t have a copy of the complaint/);
        assert.match(
          html,
          /<a href="\/help-center\/court-documents\/">Learn how you can help us get this complaint<\/a>[\s\S]*href="\/donate\/"/,
        );
      } else {
        assert.doesNotMatch(html, /don’t have a copy|complaint is unavailable/);
        assert.doesNotMatch(html, /\/help-center\/court-documents\//);
      }
      if (reason === "available_unsummarized") {
        assert.match(
          html,
          /The complaint is available, but we were unable to summarize it/,
        );
        assert.match(html, /href="https:\/\/example.org\/complaint.pdf"/);
        assert.match(html, /Read the complaint/);
      } else {
        assert.doesNotMatch(html, /Read the complaint/);
      }
      assert.doesNotMatch(html, /AI-generated summary of the complaint/);
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
