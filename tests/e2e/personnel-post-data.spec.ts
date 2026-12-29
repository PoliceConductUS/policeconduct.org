import { expect, test } from "@playwright/test";
import dotenv from "dotenv";
import { Client } from "pg";
let loadLicensingForPersonnel: typeof import("../../src/lib/data/licensing").loadLicensingForPersonnel;
let withDb: typeof import("../../src/lib/db.js").withDb;
const previousPoolMax = process.env.DATABASE_POOL_MAX;

let client: Client;

test.beforeAll(async () => {
  const databaseUrl = process.env.DATABASE_URL;
  for (const path of [".env"]) {
    dotenv.config({ path, override: true, quiet: true });
  }
  if (databaseUrl !== undefined) process.env.DATABASE_URL = databaseUrl;
  // One connection keeps fixture setup and the real loader in the same
  // rollback-only transaction. These tests run sequentially in the worker.
  process.env.DATABASE_POOL_MAX = "1";
  ({ withDb } = await import("../../src/lib/db.js"));
  ({ loadLicensingForPersonnel } =
    await import("../../src/lib/data/licensing"));
  client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
});

test.afterAll(async () => {
  await client.end();
  if (previousPoolMax === undefined) delete process.env.DATABASE_POOL_MAX;
  else process.env.DATABASE_POOL_MAX = previousPoolMax;
});

// The person's adverse-action count on the agency roster is read from these
// materialized views. Refreshing them inside the rollback-only transaction
// makes the fixture rows count; the rollback restores the published contents.
// A plain refresh holds an exclusive lock on each view until the transaction
// ends.
const refreshAdverseActionProjections = () =>
  withDb(async (connection) => {
    for (const view of ["site_personnel_page", "site_assignment"])
      await connection.query(`refresh materialized view public.${view}`);
  });

