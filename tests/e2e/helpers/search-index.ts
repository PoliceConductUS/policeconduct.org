import dotenv from "dotenv";
import { Client } from "pg";
import { createIndex, close } from "pagefind";

// The pages the masthead search tests index. Each one is chosen by a database
// query when the tests start; no row id or name is written in this file.
export type SearchFixturePage = { path: string; title: string };

export type SearchFixture = {
  texasAgency: SearchFixturePage;
  outsideAgency: SearchFixturePage;
  federalAgency: SearchFixturePage;
  texasCivilCase: SearchFixturePage;
  people: SearchFixturePage[];
};

const agencySql = (stateTest: string) => `
  select page.path, ap.name as title
  from public.site_agency_page ap
  join public.page_path page
    on page.page_type = 'agency'
   and page.entity_kind = 'Agency'
   and page.entity_id = ap.agency_id
   and page.status = 'published'
  join public.agency agency on agency.id = ap.agency_id
  join public.site_location_state state
    on state.location_path_id = agency.location_path_id
  where state.state_name ${stateTest}
    and ap.name ilike '%police department%'
  order by page.path
  limit 1`;

const one = async (client: Client, label: string, sql: string) => {
  const { rows } = await client.query<SearchFixturePage>(sql);
  if (rows.length !== 1) throw new Error(`No ${label} to index.`);
  return rows[0];
};

export const loadSearchFixture = async (): Promise<SearchFixture> => {
  const fixtureEnv: Record<string, string> = {};
  dotenv.config({
    path: ".env",
    processEnv: fixtureEnv,
    override: true,
    quiet: true,
  });
  const client = new Client({
    connectionString: process.env.DATABASE_URL ?? fixtureEnv.DATABASE_URL,
  });
  await client.connect();
  try {
    const texasAgency = await one(
      client,
      "Texas agency page",
      agencySql("= 'Texas'"),
    );
    const outsideAgency = await one(
      client,
      "agency page outside Texas",
      agencySql("<> 'Texas'"),
    );
    const federalAgency = await one(
      client,
      "federal agency page",
      `select page.path, fp.name as title
       from public.site_federal_agency_page fp
       join public.page_path page
         on page.page_type = 'federal_agency'
        and page.entity_kind = 'FederalAgency'
        and page.entity_id = fp.federal_agency_id
        and page.status = 'published'
       order by page.path
       limit 1`,
    );
    const texasCivilCase = await one(
      client,
      "civil case linked to a Texas agency",
      `select page.path, cp.title
       from public.site_civil_case_page cp
       join public.page_path page
         on page.page_type = 'civil_case'
        and page.entity_kind = 'CivilCase'
        and page.entity_id = cp.civil_case_id
        and page.status = 'published'
       where exists (
         select 1
         from public.civil_case_personnel link
         join public.agency_personnel assignment
           on assignment.id = link.agency_personnel_id
         join public.agency agency on agency.id = assignment.agency_id
         join public.site_location_state state
           on state.location_path_id = agency.location_path_id
         where link.civil_case_id = cp.civil_case_id
           and state.state_name = 'Texas'
       )
       order by page.path
       limit 1`,
    );
    // Candidates for "a person whose name is only on pages about them". The
    // test keeps the first one whose name is on no other indexed page.
    const people = (
      await client.query<SearchFixturePage>(
        `select page.path, pp.full_name as title
         from public.site_personnel_page pp
         join public.page_path page
           on page.page_type = 'personnel'
          and page.entity_kind = 'Personnel'
          and page.entity_id = pp.personnel_id
          and page.status = 'published'
         where pp.civil_case_count = 0 and pp.report_count = 0
         order by page.path
         limit 25`,
      )
    ).rows;
    if (people.length === 0) throw new Error("No person profile to index.");
    return {
      texasAgency,
      outsideAgency,
      federalAgency,
      texasCivilCase,
      people,
    };
  } finally {
    await client.end();
  }
};

export type SearchIndexFile = { content: Uint8Array; path: string };

// Builds a Pagefind index of the given rendered pages with the production
// search engine, and returns the files a browser loads from /pagefind/.
export const buildSearchIndex = async (
  pages: { content: string; url: string }[],
): Promise<SearchIndexFile[]> => {
  const { index, errors } = await createIndex();
  if (errors.length > 0 || !index) {
    throw new Error(`Pagefind did not create an index: ${errors.join("; ")}`);
  }
  try {
    for (const page of pages) {
      const added = await index.addHTMLFile(page);
      if (added.errors.length > 0) {
        throw new Error(`Pagefind rejected ${page.url}: ${added.errors}`);
      }
    }
    const generated = await index.getFiles();
    if (generated.errors.length > 0) {
      throw new Error(`Pagefind wrote no files: ${generated.errors}`);
    }
    return generated.files;
  } finally {
    await close();
  }
};

export const searchAssetContentType = (asset: string) =>
  asset.endsWith(".js")
    ? "text/javascript"
    : asset.endsWith(".wasm")
      ? "application/wasm"
      : "application/octet-stream";
