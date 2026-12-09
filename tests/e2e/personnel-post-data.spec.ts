import { expect, test } from "@playwright/test";
import dotenv from "dotenv";
import { Client } from "pg";
let loadDisciplineForPersonnel: typeof import("../../src/lib/data/licensing").loadDisciplineForPersonnel;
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
  ({ loadDisciplineForPersonnel } =
    await import("../../src/lib/data/licensing"));
  client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
});

test.afterAll(async () => {
  await client.end();
  if (previousPoolMax === undefined) delete process.env.DATABASE_POOL_MAX;
  else process.env.DATABASE_POOL_MAX = previousPoolMax;
});

test("direct discipline returns one full record with its exact authority and distinct linked agencies", async () => {
  await withDb((connection) => connection.query("begin"));
  try {
    await withDb((connection) =>
      connection.query(`
      insert into public.discipline (
        id, personnel_id, licensing_authority_id, action, effective_date,
        expiration_date, case_number, document_url, allegation, violation,
        finding, chief_action, sanction
      ) values (
        'test-personnel-discipline-multi-agency',
        (select personnel_id from public.agency_personnel
         group by personnel_id having count(distinct agency_id) > 1
         order by personnel_id limit 1),
        (select la.id from public.licensing_authority la
         join public.location_path lp on lp.location_path_id = la.location_path_id
         where lp.level = 'state' order by la.id limit 1),
        'Test suspension', '2025-01-02', '2026-02-03', 'TEST-001',
        'https://example.invalid/test-order.pdf', 'Test allegation',
        'Test violation', 'Test finding', 'Test chief action', 'Test sanction'
      );
      insert into public.discipline_agency_personnel
        (id, discipline_id, agency_personnel_id)
      select fixture.id, 'test-personnel-discipline-multi-agency', links.id
      from (
        select id, row_number() over (order by agency_id) as position
        from (
          select distinct on (ap.agency_id) ap.id, ap.agency_id
          from public.agency_personnel ap
          join public.discipline d on d.personnel_id = ap.personnel_id
          where d.id = 'test-personnel-discipline-multi-agency'
          order by ap.agency_id, ap.id limit 2
        ) agencies
      ) links
      join (values (1, 'test-discipline-link-one'), (2, 'test-discipline-link-two'))
        as fixture(position, id) on fixture.position = links.position;
      insert into public.agency_personnel (id, agency_id, personnel_id, title, start_date)
      select 'test-discipline-repeated-assignment', ap.agency_id, ap.personnel_id, ap.title, ap.start_date
      from public.discipline_agency_personnel dap
      join public.agency_personnel ap on ap.id = dap.agency_personnel_id
      where dap.id = 'test-discipline-link-one';
      insert into public.discipline_agency_personnel (id, discipline_id, agency_personnel_id)
      values ('test-discipline-repeated-link', 'test-personnel-discipline-multi-agency',
        'test-discipline-repeated-assignment');
      insert into public.discipline (id, personnel_id, licensing_authority_id, action)
      select 'test-personnel-discipline-unlinked', personnel_id, licensing_authority_id,
        'Test unlinked action' from public.discipline
      where id = 'test-personnel-discipline-multi-agency';
    `),
    );
    const {
      rows: [fixture],
    } = await withDb((connection) =>
      connection.query<{
        id: string;
        personnel_id: string;
        action: string;
        effective_date: string | null;
        expiration_date: string | null;
        case_number: string | null;
        document_url: string | null;
        allegation: string | null;
        violation: string | null;
        finding: string | null;
        chief_action: string | null;
        sanction: string | null;
        authority_name: string;
        authority_abbreviation: string | null;
        authority_href: string | null;
      }>(`
    select d.id, d.personnel_id, d.action,
      d.effective_date::text, d.expiration_date::text, d.case_number,
      d.document_url, d.allegation, d.violation, d.finding,
      d.chief_action, d.sanction,
      la.name as authority_name, la.abbreviation as authority_abbreviation,
      authority_page.path as authority_href
    from public.discipline d
    join public.licensing_authority la on la.id = d.licensing_authority_id
    left join public.page_path authority_page
      on authority_page.entity_kind = 'LicensingAuthority'
     and authority_page.entity_id = la.id
     and authority_page.page_type = 'licensing_authority'
     and authority_page.status = 'published'
    where d.id = 'test-personnel-discipline-multi-agency'
      and d.allegation is not null
      and (select count(distinct ap.agency_id)
        from public.discipline_agency_personnel dap
        join public.agency_personnel ap on ap.id = dap.agency_personnel_id
        where dap.discipline_id = d.id) > 1
    order by d.id limit 1
  `),
    );
    expect(fixture).toBeTruthy();
    const { rows: agencyRows } = await withDb((connection) =>
      connection.query<{ id: string; name: string }>(
        `select distinct a.id, a.name
     from public.discipline_agency_personnel dap
     join public.agency_personnel ap on ap.id = dap.agency_personnel_id
     join public.agency a on a.id = ap.agency_id
     where dap.discipline_id = $1 order by a.name, a.id`,
        [fixture.id],
      ),
    );

    const { loadAgencyDetail } =
      await import("../../src/lib/data/agency-detail");
    for (const agency of agencyRows) {
      const detail = await loadAgencyDetail(agency.id);
      const {
        rows: [expected],
      } = await withDb((connection) =>
        connection.query(
          `select count(distinct dap.discipline_id)::int as total,
            count(distinct dap.discipline_id) filter
              (where ap.personnel_id = $2)::int as personnel_total
           from public.discipline_agency_personnel dap
           join public.agency_personnel ap on ap.id = dap.agency_personnel_id
           where ap.agency_id = $1`,
          [agency.id, fixture.personnel_id],
        ),
      );
      // The agency total is the published site_agency_page projection, which a
      // fixture row inside this transaction does not change.
      const {
        rows: [published],
      } = await withDb((connection) =>
        connection.query<{ discipline_count: number }>(
          "select discipline_count from public.site_agency_page where agency_id = $1",
          [agency.id],
        ),
      );
      expect(detail.counts.discipline).toBe(published.discipline_count);
      const entries = detail.employees.filter(
        (employee) => employee.entry.personnel_id === fixture.personnel_id,
      );
      expect(entries.length).toBeGreaterThan(0);
      for (const employee of entries) {
        expect(employee.disciplineCount).toBe(expected.personnel_total);
        const {
          rows: [assignment],
        } = await withDb((connection) =>
          connection.query<{ person_discipline_count: number }>(
            "select person_discipline_count from public.site_assignment where agency_personnel_id = $1",
            [employee.entry.id],
          ),
        );
        expect(employee.personnelDisciplineCount).toBe(
          assignment.person_discipline_count,
        );
      }
    }

    const records = await loadDisciplineForPersonnel(fixture.personnel_id);
    expect(records.filter((record) => record.id === fixture.id)).toHaveLength(
      1,
    );
    expect(records.find((record) => record.id === fixture.id)).toEqual({
      id: fixture.id,
      action: fixture.action,
      effectiveDate: fixture.effective_date,
      expirationDate: fixture.expiration_date,
      caseNumber: fixture.case_number,
      documentUrl: fixture.document_url,
      allegation: fixture.allegation,
      violation: fixture.violation,
      finding: fixture.finding,
      chiefAction: fixture.chief_action,
      sanction: fixture.sanction,
      authority: {
        name: fixture.authority_name,
        abbreviation: fixture.authority_abbreviation,
        href: fixture.authority_href,
      },
      agencies: agencyRows,
    });

    // Keep the record linked elsewhere while removing its links to this agency.
    await withDb((connection) =>
      connection.query(`
      delete from public.discipline_agency_personnel
      where id in ('test-discipline-link-one', 'test-discipline-repeated-link')
    `),
    );
    const {
      rows: [unlinkedAgency],
    } = await withDb((connection) =>
      connection.query<{ agency_id: string }>(`
        select agency_id from public.agency_personnel
        where id = 'test-discipline-repeated-assignment'
      `),
    );
    const elsewhereDetail = await loadAgencyDetail(unlinkedAgency.agency_id);
    const {
      rows: [remaining],
    } = await withDb((connection) =>
      connection.query<{ total: number; personnel_total: number }>(
        `
        select count(distinct dap.discipline_id)::int as total,
          count(distinct dap.discipline_id) filter
            (where ap.personnel_id = $2)::int as personnel_total
        from public.discipline_agency_personnel dap
        join public.agency_personnel ap on ap.id = dap.agency_personnel_id
        where ap.agency_id = $1
      `,
        [unlinkedAgency.agency_id, fixture.personnel_id],
      ),
    );
    const {
      rows: [elsewherePublished],
    } = await withDb((connection) =>
      connection.query<{ discipline_count: number }>(
        "select discipline_count from public.site_agency_page where agency_id = $1",
        [unlinkedAgency.agency_id],
      ),
    );
    expect(elsewhereDetail.counts.discipline).toBe(
      elsewherePublished.discipline_count,
    );
    for (const employee of elsewhereDetail.employees.filter(
      (employee) => employee.entry.personnel_id === fixture.personnel_id,
    )) {
      expect(employee.disciplineCount).toBe(remaining.personnel_total);
      const {
        rows: [assignment],
      } = await withDb((connection) =>
        connection.query<{ person_discipline_count: number }>(
          "select person_discipline_count from public.site_assignment where agency_personnel_id = $1",
          [employee.entry.id],
        ),
      );
      expect(employee.personnelDisciplineCount).toBe(
        assignment.person_discipline_count,
      );
    }
  } finally {
    await withDb((connection) => connection.query("rollback"));
  }
});

test("education loader keeps recorded date text, numeric credits, and stable newest-first order", async () => {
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

  const actual = await loadEducationForPersonnel(person.personnel_id);
  expect(actual).toHaveLength(expected.length);
  expect(actual).toEqual(
    expected.map((row) => ({
      id: row.id,
      name: row.name,
      completionDate: row.completion_date,
      credits: row.credits,
      sponsorName: row.sponsor_name,
      sponsorInstructor: row.sponsor_instructor,
    })),
  );
  expect(await loadEducationForPersonnel("no-such-personnel-id")).toEqual([]);
});
