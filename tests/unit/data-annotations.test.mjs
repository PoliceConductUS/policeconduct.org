import { spawnSync } from "node:child_process";
import test from "node:test";
import assert from "node:assert/strict";
import {
  annotationDisplay,
  annotationRecordLabel,
  annotationNoteLabel,
  parseAnnotations,
  annotationFromRecord,
  authorityAnnotations,
  filterAnnotations,
  annotationsCsv,
  annotationValue,
  isReportedDate,
  storedDate,
  paginateAnnotations,
} from "../../src/lib/data/annotation-values.js";
const annotation = {
  field: "end_date",
  value: "2019-01-01",
  type: "error",
  message: "End precedes start.",
  source_namespace: "provider.a",
  source_record_id: "assignment-1",
};
test("canonical contract rejects missing attribution and malformed corrections", () => {
  assert.deepEqual(parseAnnotations([annotation]), [annotation]);
  assert.throws(() =>
    parseAnnotations([{ ...annotation, source_namespace: "" }]),
  );
  assert.throws(() =>
    parseAnnotations([{ ...annotation, type: "correction" }]),
  );
  assert.throws(() => parseAnnotations([{ ...annotation, extra: "hidden" }]));
});
test("all filtered rows are exported while the page has only 50 rows", () => {
  const entries = Array.from({ length: 125 }, (_, i) => ({
    ...annotation,
    canonical_id: String(i),
    entity_kind: "AgencyPersonnel",
    record_url: "/personnel/example/",
    record_label: "Example Officer",
    source_provider: "Provider A",
    source_record_id: String(i),
  }));
  const filtered = filterAnnotations(
    [...entries, { ...entries[0], source_namespace: "provider.b" }],
    "provider.a",
    "error",
  );
  assert.equal(paginateAnnotations(filtered, 1).length, 50);
  assert.equal(paginateAnnotations(filtered, 3).length, 25);
  assert.equal(annotationsCsv(filtered).split("\r\n").length, 127);
  assert.throws(() => paginateAnnotations(filtered, 0));
});
test("CSV quotes source text and losslessly encodes non-string values", () => {
  const csv = annotationsCsv([
    {
      ...annotation,
      value: { raw: [null, true, 3] },
      message: 'A,"quoted"\nline',
      canonical_id: "one",
      entity_kind: "Agency",
      record_url: "/tx/county/city/agency/",
      record_label: "Agency",
      source_provider: "Provider",
    },
  ]);
  assert.ok(csv.includes('"A,""quoted""\nline"'));
  assert.equal(
    annotationValue({ raw: [null, true, 3] }),
    '{"raw":[null,true,3]}',
  );
  assert.equal(annotationValue(null), "null");
});
test("stored dates are shown as stored, never replaced by source evidence", () => {
  assert.equal(storedDate(null), null);
  assert.equal(storedDate("2024-06-17"), "2024-06-17");
});

test("calendar overflow is not formatted as a valid source date", () => {
  assert.equal(isReportedDate("2020-02-30"), false);
  assert.equal(isReportedDate("2020-02-29"), true);
});

test("history shows the stored end date, not the source evidence value", () => {
  const moduleUrl = new URL("../../src/lib/data.js", import.meta.url).href;
  const row = {
    id: "synthetic",
    start_date: "2020-01-01",
    end_date: null,
    data_source_values: {
      end_date: {
        value: "not a date",
        effective_value: "not a date",
        source_namespace: "synthetic.provider",
        source_record_id: "fixture",
      },
    },
  };
  const result = spawnSync(
    process.execPath,
    [
      "--input-type=module",
      "-e",
      `import { normalizeAgencyHistory } from ${JSON.stringify(moduleUrl)}; console.log(JSON.stringify(normalizeAgencyHistory([${JSON.stringify(row)}])));`,
    ],
    {
      env: process.env,
      encoding: "utf8",
    },
  );
  assert.equal(result.status, 0, result.stderr);
  assert.equal(JSON.parse(result.stdout)[0].end_date, null);
});

test("database DATE objects retain their calendar date for display", () => {
  const start = storedDate(new Date(2024, 5, 17));
  const end = storedDate(new Date(2024, 5, 14));
  assert.equal(start, "2024-06-17");
  assert.equal(end, "2024-06-14");
});