test("a license action carries its details to the license history and adverse actions count on every roster row", async () => {
  await withDb((connection) => connection.query("begin"));
  try {
    // A person who holds a license and is on the roster of more than one
    // agency page, so the count is checked on each of those rosters.
    const {
      rows: [person],
    } = await withDb((connection) =>
      connection.query<{
        personnel_id: string;
        license_id: string;
        license_type: string;
        baseline: number;
      }>(`
        select l.personnel_id, l.id as license_id, al.name as license_type,
          -- A license action with a case number counts once, however many
          -- of the person's licenses carry a copy of it.
          (select count(distinct case when a.case_number is null then a.id
              else row(a.action, a.action_date, a.end_date, a.case_number,
                a.document_url, a.allegation, a.violation, a.finding,
                a.chief_action, a.sanction)::text end)::int
           from public.license_action a
           join public.license own on own.id = a.license_id
           where own.personnel_id = l.personnel_id
             and a.labels @> '[{"text": "Adverse Action"}]') as baseline
        from public.license l
        join public.authority_license al on al.id = l.authority_license_id
        where l.personnel_id in (
          select ap.personnel_id from public.agency_personnel ap
          join public.site_agency_page page on page.agency_id = ap.agency_id
          group by ap.personnel_id having count(distinct ap.agency_id) > 1)
        order by l.personnel_id, l.id limit 1
      `),
    );
    expect(person).toBeTruthy();
    await withDb((connection) =>
      connection.query(
        `
        insert into public.license_action (
          id, license_id, action, action_date, labels, case_number,
          document_url, end_date, allegation, violation, finding,
          chief_action, sanction
        ) values (
          'test-license-action-details', $1, 'Test suspension', '2025-01-02',
          '[{"text": "Adverse Action", "tone": "warning"}]', 'TEST-001',
          'https://example.invalid/test-license-action.pdf', '2026-02-03',
          'Test allegation', 'Test violation', 'Test finding',
          'Test chief action', 'Test sanction'
        ), (
          'test-license-action-plain', $1, 'Test renewal', null, '[]',
          null, null, null, null, null, null, null, null
        )
      `,
        [person.license_id],
      ),
    );
    const {
      rows: [fixture],
    } = await withDb((connection) =>
      connection.query<{ action_date: unknown }>(
        `select action_date from public.license_action
         where id = 'test-license-action-details'`,
      ),
    );

    const { timeline } = await loadLicensingForPersonnel(person.personnel_id);
    const detailed = timeline.filter(
      (entry) => entry.id === "test-license-action-details",
    );
    expect(detailed).toHaveLength(1);
    expect(detailed[0]).toEqual({
      id: "test-license-action-details",
      labels: [{ text: "Adverse Action", tone: "warning", href: null }],
      details: {
        caseNumber: "TEST-001",
        documentUrl: "https://example.invalid/test-license-action.pdf",
        endDate: "2026-02-03",
        allegation: "Test allegation",
        violation: "Test violation",
        finding: "Test finding",
        chiefAction: "Test chief action",
        sanction: "Test sanction",
      },
      action: "Test suspension",
      actionDate: String(fixture.action_date),
      status: null,
      licenseId: person.license_id,
      licenseType: person.license_type,
    });
    const plain = timeline.filter(
      (entry) => entry.id === "test-license-action-plain",
    );
    expect(plain).toHaveLength(1);
    expect(plain[0]).toMatchObject({
      labels: [],
      details: null,
      action: "Test renewal",
      actionDate: null,
    });

    // Only the action labeled "Adverse Action" counts.
    await refreshAdverseActionProjections();
    const { rows: agencyRows } = await withDb((connection) =>
      connection.query<{ agency_id: string }>(
        `select distinct ap.agency_id from public.agency_personnel ap
         join public.site_agency_page page on page.agency_id = ap.agency_id
         where ap.personnel_id = $1 order by ap.agency_id`,
        [person.personnel_id],
      ),
    );
    expect(agencyRows.length).toBeGreaterThan(1);
    const { loadAgencyDetail } =
      await import("../../src/lib/data/agency-detail");
    for (const agency of agencyRows) {
      const detail = await loadAgencyDetail(agency.agency_id);
      const entries = detail.employees.filter(
        (employee) => employee.entry.personnel_id === person.personnel_id,
      );
      expect(entries.length).toBeGreaterThan(0);
      for (const employee of entries) {
        expect(employee.adverseActionCount).toBe(person.baseline + 1);
      }
    }
  } finally {
    await withDb((connection) => connection.query("rollback"));
  }
});

test("education loader keeps recorded date text, numeric credits, stable newest-first order, and loads one page", async () => {
  const { loadEducationForPersonnel } =
    await import("../../src/lib/data/personnel-education");
  const {
    rows: [person],
  } = await client.query<{ personnel_id: string }>(
    `select personnel_id from public.personnel_education
     group by personnel_id having count(*) > 10
     order by count(*) desc, personnel_id limit 1`,
  );
  expect(person).toBeTruthy();
  const { rows: expected } = await client.query(
    `select id, name, completion_date::text as completion_date,
      credits::text as credits, sponsor_name, sponsor_instructor
     from public.personnel_education
     where personnel_id = $1
     order by completion_date desc nulls last, id`,
    [person.personnel_id],
  );

  // A page of 5 from offset 3 is rows 4 to 8 of the full order.
  const actual = await loadEducationForPersonnel(person.personnel_id, {
    limit: 5,
    offset: 3,
  });
  expect(actual).toHaveLength(5);
  expect(actual).toEqual(
    expected.slice(3, 8).map((row) => ({
      id: row.id,
      name: row.name,
      completionDate: row.completion_date,
      credits: row.credits,
      sponsorName: row.sponsor_name,
      sponsorInstructor: row.sponsor_instructor,
    })),
  );
  expect(
    await loadEducationForPersonnel("no-such-personnel-id", {
      limit: 5,
      offset: 0,
    }),
  ).toEqual([]);
});