test("authority views list only annotations whose record is that authority", () => {
  const entries = [
    {
      source_namespace: "provider",
      entity_kind: "Agency",
      canonical_id: "agency",
    },
    {
      source_namespace: "manual",
      entity_kind: "LicensingAuthority",
      canonical_id: "board",
    },
    {
      source_namespace: "manual",
      entity_kind: "LicensingAuthority",
      canonical_id: "other",
    },
    {
      source_namespace: "manual",
      entity_kind: "Agency",
      canonical_id: "board",
    },
  ];
  assert.deepEqual(authorityAnnotations(entries, "board"), entries.slice(1, 2));
});

test("native annotation records preserve manual, source, and generated findings", () => {
  for (const producer_namespace of ["manual", "provider.a", "intake"]) {
    const record = {
      ...annotation,
      id: `annotation-${producer_namespace}`,
      subject_kind: "AgencyPersonnel",
      subject_id: "assignment",
      producer_namespace,
      producer_record_id: "one",
      status: "active",
      replacement_value: null,
      evidence: null,
    };
    assert.deepEqual(annotationFromRecord(record), annotation);
    assert.deepEqual(
      annotationFromRecord({
        ...record,
        type: "correction",
        replacement_value: null,
      }),
      {
        ...annotation,
        type: "correction",
        replacement_value: null,
      },
    );
  }
  assert.throws(() => annotationFromRecord({ ...annotation, message: "" }));
});

test("native warnings and errors retain supporting evidence", () => {
  for (const type of ["warning", "error"]) {
    const record = {
      ...annotation,
      type,
      evidence: [{ url: "https://example.invalid/evidence" }],
    };
    const parsed = annotationFromRecord(record);
    assert.deepEqual(parsed, record);
    const csv = annotationsCsv([
      {
        ...parsed,
        canonical_id: "assignment",
        entity_kind: "AgencyPersonnel",
        record_url: "/personnel/example/",
        record_label: "Example Officer",
        source_provider: "Provider A",
      },
    ]);
    const fields = [...csv.split("\r\n")[1].matchAll(/"((?:[^"]|"")*)"/g)].map(
      (match) => match[1].replaceAll('""', '"'),
    );
    assert.deepEqual(JSON.parse(fields.at(-1)), record.evidence);
  }
});

test("schema validation honors the explicit isolated database connection", () => {
  const result = spawnSync(
    process.execPath,
    ["scripts/validate-schema-contract.mjs"],
    {
      cwd: new URL("../../", import.meta.url),
      env: {
        ...process.env,
        DATABASE_URL: "postgres://fixture:fixture@127.0.0.1:1/fixture",
      },
      encoding: "utf8",
    },
  );
  assert.equal(result.status, 1);
  assert.match(result.stderr, /ECONNREFUSED 127\.0\.0\.1:1/);
});

test("exclusions display their original subject and the note label for their type", () => {
  const entry = {
    ...annotation,
    type: "warning",
    field: "excluded_records",
    value: { kind: "Agency", key: "source-1", name: "Excluded Agency" },
    message: "Explicitly excluded Agency: User-retired duplicate page",
    record_label: "Licensing Board",
  };
  assert.equal(annotationRecordLabel(entry), "Excluded Agency");
  assert.equal(annotationNoteLabel(entry), "Warning");
  assert.equal(
    annotationRecordLabel({
      ...entry,
      value: { kind: "Agency", key: "source-1" },
    }),
    "Agency source-1",
  );
});

test("annotation labels come from the stored type", () => {
  assert.deepEqual(
    ["warning", "error", "correction"].map((type) =>
      annotationNoteLabel({ ...annotation, type }),
    ),
    ["Warning", "Data error", "Correction"],
  );
});

test("CSV cells that start with a formula character are exported as text", () => {
  const cells = (entry) =>
    [
      ...annotationsCsv([entry])
        .split("\r\n")
        .slice(1)
        .join("\r\n")
        .matchAll(/"((?:[^"]|"")*)"/g),
    ].map((match) => match[1].replaceAll('""', '"'));
  const entry = {
    ...annotation,
    canonical_id: "assignment",
    entity_kind: "AgencyPersonnel",
    record_label: "Example Officer",
    source_provider: "=SUM(1)",
    source_record_id: "+1",
    record_url: "-1",
    value: "@x",
  };
  const csv = annotationsCsv([entry]);
  for (const cell of [`"'=SUM(1)"`, `"'+1"`, `"'-1"`, `"'@x"`])
    assert.ok(csv.includes(cell), cell);
  assert.deepEqual(cells(entry).slice(0, 5), [
    "'=SUM(1)",
    "'+1",
    "'-1",
    "end_date",
    "'@x",
  ]);
  const plain = 'He said "stop", then left,\nand came back';
  assert.equal(
    cells({
      ...entry,
      source_provider: "provider.a",
      source_record_id: "assignment-1",
      record_url: "/personnel/example/",
      value: plain,
    })[4],
    plain,
  );
});

test("public notes show the stored field and message without internal identifier values", () => {
  const entry = {
    ...annotation,
    field: "location_path_id",
    type: "correction",
    value: null,
    replacement_value: "canonical-location",
    message: "Retained Saltillo to match the source mailing locality.",
  };
  const view = annotationDisplay(entry);
  assert.equal(view.field, "location_path_id");
  assert.equal(view.showValues, false);
  assert.equal(
    view.message,
    "Retained Saltillo to match the source mailing locality.",
  );
  assert.ok(!JSON.stringify(view).includes("canonical-location"));
  const csv = annotationsCsv([entry]);
  assert.ok(csv.includes('"location_path_id"'));
  assert.ok(csv.includes(entry.message));
  assert.ok(!csv.includes("canonical-location"));
});
test("stored annotation messages are shown verbatim", () => {
  const entry = {
    ...annotation,
    field: "excluded_records",
    value: { kind: "Agency", key: "source-123", name: "Dallas PD" },
    message: "Explicitly excluded Agency: User-retired duplicate page.",
  };
  assert.equal(annotationDisplay(entry).message, entry.message);
  assert.equal(annotationDisplay(entry).value.key, "source-123");
});
test("reference values and internal evidence identifiers are absent from public exports", () => {
  const entry = {
    ...annotation,
    field: "agency_id",
    type: "correction",
    replacement_value: "canonical-target",
    evidence: [
      {
        canonical_id: "internal",
        source_record_id: "source-123",
        reason: "Supported correction",
      },
    ],
  };
  const view = annotationDisplay(entry);
  assert.equal(view.showValues, false);
  assert.deepEqual(view.evidence, [
    { source_record_id: "source-123", reason: "Supported correction" },
  ]);
  const csv = annotationsCsv([entry]);
  assert.ok(!csv.includes("canonical-target"));
  assert.ok(!csv.includes("canonical_id"));
});

test("the annotation collector reads site_annotation and page_path, not build_page_payload", async () => {
  const { collectDataAnnotations } =
    await import("../../src/lib/data/data-annotations.ts");
  const statements = [];
  const row = (id, kind, url) => ({
    id,
    entity_kind: kind,
    entity_id: `${kind}-1`,
    record_url: url,
    record_label: `${kind} label`,
    type: "warning",
    field: "end_date",
    value: "x",
    message: `message ${id}`,
    source_namespace: "provider.a",
    source_record_id: id,
    replacement_value: null,
    evidence: null,
  });
  const client = {
    query: async (sql) => {
      statements.push(sql);
      return {
        rows: [
          row("a", "Agency", null),
          row("p", "Personnel", "/personnel/x/"),
          row("l", "LicensingAuthority", "/tx/licensing-authority/"),
          row("u", "LicensingAuthority", null),
        ],
      };
    },
  };
  const entries = await collectDataAnnotations(client);
  assert.equal(statements.length, 1);
  assert.match(statements[0], /public\.site_annotation/);
  assert.match(statements[0], /public\.page_path/);
  assert.match(statements[0], /p\.page_type = /);
  assert.match(statements[0], /p\.status = 'published'/);
  assert.doesNotMatch(statements[0], /build_page_payload/);
  assert.deepEqual(
    entries.map((entry) => [entry.source_record_id, entry.record_url]),
    [
      ["a", null],
      ["l", "/tx/licensing-authority/data-annotations/"],
      ["u", null],
      ["p", "/personnel/x/"],
    ],
  );
});

test("the annotation collector fails on an annotation without an owner label", async () => {
  const { collectDataAnnotations } =
    await import("../../src/lib/data/data-annotations.ts");
  const client = {
    query: async () => ({
      rows: [
        {
          id: "a",
          entity_kind: "Agency",
          entity_id: "x",
          record_url: null,
          record_label: null,
          type: "warning",
          field: "f",
          value: "v",
          message: "m",
          source_namespace: "n",
          source_record_id: "s",
        },
      ],
    }),
  };
  await assert.rejects(collectDataAnnotations(client), /record_label/);
});
