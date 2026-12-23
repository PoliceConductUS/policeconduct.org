import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { RecaptchaEnterpriseServiceClient } from "@google-cloud/recaptcha-enterprise";
import { S3Client } from "@aws-sdk/client-s3";
import { SNSClient } from "@aws-sdk/client-sns";

process.env.SENTRY_DSN = "";
process.env.SENTRY_ENVIRONMENT = "";
process.env.SUBMISSIONS_BUCKET = "test-submissions-bucket";
process.env.SUBMISSIONS_KMS_KEY_ID = "test-kms-key";
process.env.DRAFTS_BUCKET = "test-drafts-bucket";
process.env.DRAFTS_KMS_KEY_ID = "test-drafts-kms-key";
process.env.EMAIL_VERIFICATION_FROM_ADDRESS = "noreply@mail.policeconduct.org";
process.env.EMAIL_VERIFICATION_HMAC_SECRET = "test-hmac-secret";
// Tests run as the production forms API unless they set another environment.
process.env.FORMS_ORIGIN_ENVIRONMENT = "production";
process.env.FORMS_API_VERSION = "0123456789abcdef0123456789abcdef01234567";
process.env.RELEASE_DATA_BUCKET = "prod-roster";

const { __testables, handler } = await import("./index.mjs");

function apiEvent({ method, path, origin, body }) {
  return {
    rawPath: path,
    headers: origin === undefined ? {} : { Origin: origin },
    requestContext: {
      requestId: "req_test",
      http: { method, path, sourceIp: "203.0.113.10", userAgent: "test" },
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  };
}

const WRITE_ROUTES = [
  "/forms/submit",
  "/forms/draft",
  "/forms/verify-link",
  "/forms/resend-verification",
];

const UNTRUSTED_ORIGINS = [
  // No Origin header at all — the curl default, and the bug in INS-21.
  undefined,
  "https://policeconduct.org.attacker.example",
  "https://evil.example",
  // Right host, wrong scheme.
  "http://www.policeconduct.org",
  // Preview pattern must not be satisfiable by a suffix.
  "https://pr-1.preview.policeconduct.org.evil.example",
];

test("sendVerificationEmail sends the expected Resend request", async () => {
  process.env.RESEND_API_KEY = "re_test_123";

  const originalFetch = global.fetch;
  let capturedUrl = "";
  let capturedInit = null;
  global.fetch = async (url, init) => {
    capturedUrl = String(url);
    capturedInit = init;
    return new Response(JSON.stringify({ id: "email_123" }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  };

  try {
    const result = await __testables.sendVerificationEmail({
      formName: "contact",
      origin: "https://www.policeconduct.org",
      submissionId: "sub_123",
      toAddress: "person@example.org",
      token: "verify.token",
      ttlMs: 900000,
    });

    assert.equal(capturedUrl, "https://api.resend.com/emails");
    assert.equal(capturedInit.method, "POST");
    assert.equal(capturedInit.headers.Authorization, "Bearer re_test_123");

    const requestBody = JSON.parse(capturedInit.body);
    assert.equal(
      requestBody.subject,
      "Confirm your email address for PoliceConduct.org",
    );
    assert.match(
      requestBody.text,
      /Please confirm your email address by opening this link:/,
    );
    assert.doesNotMatch(
      requestBody.text.replace(/https?:\/\/\S+/g, ""),
      /verif(?:y|ied|ication)/i,
    );
    assert.equal(requestBody.from, "noreply@mail.policeconduct.org");
    assert.deepEqual(requestBody.to, ["person@example.org"]);
    assert.match(
      requestBody.text,
      /https:\/\/www\.policeconduct\.org\/verify\/\?token=verify\.token/,
    );
    assert.deepEqual(requestBody.tags, [
      { name: "formName", value: "contact" },
      { name: "submissionId", value: "sub_123" },
      { name: "replacement", value: "false" },
      { name: "environment", value: "unknown" },
    ]);
    assert.deepEqual(result, { id: "email_123" });
  } finally {
    global.fetch = originalFetch;
  }
});

test("sendVerificationEmail surfaces Resend API failures", async () => {
  process.env.RESEND_API_KEY = "re_test_123";

  const originalFetch = global.fetch;
  global.fetch = async () =>
    new Response(JSON.stringify({ message: "invalid sender" }), {
      status: 422,
      headers: { "content-type": "application/json" },
    });

  try {
    await assert.rejects(
      () =>
        __testables.sendVerificationEmail({
          formName: "contact",
          origin: "https://www.policeconduct.org",
          submissionId: "sub_123",
          toAddress: "person@example.org",
          token: "verify.token",
          ttlMs: 900000,
        }),
      /Resend email send failed \(422\): invalid sender/,
    );
  } finally {
    global.fetch = originalFetch;
  }
});

test("verificationConfig requires RESEND_API_KEY", () => {
  const previousKey = process.env.RESEND_API_KEY;
  delete process.env.RESEND_API_KEY;

  try {
    assert.throws(
      () => __testables.verificationConfig(),
      /Missing RESEND_API_KEY/,
    );
  } finally {
    if (previousKey === undefined) {
      delete process.env.RESEND_API_KEY;
    } else {
      process.env.RESEND_API_KEY = previousKey;
    }
  }
});

test("every write route rejects an unverifiable origin with 403", async () => {
  for (const path of WRITE_ROUTES) {
    for (const origin of UNTRUSTED_ORIGINS) {
      const response = await handler(
        apiEvent({
          method: "POST",
          path,
          origin,
          body: {
            formName: "dataSubjectAccessRequest",
            recaptchaToken: "bogus",
            data: { email: "person@example.org" },
          },
        }),
      );

      const label = `${path} origin=${origin ?? "(absent)"}`;
      assert.equal(response.statusCode, 403, `${label} should be rejected`);

      const body = JSON.parse(response.body);
      assert.equal(body.error, "Origin not allowed.", label);
      // The old missing-origin path answered 200 with a message that told the
      // caller their submission had been received. It had not been.
      assert.equal(body.message, undefined, `${label} must not reassure`);
      assert.equal(body.verificationFailureReason, undefined, label);
      // CORS headers must not be echoed to an origin we just refused.
      assert.equal(
        response.headers["access-control-allow-origin"],
        undefined,
        label,
      );
    }
  }
});

test("a rejected write never reaches S3", async () => {
  // The point of the gate is that nothing is persisted, so assert on the
  // storage layer directly rather than on the status code alone. Every write
  // in this Lambda goes through this one client.
  const originalSend = S3Client.prototype.send;
  const commands = [];
  S3Client.prototype.send = async function (command) {
    commands.push(command?.constructor?.name ?? "unknown");
    throw new Error("S3 must not be called for a rejected write");
  };

  try {
    for (const path of WRITE_ROUTES) {
      const response = await handler(
        apiEvent({
          method: "POST",
          path,
          body: { formName: "contact", recaptchaToken: "bogus", data: {} },
        }),
      );
      assert.equal(response.statusCode, 403, path);
    }
    assert.deepEqual(commands, [], "no S3 command should be issued");
  } finally {
    S3Client.prototype.send = originalSend;
  }
});

async function withOriginEnvironment(value, run) {
  const previous = process.env.FORMS_ORIGIN_ENVIRONMENT;
  if (value === undefined) delete process.env.FORMS_ORIGIN_ENVIRONMENT;
  else process.env.FORMS_ORIGIN_ENVIRONMENT = value;
  try {
    return await run();
  } finally {
    if (previous === undefined) delete process.env.FORMS_ORIGIN_ENVIRONMENT;
    else process.env.FORMS_ORIGIN_ENVIRONMENT = previous;
  }
}

const RELEASE_SHA = "0123456789abcdef0123456789abcdef01234567";

// Each origin is checked under the environment of the forms API that serves it.
const ALLOWED = {
  production: [
    "https://policeconduct.org",
    "https://www.policeconduct.org",
    "https://abc1234.release.policeconduct.org",
    `https://${RELEASE_SHA}.release.policeconduct.org`,
    "https://gfn.release.policeconduct.org",
    // Hostnames are case-insensitive, as WWW. already is.
    "https://ABC1234.RELEASE.POLICECONDUCT.ORG",
  ],
  preview: [
    "https://pr-42.preview.policeconduct.org",
    "https://gfn.preview.policeconduct.org",
  ],
};

// Origins both environments refuse, besides UNTRUSTED_ORIGINS.
const REFUSED_EVERYWHERE = [
  "https://release.policeconduct.org",
  "https://preview.policeconduct.org",
  "https://a.b.release.policeconduct.org",
  "https://a.b.preview.policeconduct.org",
  "https://-abc.release.policeconduct.org",
  "https://abc-.preview.policeconduct.org",
  `https://${"a".repeat(64)}.release.policeconduct.org`,
  "https://abc1234.release.policeconduct.org.evil.example",
  "https://pr-1.preview.policeconduct.org.evil.example",
  "http://abc1234.release.policeconduct.org",
  "http://pr-42.preview.policeconduct.org",
];

const REFUSED = {
  production: [...REFUSED_EVERYWHERE, ...ALLOWED.preview, ...UNTRUSTED_ORIGINS],
  preview: [...REFUSED_EVERYWHERE, ...ALLOWED.production, ...UNTRUSTED_ORIGINS],
};

async function assertOriginAllowed(origin) {
  // The Lambda echoes the origin as the URL parser serializes it.
  const echoed = new URL(origin).origin;
  const preflight = await handler(
    apiEvent({ method: "OPTIONS", path: "/forms/submit", origin }),
  );
  assert.equal(preflight.statusCode, 204, `${origin} preflight`);
  assert.equal(
    preflight.headers["access-control-allow-origin"],
    echoed,
    `${origin} preflight echoes the origin`,
  );

  const response = await handler(
    apiEvent({
      method: "POST",
      path: "/forms/submit",
      origin,
      // No formName: submitForm's own validation answers, which proves the
      // origin gate passed without needing a live reCAPTCHA assessment.
      body: { recaptchaToken: "bogus", data: {} },
    }),
  );
  assert.equal(response.statusCode, 400, `${origin} should reach submitForm`);
  assert.equal(
    JSON.parse(response.body).error,
    "Missing required formName.",
    origin,
  );
  assert.equal(response.headers["access-control-allow-origin"], echoed);
}

async function assertOriginRefused(origin) {
  const label = `origin=${origin ?? "(absent)"}`;
  for (const method of ["OPTIONS", "POST"]) {
    for (const path of WRITE_ROUTES) {
      const response = await handler(
        apiEvent({
          method,
          path,
          origin,
          body:
            method === "POST"
              ? { formName: "contact", recaptchaToken: "bogus", data: {} }
              : undefined,
        }),
      );
      assert.equal(response.statusCode, 403, `${method} ${path} ${label}`);
      assert.equal(
        JSON.parse(response.body).error,
        "Origin not allowed.",
        `${method} ${path} ${label}`,
      );
      assert.equal(
        response.headers?.["access-control-allow-origin"],
        undefined,
        `${method} ${path} ${label} carries no CORS header`,
      );
    }
  }
}

test("an allowed origin still reaches the submit handler in its own environment", async () => {
  for (const [environment, origins] of Object.entries(ALLOWED)) {
    await withOriginEnvironment(environment, async () => {
      for (const origin of origins) await assertOriginAllowed(origin);
    });
  }
});

test("each forms API refuses every origin outside its own environment", async () => {
  for (const [environment, origins] of Object.entries(REFUSED)) {
    await withOriginEnvironment(environment, async () => {
      for (const origin of origins) await assertOriginRefused(origin);
    });
  }
});

test("a missing or unknown FORMS_ORIGIN_ENVIRONMENT fails every request", async () => {
  for (const value of [undefined, "", "prod", "Production"]) {
    await withOriginEnvironment(value, async () => {
      for (const event of [
        apiEvent({
          method: "OPTIONS",
          path: "/forms/submit",
          origin: "https://www.policeconduct.org",
        }),
        apiEvent({
          method: "POST",
          path: "/forms/submit",
          origin: "https://www.policeconduct.org",
          body: { recaptchaToken: "bogus", data: {} },
        }),
        apiEvent({ method: "GET", path: "/forms/draft" }),
      ]) {
        await assert.rejects(handler(event), {
          message: "Missing or unknown FORMS_ORIGIN_ENVIRONMENT",
        });
      }
    });
  }
});

test("same-origin GET reads are not gated on Origin", async () => {
  // Browsers omit Origin on same-origin GET. Draft restore and status polling
  // are same-origin GETs from our own pages; gating them breaks real users.
  const draft = await handler(
    apiEvent({ method: "GET", path: "/forms/draft" }),
  );
  assert.equal(draft.statusCode, 200);

  const status = await handler(apiEvent({ method: "GET", path: "/status/" }));
  assert.notEqual(status.statusCode, 403);
});

test("a path the API does not serve is 404 for every method and origin", async () => {
  for (const path of ["/.env", "/api/.env", "/forms", "/forms/submit/x", "/"])
    for (const method of ["GET", "POST", "PUT", "OPTIONS"])
      for (const origin of [undefined, "https://www.policeconduct.org"]) {
        const result = await handler(apiEvent({ method, path, origin }));
        assert.equal(result.statusCode, 404, `${method} ${path}`);
      }
  const wrongMethod = await handler(
    apiEvent({ method: "PUT", path: "/forms/submit" }),
  );
  assert.equal(wrongMethod.statusCode, 405);
});

test("path prefix /api is stripped before route matching", async () => {
  // CloudFront routes /api/* to the Lambda; the gate must see the real path.
  const response = await handler({
    rawPath: "/api/forms/submit",
    headers: {},
    requestContext: {
      requestId: "req_test",
      http: {
        method: "POST",
        path: "/api/forms/submit",
        sourceIp: "203.0.113.10",
      },
    },
    body: JSON.stringify({ formName: "contact", recaptchaToken: "bogus" }),
  });

  assert.equal(response.statusCode, 403);
  assert.equal(JSON.parse(response.body).error, "Origin not allowed.");
});

test("origin header casing does not change the verdict", async () => {
  for (const headerName of ["origin", "Origin", "ORIGIN"]) {
    const response = await handler({
      rawPath: "/forms/submit",
      headers: { [headerName]: "https://www.policeconduct.org" },
      requestContext: {
        requestId: "req_test",
        http: {
          method: "POST",
          path: "/forms/submit",
          sourceIp: "203.0.113.10",
        },
      },
      body: JSON.stringify({ recaptchaToken: "bogus" }),
    });

    assert.notEqual(response.statusCode, 403, `${headerName} should be read`);
  }
});

test("personnel suggestions and edits reach normal reCAPTCHA validation", async (t) => {
  setEnv(t, { RECAPTCHA_SITE_KEY: "fixture", RECAPTCHA_PROJECT_ID: "test" });
  t.mock.method(console, "info", () => {});
  for (const formName of ["personnelNew", "officerEdit"]) {
    const response = await __testables.submitForm(
      {
        requestContext: { http: { sourceIp: "203.0.113.10" } },
        body: JSON.stringify({
          formName,
          data: { submitterEmail: "person@example.org" },
        }),
      },
      "req_test",
    );
    assert.equal(response.statusCode, 400);
    assert.match(JSON.parse(response.body).error, /recaptcha/i);
  }
});

// Must run before any test builds a working reCAPTCHA client, because the
// client is kept for the life of the module.
test("a failed reCAPTCHA client is not kept, so the next request builds a new one", async (t) => {
  const keys = [
    "RECAPTCHA_SITE_KEY",
    "RECAPTCHA_PROJECT_ID",
    "RECAPTCHA_SERVICE_ACCOUNT_EMAIL",
    "RECAPTCHA_WIF_PROVIDER_RESOURCE_NAME",
    "RECAPTCHA_WIF_AUDIENCE",
  ];
  const previous = Object.fromEntries(
    keys.map((key) => [key, process.env[key]]),
  );
  t.after(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  t.mock.method(
    RecaptchaEnterpriseServiceClient.prototype,
    "createAssessment",
    async () => [
      { tokenProperties: { valid: false, invalidReason: "MALFORMED" } },
    ],
  );
  const submit = () =>
    __testables.submitForm(
      {
        requestContext: { http: { sourceIp: "203.0.113.10" } },
        body: JSON.stringify({
          formName: "contact",
          recaptchaToken: "test-token",
          data: {},
        }),
      },
      "req_test",
    );

  process.env.RECAPTCHA_SITE_KEY = "fixture";
  process.env.RECAPTCHA_PROJECT_ID = "test";
  delete process.env.RECAPTCHA_SERVICE_ACCOUNT_EMAIL;
  delete process.env.RECAPTCHA_WIF_PROVIDER_RESOURCE_NAME;
  delete process.env.RECAPTCHA_WIF_AUDIENCE;
  await assert.rejects(submit, /Missing RECAPTCHA_SERVICE_ACCOUNT_EMAIL/);

  process.env.RECAPTCHA_SERVICE_ACCOUNT_EMAIL = "test@example.org";
  process.env.RECAPTCHA_WIF_PROVIDER_RESOURCE_NAME =
    "projects/1/locations/global/workloadIdentityPools/test/providers/test";
  process.env.RECAPTCHA_WIF_AUDIENCE =
    "//iam.googleapis.com/projects/1/locations/global/workloadIdentityPools/test/providers/test";
  const response = await submit();
  assert.equal(response.statusCode, 400, response.body);
  assert.match(JSON.parse(response.body).error, /Invalid reCAPTCHA token/);
});

test("every submission is saved, and one from an unknown or missing release is logged", async (t) => {
  const oldProduction = "prod-temp";
  const newProduction = "next-release";
  const previewOnlyFolder = "preview-folder";
  const releases = new Map([
    ["prod-roster", [oldProduction, newProduction]],
    ["preview-roster", [previewOnlyFolder]],
  ]);
  const writes = [];
  t.mock.method(S3Client.prototype, "send", async (command) => {
    const { Bucket, Key, Body } = command.input;
    if (command.constructor.name === "PutObjectCommand") {
      writes.push(JSON.parse(Body));
      return {};
    }
    assert.equal(command.constructor.name, "HeadObjectCommand");
    if (
      !releases
        .get(Bucket)
        ?.some((id) => Key === `builds/${id}/build/release.json`)
    ) {
      throw Object.assign(new Error("Not found"), {
        $metadata: { httpStatusCode: 404 },
      });
    }
    return {};
  });
  t.mock.method(
    RecaptchaEnterpriseServiceClient.prototype,
    "createAssessment",
    async () => [
      {
        tokenProperties: { valid: true, action: "contactSubmit" },
        riskAnalysis: { score: 0.9 },
      },
    ],
  );
  const previous = {};
  const config = {
    RECAPTCHA_SITE_KEY: "fixture",
    RECAPTCHA_PROJECT_ID: "test",
    RECAPTCHA_SERVICE_ACCOUNT_EMAIL: "test@example.org",
    RECAPTCHA_WIF_PROVIDER_RESOURCE_NAME:
      "projects/1/locations/global/workloadIdentityPools/test/providers/test",
    RECAPTCHA_WIF_AUDIENCE:
      "//iam.googleapis.com/projects/1/locations/global/workloadIdentityPools/test/providers/test",
    RELEASE_DATA_BUCKET: "prod-roster",
  };
  for (const [key, value] of Object.entries(config)) {
    previous[key] = process.env[key];
    process.env[key] = value;
  }
  t.after(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  const warnings = [];
  t.mock.method(console, "warn", (line) => warnings.push(JSON.parse(line)));
  const sent = [];
  for (const [bucket, origin, releaseId, known] of [
    ["prod-roster", "https://www.policeconduct.org", oldProduction, true],
    [
      "preview-roster",
      "https://pr-42.preview.policeconduct.org",
      previewOnlyFolder,
      true,
    ],
    ["prod-roster", "https://www.policeconduct.org", previewOnlyFolder, false],
    [
      "preview-roster",
      "https://pr-42.preview.policeconduct.org",
      oldProduction,
      false,
    ],
    ["prod-roster", "https://www.policeconduct.org", undefined, false],
    ["prod-roster", "https://www.policeconduct.org", "../bad", false],
    ["prod-roster", "https://www.policeconduct.org", "missing-folder", false],
  ]) {
    process.env.RELEASE_DATA_BUCKET = bucket;
    const response = await withOriginEnvironment(
      bucket === "preview-roster" ? "preview" : "production",
      () =>
        handler(
          apiEvent({
            method: "POST",
            path: "/api/forms/submit",
            origin,
            body: {
              formName: "contact",
              releaseId,
              dataVersion: known ? "000014" : undefined,
              recaptchaToken: "test-token",
              data: {},
            },
          }),
        ),
    );
    assert.equal(response.statusCode, 200, response.body);
    sent.push({ releaseId, known });
  }
  assert.deepEqual(
    writes.map(({ formsApiVersion, payload }) => [
      formsApiVersion,
      payload.releaseId,
      payload.dataVersion,
    ]),
    sent.map(({ releaseId, known }) => [
      process.env.FORMS_API_VERSION,
      releaseId,
      known ? "000014" : undefined,
    ]),
  );
  const logged = (msg) => warnings.filter((entry) => entry.msg === msg);
  const unknown = sent.filter(({ known }) => !known);
  assert.deepEqual(
    logged("forms.submit.release_mismatch").map(({ releaseId }) => releaseId),
    unknown.map(({ releaseId }) => releaseId ?? null),
  );
  assert.equal(
    logged("forms.submit.data_version_missing").length,
    unknown.length,
  );
});

test("a failed release lookup still saves the submission", async (t) => {
  setEnv(t, RECAPTCHA_TEST_CONFIG);
  mockValidRecaptcha(t);
  const puts = [];
  const errors = [];
  t.mock.method(console, "error", (line) => errors.push(String(line)));
  t.mock.method(S3Client.prototype, "send", async (command) => {
    if (command.constructor.name === "HeadObjectCommand")
      throw Object.assign(new Error("Slow down"), {
        $metadata: { httpStatusCode: 503 },
      });
    if (command.constructor.name === "PutObjectCommand")
      puts.push(command.input.Key);
    return {};
  });
  const response = await handler(submitEvent());
  assert.equal(response.statusCode, 200, response.body);
  assert.equal(puts.length, 1);
  assert.ok(
    errors.some(
      (line) =>
        line.includes("forms.submit.release_lookup_failed") &&
        line.includes("Slow down"),
    ),
  );
});

for (const name of ["RELEASE_DATA_BUCKET", "FORMS_API_VERSION"]) {
  test(`a missing ${name} fails the submission before anything is stored`, async (t) => {
    setEnv(t, { ...RECAPTCHA_TEST_CONFIG, [name]: undefined });
    mockValidRecaptcha(t);
    const calls = [];
    t.mock.method(S3Client.prototype, "send", async (command) => {
      calls.push(command.constructor.name);
      return {};
    });
    const response = await handler(submitEvent());
    assert.equal(response.statusCode, 500, response.body);
    assert.deepEqual(calls, []);
  });
}

function submitEvent() {
  return apiEvent({
    method: "POST",
    path: "/api/forms/submit",
    origin: "https://www.policeconduct.org",
    body: {
      formName: "contact",
      releaseId: "prod-temp",
      dataVersion: "000014",
      recaptchaToken: "test-token",
      data: {},
    },
  });
}

test("the release lookup does not wait for reCAPTCHA, and its failure does not outrank a failed reCAPTCHA", async (t) => {
  const order = [];
  let valid = true;
  t.mock.method(S3Client.prototype, "send", async (command) => {
    if (command.constructor.name === "HeadObjectCommand") {
      order.push("release lookup");
      if (!valid) throw new Error("S3 unavailable");
    }
    return {};
  });
  t.mock.method(
    RecaptchaEnterpriseServiceClient.prototype,
    "createAssessment",
    async () => {
      order.push("reCAPTCHA");
      return [
        {
          tokenProperties: { valid, action: "contactSubmit" },
          riskAnalysis: { score: 0.9 },
        },
      ];
    },
  );
  const previous = {};
  const config = {
    RECAPTCHA_SITE_KEY: "fixture",
    RECAPTCHA_PROJECT_ID: "test",
    RECAPTCHA_SERVICE_ACCOUNT_EMAIL: "test@example.org",
    RECAPTCHA_WIF_PROVIDER_RESOURCE_NAME:
      "projects/1/locations/global/workloadIdentityPools/test/providers/test",
    RECAPTCHA_WIF_AUDIENCE:
      "//iam.googleapis.com/projects/1/locations/global/workloadIdentityPools/test/providers/test",
    RELEASE_DATA_BUCKET: "prod-roster",
  };
  for (const [key, value] of Object.entries(config)) {
    previous[key] = process.env[key];
    process.env[key] = value;
  }
  t.after(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  const submit = () =>
    handler(
      apiEvent({
        method: "POST",
        path: "/api/forms/submit",
        origin: "https://www.policeconduct.org",
        body: {
          formName: "contact",
          releaseId: "prod-temp",
          recaptchaToken: "test-token",
          data: {},
        },
      }),
    );

  assert.equal((await submit()).statusCode, 200);
  assert.deepEqual(order, ["release lookup", "reCAPTCHA"]);

  valid = false;
  const rejected = await submit();
  assert.equal(rejected.statusCode, 400, rejected.body);
  assert.match(rejected.body, /reCAPTCHA/);
});

// --- INS-35: submission notification ----------------------------------------
//
// The requirement these cover is not "an email got sent". It is that whoever
// works the queue can tell a DSAR from a volunteer signup by looking at the
// subject line, without opening the object. That is a subject-line fact, so it
// is testable without AWS.

test("a DSAR is marked in the subject line", () => {
  const subject = __testables.submissionNotificationSubject({
    eventType: "verified",
    formName: "dataSubjectAccessRequest",
    submissionId: "sub_abc123",
  });

  assert.ok(
    subject.includes("[DSAR]"),
    `expected a DSAR marker in ${JSON.stringify(subject)}`,
  );
  assert.ok(subject.includes("sub_abc123"));
});

test("form types without a statutory clock are not marked as DSARs", () => {
  for (const formName of [
    "contact",
    "volunteer",
    "agencyNew",
    "reportNew",
    "civilLitigationNew",
  ]) {
    const subject = __testables.submissionNotificationSubject({
      eventType: "verified",
      formName,
      submissionId: "sub_abc123",
    });
    assert.ok(
      !subject.includes("[DSAR]"),
      `${formName} must not be labelled a DSAR: ${subject}`,
    );
  }
});

test("preview submissions are labelled so a drill is never read as a real request", () => {
  process.env.NOTIFICATION_ENV_LABEL = "preview";
  try {
    const subject = __testables.submissionNotificationSubject({
      eventType: "verified",
      formName: "dataSubjectAccessRequest",
      submissionId: "sub_abc123",
    });
    assert.ok(subject.startsWith("[PREVIEW] "), subject);
    assert.ok(subject.includes("[DSAR]"), subject);
  } finally {
    delete process.env.NOTIFICATION_ENV_LABEL;
  }
});

test("the subject stays inside the SNS 100-character ASCII limit", () => {
  const subject = __testables.submissionNotificationSubject({
    eventType: "verified",
    formName: "dataSubjectAccessRequest",
    submissionId: "x".repeat(400),
  });

  assert.ok(subject.length <= 100, `subject was ${subject.length} chars`);
  assert.ok(!/[\r\n]/.test(subject));
  assert.match(subject, /^[\x20-\x7E]+$/);
});

test("the notification body carries routing facts and no submission content", () => {
  const body = __testables.submissionNotificationBody({
    eventType: "verified",
    formName: "dataSubjectAccessRequest",
    submissionId: "sub_abc123",
    bucket: "policeconduct-submissions-942370948729",
    key: "submissions/2026-08-24/dataSubjectAccessRequest/sub_abc123.json",
    occurredAt: "2026-08-24T12:00:00.000Z",
  });

  assert.ok(body.includes("sub_abc123"));
  assert.ok(body.includes("submissions/2026-08-24/"));
  assert.ok(body.includes("5 business days"));
  // The body is built only from routing arguments, so there is no path by
  // which submitter-supplied fields reach it. Assert the shape that guarantees
  // that: every line is one of the known keys or prose.
  for (const line of body.split("\n")) {
    if (line === "" || !line.includes(":")) {
      continue;
    }
    const field = line.split(":")[0].trim();
    assert.ok(
      [
        "event",
        "formName",
        "submissionId",
        "occurredAt",
        "bucket",
        "key",
      ].includes(field) || /^[A-Z]/.test(line),
      `unexpected field in notification body: ${line}`,
    );
  }
});

test("a missing topic is reported, not swallowed", async () => {
  delete process.env.SUBMISSION_NOTIFICATIONS_TOPIC_ARN;

  const warnings = [];
  const originalWarn = console.warn;
  console.warn = (line) => warnings.push(line);

  try {
    const result = await __testables.publishSubmissionNotification({
      eventType: "verified",
      formName: "dataSubjectAccessRequest",
      submissionId: "sub_abc123",
      bucket: "b",
      key: "k",
      occurredAt: "2026-08-24T12:00:00.000Z",
      requestId: "req_1",
    });

    assert.deepEqual(result, {
      published: false,
      reason: "topic_not_configured",
    });
    // A log search finds this state by this exact line. No alarm reads it;
    // when it leaves nobody told, forms.notify.nobody_told alarms.
    assert.equal(warnings.length, 1);
    assert.equal(
      JSON.parse(warnings[0]).msg,
      "forms.notify.topic_not_configured",
    );
  } finally {
    console.warn = originalWarn;
  }
});

test("an unconfigured recipient list is reported, not swallowed", async () => {
  delete process.env.SUBMISSION_NOTIFICATION_RECIPIENTS;

  const warnings = [];
  const originalWarn = console.warn;
  console.warn = (line) => warnings.push(line);

  try {
    const result = await __testables.sendSubmissionNotificationEmail({
      eventType: "verified",
      formName: "dataSubjectAccessRequest",
      submissionId: "sub_abc123",
      bucket: "b",
      key: "k",
      occurredAt: "2026-09-16T12:00:00.000Z",
      requestId: "req_1",
    });

    assert.equal(result.sent, false);
    assert.equal(result.reason, "recipients_not_configured");
    // This is the INS-20 state. A log search finds it by this exact string.
    assert.equal(
      JSON.parse(warnings.at(-1)).msg,
      "forms.notify.recipients_not_configured",
    );
  } finally {
    console.warn = originalWarn;
  }
});

test("the notification email goes to every configured recipient with a DSAR subject", async () => {
  process.env.RESEND_API_KEY = "re_test_123";
  process.env.SUBMISSION_NOTIFICATION_RECIPIENTS =
    "hello@policeconduct.org, queue@example.net";

  const originalFetch = global.fetch;
  let captured = null;
  global.fetch = async (url, init) => {
    captured = { url: String(url), body: JSON.parse(init.body) };
    return new Response(JSON.stringify({ id: "email_notify_1" }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  };

  try {
    const result = await __testables.sendSubmissionNotificationEmail({
      eventType: "verified",
      formName: "dataSubjectAccessRequest",
      submissionId: "sub_abc123",
      bucket: "b",
      key: "submissions/2026-09-16/dataSubjectAccessRequest/sub_abc123.json",
      occurredAt: "2026-09-16T12:00:00.000Z",
      requestId: "req_1",
    });

    assert.equal(result.sent, true);
    assert.equal(result.emailId, "email_notify_1");
    assert.deepEqual(captured.body.to, [
      "hello@policeconduct.org",
      "queue@example.net",
    ]);
    // Triage from the subject line, without opening the object.
    assert.ok(captured.body.subject.startsWith("[DSAR] "));
    // The notification is a pointer, never a payload.
    assert.ok(!captured.body.text.includes("@example.com"));
    assert.ok(captured.body.text.includes("submissionId: sub_abc123"));
  } finally {
    global.fetch = originalFetch;
    delete process.env.SUBMISSION_NOTIFICATION_RECIPIENTS;
  }
});

test("a Resend failure is captured rather than thrown at the submitter", async () => {
  process.env.RESEND_API_KEY = "re_test_123";
  process.env.SUBMISSION_NOTIFICATION_RECIPIENTS = "hello@policeconduct.org";

  const originalFetch = global.fetch;
  const errors = [];
  const originalError = console.error;
  console.error = (line) => errors.push(line);
  global.fetch = async () =>
    new Response(JSON.stringify({ message: "nope" }), {
      status: 500,
      headers: { "content-type": "application/json" },
    });

  try {
    const result = await __testables.sendSubmissionNotificationEmail({
      eventType: "verified",
      formName: "contact",
      submissionId: "sub_abc123",
      bucket: "b",
      key: "k",
      occurredAt: "2026-09-16T12:00:00.000Z",
      requestId: "req_1",
    });

    // The submission is already stored. Throwing here would push the submitter
    // to resubmit and duplicate a record about a named person.
    assert.equal(result.sent, false);
    assert.equal(result.reason, "email_failed");
    assert.equal(JSON.parse(errors.at(-1)).msg, "forms.notify.email_failed");
  } finally {
    global.fetch = originalFetch;
    console.error = originalError;
    delete process.env.SUBMISSION_NOTIFICATION_RECIPIENTS;
  }
});

test("a misconfigured transport names the missing variable and leaks no key material", async () => {
  const secret = "re_do_not_log_me_0123456789";
  process.env.RESEND_API_KEY = secret;
  process.env.SUBMISSION_NOTIFICATION_RECIPIENTS = "hello@policeconduct.org";
  const savedFrom = process.env.SUBMISSION_NOTIFICATION_FROM_ADDRESS;
  const savedVerifyFrom = process.env.EMAIL_VERIFICATION_FROM_ADDRESS;
  delete process.env.SUBMISSION_NOTIFICATION_FROM_ADDRESS;
  delete process.env.EMAIL_VERIFICATION_FROM_ADDRESS;

  const errors = [];
  const originalError = console.error;
  console.error = (line) => errors.push(line);

  try {
    const result = await __testables.sendSubmissionNotificationEmail({
      eventType: "verified",
      formName: "dataSubjectAccessRequest",
      submissionId: "sub_abc123",
      bucket: "b",
      key: "k",
      occurredAt: "2026-10-25T12:00:00.000Z",
      requestId: "req_1",
    });

    assert.equal(result.sent, false);
    assert.equal(result.reason, "email_misconfigured");

    const line = errors.at(-1);
    const parsed = JSON.parse(line);
    assert.equal(parsed.msg, "forms.notify.email_misconfigured");
    // Name the variable that is missing, so the fix is obvious from the log.
    assert.deepEqual(parsed.missingConfig, [
      "SUBMISSION_NOTIFICATION_FROM_ADDRESS",
    ]);

    // The point of this assertion: the key IS set on this path, and no part of
    // it -- not the value, not its length, not its prefix -- may reach the log.
    assert.ok(!line.includes(secret));
    assert.ok(!line.includes(String(secret.length)));
    assert.ok(!line.includes("re_"));
  } finally {
    console.error = originalError;
    delete process.env.SUBMISSION_NOTIFICATION_RECIPIENTS;
    delete process.env.RESEND_API_KEY;
    if (savedFrom !== undefined) {
      process.env.SUBMISSION_NOTIFICATION_FROM_ADDRESS = savedFrom;
    }
    if (savedVerifyFrom !== undefined) {
      process.env.EMAIL_VERIFICATION_FROM_ADDRESS = savedVerifyFrom;
    }
  }
});

test("receipts are written beside submissions, never underneath them", () => {
  const key = __testables.notificationReceiptKey({
    submissionId: "sub_abc123",
    eventType: "verified",
    occurredAt: "2026-09-16T12:00:00.000Z",
  });

  assert.equal(key, "notifications/2026-09-16/sub_abc123-verified.json");
  // A receipt under submissions/status/ would match the S3 event filter and
  // notify about itself, forever. A receipt anywhere under submissions/ would
  // also break the INS-20 invariant that a count over submissions/<date>/ is a
  // complete count of real submissions.
  assert.ok(!key.startsWith("submissions/"));
});

test("both verified notification paths failing is called out on its own line", async () => {
  delete process.env.SUBMISSION_NOTIFICATIONS_TOPIC_ARN;
  delete process.env.SUBMISSION_NOTIFICATION_RECIPIENTS;

  const errors = [];
  const originalError = console.error;
  console.error = (line) => errors.push(line);
  const originalWarn = console.warn;
  console.warn = () => {};

  try {
    await __testables.notifySubmissionEvent({
      eventType: "verified",
      formName: "dataSubjectAccessRequest",
      submissionId: "sub_abc123",
      bucket: "b",
      key: "k",
      kmsKeyId: "test-kms-key",
      occurredAt: "2026-09-16T12:00:00.000Z",
      requestId: "req_1",
    });

    const messages = errors.map((line) => JSON.parse(line).msg);
    assert.ok(messages.includes("forms.notify.nobody_told"));
  } finally {
    console.error = originalError;
    console.warn = originalWarn;
  }
});

// ---------------------------------------------------------------------------
// INS-89: the expiry window, and the way out of an expired link.
// ---------------------------------------------------------------------------

test("verification retains the 15-minute default and invalid-config fallback", () => {
  const previous = process.env.EMAIL_VERIFICATION_TTL_SECONDS;
  process.env.RESEND_API_KEY = "re_test_123";
  try {
    for (const value of [undefined, "invalid", "0", "-1"]) {
      if (value === undefined)
        delete process.env.EMAIL_VERIFICATION_TTL_SECONDS;
      else process.env.EMAIL_VERIFICATION_TTL_SECONDS = value;
      assert.equal(__testables.verificationConfig().ttlMs, 900000);
    }
  } finally {
    if (previous === undefined)
      delete process.env.EMAIL_VERIFICATION_TTL_SECONDS;
    else process.env.EMAIL_VERIFICATION_TTL_SECONDS = previous;
  }
});

/**
 * Stand up an in-memory S3 holding one verification record, and a Resend stub.
 *
 * Returns the store so a test can assert on what was written back, which is
 * where the resend count, the rotated secret and the new expiry live.
 */
function withVerificationStore(record, run) {
  const originalSend = S3Client.prototype.send;
  const originalFetch = global.fetch;
  const store = new Map();
  const sent = [];
  if (record) {
    store.set(`submissions/verify/${record.verificationId}.json`, record);
  }

  S3Client.prototype.send = async function (command) {
    const name = command?.constructor?.name ?? "unknown";
    const key = command?.input?.Key;
    if (name === "GetObjectCommand") {
      if (!store.has(key)) {
        const error = new Error("NoSuchKey");
        error.name = "NoSuchKey";
        throw error;
      }
      return {
        Body: { transformToString: async () => JSON.stringify(store.get(key)) },
      };
    }
    if (name === "PutObjectCommand") {
      store.set(key, JSON.parse(command.input.Body));
      return {};
    }
    return {};
  };
  global.fetch = async (_url, init) => {
    sent.push(JSON.parse(init.body));
    return new Response(JSON.stringify({ id: `email_${sent.length}` }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  };

  return (async () => {
    try {
      return await run({ store, sent });
    } finally {
      S3Client.prototype.send = originalSend;
      global.fetch = originalFetch;
    }
  })();
}

function verificationFixture({ ageMs = 0, ttlMs = 900000, ...overrides }) {
  const secret = "test-secret-value";
  const createdAt = new Date(Date.now() - ageMs).toISOString();
  return {
    secret,
    record: {
      createdAt,
      email: "person@example.org",
      expiresAt: new Date(Date.now() - ageMs + ttlMs).toISOString(),
      formName: "reportNew",
      resendCount: 0,
      secretHash: __testables.hashVerificationSecret(
        "verif_abc",
        secret,
        process.env.EMAIL_VERIFICATION_HMAC_SECRET,
      ),
      submissionId: "sub_abc",
      usedAt: null,
      verificationId: "verif_abc",
      verifiedAt: null,
      ...overrides,
    },
  };
}

function verifyEvent(path, token) {
  return apiEvent({
    method: "POST",
    path,
    origin: "https://www.policeconduct.org",
    body: { token },
  });
}

test("an expired link is no longer a dead end: it offers a resend", async () => {
  process.env.RESEND_API_KEY = "re_test_123";
  const { record, secret } = verificationFixture({
    // An expired link remains recoverable after the 15-minute window.
    ageMs: 48 * 60 * 60 * 1000,
  });

  await withVerificationStore(record, async () => {
    const response = await handler(
      verifyEvent("/forms/verify-link", `verif_abc.${secret}`),
    );
    assert.equal(response.statusCode, 400);
    const body = JSON.parse(response.body);
    assert.equal(body.reason, "expired");
    assert.equal(body.canResend, true);
    assert.match(body.message, /confirmation link/);
    assert.doesNotMatch(body.message, /verif(?:y|ied|ication)/i);
    assert.match(body.message, /do not need to fill the form in again/);
    assert.doesNotMatch(body.message, /will not be accepted for review/);
  });
});

test("a resend rotates the secret, extends the window, and mails the stored address", async () => {
  process.env.RESEND_API_KEY = "re_test_123";
  const { record, secret } = verificationFixture({
    ageMs: 48 * 60 * 60 * 1000,
  });
  const originalHash = record.secretHash;
  const originalExpiry = record.expiresAt;

  await withVerificationStore(record, async ({ store, sent }) => {
    const response = await handler(
      verifyEvent("/forms/resend-verification", `verif_abc.${secret}`),
    );
    assert.equal(response.statusCode, 200);
    assert.match(JSON.parse(response.body).message, /confirmation link/);
    assert.doesNotMatch(
      JSON.parse(response.body).message,
      /verif(?:y|ied|ication)/i,
    );

    const stored = store.get("submissions/verify/verif_abc.json");
    assert.equal(stored.resendCount, 1);
    assert.notEqual(
      stored.secretHash,
      originalHash,
      "the expired link must stop working once it has been traded in",
    );
    assert.ok(
      new Date(stored.expiresAt).getTime() > new Date(originalExpiry).getTime(),
      "the replacement link must have a live expiry",
    );
    assert.ok(
      new Date(stored.expiresAt).getTime() > Date.now(),
      "the replacement window must start now, not from the original creation",
    );
    assert.equal(stored.providerMessageId, "email_1");

    // The address is not an input. It can only ever be the one on the record.
    assert.equal(sent.length, 1);
    assert.deepEqual(sent[0].to, ["person@example.org"]);
    assert.match(
      sent[0].subject,
      /new PoliceConduct\.org email confirmation link/,
    );
    assert.match(sent[0].text, /still held; you do not need to/);
    assert.deepEqual(
      sent[0].tags.find((tag) => tag.name === "replacement"),
      { name: "replacement", value: "true" },
    );

    // And the response must not confirm the address back to the caller, who
    // proved only that they hold the link.
    assert.doesNotMatch(response.body, /person@example\.org/);
  });
});

test("the replacement link actually verifies, and the old one does not", async () => {
  process.env.RESEND_API_KEY = "re_test_123";
  const { record, secret } = verificationFixture({
    ageMs: 48 * 60 * 60 * 1000,
  });

  await withVerificationStore(record, async ({ sent }) => {
    await handler(
      verifyEvent("/forms/resend-verification", `verif_abc.${secret}`),
    );

    // Recover the new token from the link we mailed, the way a submitter does.
    const newToken = decodeURIComponent(
      /\/verify\/\?token=([^\s]+)/.exec(sent[0].text)[1],
    );
    assert.notEqual(newToken, `verif_abc.${secret}`);

    const stale = await handler(
      verifyEvent("/forms/verify-link", `verif_abc.${secret}`),
    );
    assert.equal(stale.statusCode, 400);
    assert.equal(JSON.parse(stale.body).reason, "invalid_token");

    const fresh = await handler(verifyEvent("/forms/verify-link", newToken));
    assert.equal(fresh.statusCode, 200, fresh.body);
    assert.equal(JSON.parse(fresh.body).submissionId, "sub_abc");
    assert.equal(
      JSON.parse(fresh.body).message,
      "Your email address has been confirmed. Please contact hello@policeconduct.org if you need help.",
    );
  });
});

test("resend refuses a token it did not issue, and sends no mail", async () => {
  process.env.RESEND_API_KEY = "re_test_123";
  const { record } = verificationFixture({ ageMs: 48 * 60 * 60 * 1000 });

  await withVerificationStore(record, async ({ sent }) => {
    // The whole abuse case: somebody who knows a verificationId but not the
    // secret must not be able to make us mail the submitter.
    const response = await handler(
      verifyEvent("/forms/resend-verification", "verif_abc.wrong-secret"),
    );
    assert.equal(response.statusCode, 400);
    assert.equal(JSON.parse(response.body).reason, "invalid_token");
    assert.deepEqual(sent, [], "no mail may be sent for a bad token");
  });
});

test("resend is capped and cooled down, so one link cannot flood a mailbox", async () => {
  process.env.RESEND_API_KEY = "re_test_123";

  // At the cap already.
  const atCap = verificationFixture({
    ageMs: 48 * 60 * 60 * 1000,
    resendCount: __testables.MAX_VERIFICATION_RESENDS,
  });
  await withVerificationStore(atCap.record, async ({ sent }) => {
    const response = await handler(
      verifyEvent("/forms/resend-verification", `verif_abc.${atCap.secret}`),
    );
    assert.equal(response.statusCode, 429);
    assert.equal(JSON.parse(response.body).reason, "resend_limit");
    assert.deepEqual(sent, []);
  });

  // Within the cooldown.
  const justSent = verificationFixture({
    ageMs: 48 * 60 * 60 * 1000,
    lastResentAt: new Date().toISOString(),
    resendCount: 1,
  });
  await withVerificationStore(justSent.record, async ({ sent }) => {
    const response = await handler(
      verifyEvent("/forms/resend-verification", `verif_abc.${justSent.secret}`),
    );
    assert.equal(response.statusCode, 429);
    assert.equal(JSON.parse(response.body).reason, "resend_cooldown");
    assert.deepEqual(sent, []);
  });

  // And an expired link already at the cap must stop advertising a resend.
  await withVerificationStore(atCap.record, async () => {
    const response = await handler(
      verifyEvent("/forms/verify-link", `verif_abc.${atCap.secret}`),
    );
    assert.equal(JSON.parse(response.body).canResend, false);
  });
});

test("an already-verified submission cannot be resent or re-verified", async () => {
  process.env.RESEND_API_KEY = "re_test_123";
  const verifiedAt = new Date().toISOString();
  const { record, secret } = verificationFixture({
    secretHash: "",
    usedAt: verifiedAt,
    verifiedAt,
  });

  await withVerificationStore(record, async ({ sent }) => {
    const resend = await handler(
      verifyEvent("/forms/resend-verification", `verif_abc.${secret}`),
    );
    assert.equal(resend.statusCode, 400);
    assert.equal(JSON.parse(resend.body).reason, "already_used");
    assert.deepEqual(sent, [], "a verified submission needs no new link");

    const verify = await handler(
      verifyEvent("/forms/verify-link", `verif_abc.${secret}`),
    );
    assert.equal(verify.statusCode, 400);
    assert.equal(JSON.parse(verify.body).reason, "already_used");
  });
});

test("resend rejects an unverifiable origin like every other write", async () => {
  process.env.RESEND_API_KEY = "re_test_123";
  for (const origin of UNTRUSTED_ORIGINS) {
    const response = await handler(
      apiEvent({
        method: "POST",
        path: "/forms/resend-verification",
        origin,
        body: { token: "verif_abc.whatever" },
      }),
    );
    assert.equal(response.statusCode, 403, String(origin));
  }
});

test("a first-time submission records the provider message id", async () => {
  // Without an id on the record there is nothing to join a Resend delivery or
  // bounce event to, which is why INS-89 could not separate deliverability
  // from abandonment for most of the 45 lost submissions.
  process.env.RESEND_API_KEY = "re_test_123";
  const { record, secret } = verificationFixture({
    ageMs: 48 * 60 * 60 * 1000,
  });
  await withVerificationStore(record, async ({ store }) => {
    await handler(
      verifyEvent("/forms/resend-verification", `verif_abc.${secret}`),
    );
    const stored = store.get("submissions/verify/verif_abc.json");
    assert.equal(stored.providerMessageId, "email_1");
    assert.ok(stored.sentAt, "sentAt makes the send time recoverable");
  });
});

// Regression: receipt must not send staff mail, publish SNS, write a
// notification receipt, or raise a failed-notification alarm.
for (const eventType of ["received", "unexpected"]) {
  test(`${eventType} events do not notify staff`, async () => {
    const originalFetch = global.fetch;
    const originalSend = S3Client.prototype.send;
    const originalPublish = SNSClient.prototype.send;
    const originalError = console.error;
    const calls = [];
    process.env.RESEND_API_KEY = "re_test";
    process.env.SUBMISSION_NOTIFICATION_RECIPIENTS = "staff@example.org";
    process.env.SUBMISSION_NOTIFICATIONS_TOPIC_ARN =
      "arn:aws:sns:us-east-1:123456789012:test";
    SNSClient.prototype.send = async () => {
      calls.push("sns");
      return { MessageId: "test" };
    };
    global.fetch = async (url) => {
      calls.push(String(url));
      return new Response(JSON.stringify({ id: "test_email" }), {
        status: 200,
      });
    };
    S3Client.prototype.send = async () => {
      calls.push("s3");
      return {};
    };
    console.error = (line) => calls.push(line);
    try {
      for (const formName of __testables.ALLOWED_FORM_NAMES) {
        await __testables.notifySubmissionEvent({
          eventType,
          formName,
          submissionId: "test_submission",
          bucket: "test-bucket",
          key: "submissions/test.json",
          kmsKeyId: "test-kms",
          occurredAt: "2026-10-25T12:00:00.000Z",
          requestId: "test_request",
        });
      }
      assert.deepEqual(calls, []);
    } finally {
      global.fetch = originalFetch;
      S3Client.prototype.send = originalSend;
      SNSClient.prototype.send = originalPublish;
      delete process.env.SUBMISSION_NOTIFICATIONS_TOPIC_ARN;
      console.error = originalError;
      delete process.env.RESEND_API_KEY;
      delete process.env.SUBMISSION_NOTIFICATION_RECIPIENTS;
    }
  });
}

test("verified events still send staff mail and persist the delivery receipt", async () => {
  const originalFetch = global.fetch;
  const originalSend = S3Client.prototype.send;
  const emails = [];
  const writes = [];
  process.env.RESEND_API_KEY = "re_test";
  process.env.SUBMISSION_NOTIFICATION_RECIPIENTS = "staff@example.org";
  global.fetch = async (url, init) => {
    assert.equal(url, "https://api.resend.com/emails");
    emails.push(JSON.parse(init.body));
    return new Response(JSON.stringify({ id: "test_email" }), { status: 200 });
  };
  S3Client.prototype.send = async (command) => {
    writes.push(command.input);
    return {};
  };
  try {
    await __testables.notifySubmissionEvent({
      eventType: "verified",
      formName: "contact",
      submissionId: "test_submission",
      bucket: "test-bucket",
      key: "submissions/2026-10-25/contact/test_submission.json",
      kmsKeyId: "test-kms",
      occurredAt: "2026-10-25T12:00:00.000Z",
      requestId: "test_request",
    });
    assert.equal(emails.length, 1);
    assert.deepEqual(emails[0].to, ["staff@example.org"]);
    assert.match(emails[0].subject, /VERIFIED/);
    assert.equal(writes.length, 1);
    assert.equal(JSON.parse(writes[0].Body).eventType, "verified");
  } finally {
    global.fetch = originalFetch;
    S3Client.prototype.send = originalSend;
    delete process.env.RESEND_API_KEY;
    delete process.env.SUBMISSION_NOTIFICATION_RECIPIENTS;
  }
});

// --- Review fixes: S3 key input, missing objects, config order, messages ----

const RECAPTCHA_TEST_CONFIG = {
  RECAPTCHA_SITE_KEY: "fixture",
  RECAPTCHA_PROJECT_ID: "test",
  RECAPTCHA_SERVICE_ACCOUNT_EMAIL: "test@example.org",
  RECAPTCHA_WIF_PROVIDER_RESOURCE_NAME:
    "projects/1/locations/global/workloadIdentityPools/test/providers/test",
  RECAPTCHA_WIF_AUDIENCE:
    "//iam.googleapis.com/projects/1/locations/global/workloadIdentityPools/test/providers/test",
  RELEASE_DATA_BUCKET: "prod-roster",
};

function setEnv(t, values) {
  const previous = {};
  for (const [key, value] of Object.entries(values)) {
    previous[key] = process.env[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  t.after(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
}

function mockValidRecaptcha(t) {
  t.mock.method(
    RecaptchaEnterpriseServiceClient.prototype,
    "createAssessment",
    async () => [
      {
        tokenProperties: { valid: true, action: "contactSubmit" },
        riskAnalysis: { score: 0.9 },
      },
    ],
  );
}

test("submitting a form does not notify staff before confirmation", async (t) => {
  setEnv(t, {
    ...RECAPTCHA_TEST_CONFIG,
    RESEND_API_KEY: "re_test_123",
    SUBMISSION_NOTIFICATION_RECIPIENTS: "staff@example.org",
    SUBMISSION_NOTIFICATIONS_TOPIC_ARN:
      "arn:aws:sns:us-east-1:123456789012:test",
  });
  mockValidRecaptcha(t);
  let snsCalls = 0;
  t.mock.method(SNSClient.prototype, "send", async () => {
    snsCalls += 1;
    return { MessageId: "test" };
  });
  const lines = [];
  for (const level of ["error", "warn", "info"]) {
    t.mock.method(console, level, (...args) => lines.push(args.join(" ")));
  }

  await withVerificationStore(null, async ({ store, sent }) => {
    const submit = await handler(
      apiEvent({
        method: "POST",
        path: "/forms/submit",
        origin: "https://www.policeconduct.org",
        body: {
          formName: "contact",
          releaseId: "prod-temp",
          recaptchaToken: "test-token",
          data: { email: "person@example.org" },
        },
      }),
    );
    assert.equal(submit.statusCode, 200, submit.body);

    assert.equal(sent.length, 1);
    assert.deepEqual(sent[0].to, ["person@example.org"]);
    assert.equal(snsCalls, 0);
    assert.deepEqual(
      [...store.keys()].filter((key) => key.startsWith("notifications/")),
      [],
    );
    assert.deepEqual(
      lines.filter((line) => line.includes("forms.notify.")),
      [],
    );
  });
});

function getEvent(path, queryStringParameters) {
  return {
    ...apiEvent({ method: "GET", path }),
    queryStringParameters,
  };
}

test("a draft missing from S3 by error name (SDK v3) reads as no draft", async (t) => {
  t.mock.method(S3Client.prototype, "send", async () => {
    const error = new Error("The specified key does not exist.");
    error.name = "NoSuchKey";
    throw error;
  });
  const response = await handler(
    getEvent("/forms/draft", { draftId: "draft-1" }),
  );
  assert.equal(response.statusCode, 200, response.body);
  assert.deepEqual(JSON.parse(response.body), {});
});

test("a submitted draft missing from S3 by error name does not fail the submission", async (t) => {
  setEnv(t, { ...RECAPTCHA_TEST_CONFIG, RESEND_API_KEY: "re_test_123" });
  mockValidRecaptcha(t);
  const puts = [];
  t.mock.method(S3Client.prototype, "send", async (command) => {
    const name = command.constructor.name;
    if (name === "GetObjectCommand") {
      const error = new Error("The specified key does not exist.");
      error.name = "NoSuchKey";
      throw error;
    }
    if (name === "PutObjectCommand") puts.push(command.input.Key);
    return {};
  });
  const response = await handler(
    apiEvent({
      method: "POST",
      path: "/forms/submit",
      origin: "https://www.policeconduct.org",
      body: {
        formName: "contact",
        releaseId: "prod-temp",
        recaptchaToken: "test-token",
        draftId: "draft-1",
        data: {},
      },
    }),
  );
  assert.equal(response.statusCode, 200, response.body);
  assert.equal(
    puts.some((key) => key.startsWith("drafts/")),
    false,
    "a missing draft is not recreated",
  );
});

test("draft and status ids that are not one safe S3 key segment are rejected with 400", async (t) => {
  setEnv(t, RECAPTCHA_TEST_CONFIG);
  mockValidRecaptcha(t);
  const s3Calls = [];
  t.mock.method(S3Client.prototype, "send", async (command) => {
    s3Calls.push(command.constructor.name);
    return {};
  });
  for (const draftId of ["../other", "a/b", "a\\b", "..", "line\nbreak"]) {
    const read = await handler(getEvent("/forms/draft", { draftId }));
    assert.equal(read.statusCode, 400, `GET draft ${JSON.stringify(draftId)}`);

    const save = await handler(
      apiEvent({
        method: "POST",
        path: "/forms/draft",
        origin: "https://www.policeconduct.org",
        body: { draftId, data: {} },
      }),
    );
    assert.equal(save.statusCode, 400, `POST draft ${JSON.stringify(draftId)}`);

    const submit = await handler(
      apiEvent({
        method: "POST",
        path: "/forms/submit",
        origin: "https://www.policeconduct.org",
        body: {
          formName: "contact",
          releaseId: "prod-temp",
          recaptchaToken: "test-token",
          draftId,
          data: {},
        },
      }),
    );
    assert.equal(submit.statusCode, 400, `submit ${JSON.stringify(draftId)}`);
  }
  for (const path of ["/status/a%2Fb", "/status/..", "/status/a%5Cb"]) {
    const status = await handler(getEvent(path));
    assert.equal(status.statusCode, 400, path);
  }
  assert.deepEqual(s3Calls, [], "no rejected id reaches S3");
});

test("missing email settings fail the submission before anything is stored", async (t) => {
  setEnv(t, { ...RECAPTCHA_TEST_CONFIG, RESEND_API_KEY: undefined });
  mockValidRecaptcha(t);
  const puts = [];
  t.mock.method(S3Client.prototype, "send", async (command) => {
    if (command.constructor.name === "PutObjectCommand") {
      puts.push(command.input.Key);
    }
    return {};
  });
  const response = await handler(
    apiEvent({
      method: "POST",
      path: "/forms/submit",
      origin: "https://www.policeconduct.org",
      body: {
        formName: "contact",
        releaseId: "prod-temp",
        recaptchaToken: "test-token",
        data: { email: "person@example.org" },
      },
    }),
  );
  assert.equal(response.statusCode, 500, response.body);
  assert.deepEqual(puts, []);
  const body = JSON.parse(response.body);
  assert.equal(body.error, "Internal server error");
  assert.doesNotMatch(response.body, /RESEND_API_KEY/);
});

test("a submission with an unusable email address is refused, however long the address is", async (t) => {
  setEnv(t, { ...RECAPTCHA_TEST_CONFIG, RESEND_API_KEY: "re_test_123" });
  mockValidRecaptcha(t);
  t.mock.method(S3Client.prototype, "send", async () => ({}));
  const warnings = [];
  t.mock.method(console, "warn", (line) => warnings.push(String(line)));
  const addresses = [
    "person",
    "@example.org",
    "person@example",
    "person@.org",
    "person@example.",
    "per son@example.org",
    "person@example.org@example.org",
    `!@!.${"!.".repeat(50_000)}@`,
  ];
  for (const email of addresses) {
    const started = performance.now();
    await handler(
      apiEvent({
        method: "POST",
        path: "/forms/submit",
        origin: "https://www.policeconduct.org",
        body: {
          formName: "contact",
          releaseId: "prod-temp",
          recaptchaToken: "test-token",
          data: { email },
        },
      }),
    );
    assert.ok(performance.now() - started < 1000, email.slice(0, 40));
  }
  assert.equal(
    warnings.filter((line) => line.includes('"invalid_email"')).length,
    addresses.length,
  );
});

for (const [ttlSeconds, phrase] of [
  [undefined, "15 minutes"],
  ["3600", "1 hour"],
]) {
  test(`the submission message states the configured link lifetime (${phrase})`, async (t) => {
    setEnv(t, {
      ...RECAPTCHA_TEST_CONFIG,
      RESEND_API_KEY: "re_test_123",
      EMAIL_VERIFICATION_TTL_SECONDS: ttlSeconds,
    });
    mockValidRecaptcha(t);
    t.mock.method(S3Client.prototype, "send", async () => ({}));
    t.mock.method(
      global,
      "fetch",
      async () =>
        new Response(JSON.stringify({ id: "email_1" }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
    );
    const response = await handler(
      apiEvent({
        method: "POST",
        path: "/forms/submit",
        origin: "https://www.policeconduct.org",
        body: {
          formName: "contact",
          releaseId: "prod-temp",
          recaptchaToken: "test-token",
          data: { email: "person@example.org" },
        },
      }),
    );
    assert.equal(response.statusCode, 200, response.body);
    const body = JSON.parse(response.body);
    assert.equal(body.verificationPending, true);
    assert.match(body.message, new RegExp(`within ${phrase} to confirm`));
  });
}

test("the staff notification and receipt point at the submission object, not the status object", async (t) => {
  setEnv(t, {
    ...RECAPTCHA_TEST_CONFIG,
    RESEND_API_KEY: "re_test_123",
    SUBMISSION_NOTIFICATION_RECIPIENTS: "staff@example.org",
    SUBMISSION_NOTIFICATIONS_TOPIC_ARN: undefined,
  });
  mockValidRecaptcha(t);
  t.mock.method(console, "warn", () => {});

  await withVerificationStore(null, async ({ store, sent }) => {
    const submit = await handler(
      apiEvent({
        method: "POST",
        path: "/forms/submit",
        origin: "https://www.policeconduct.org",
        body: {
          formName: "contact",
          releaseId: "prod-temp",
          recaptchaToken: "test-token",
          data: { email: "person@example.org" },
        },
      }),
    );
    assert.equal(submit.statusCode, 200, submit.body);

    const submissionKey = [...store.keys()].find((key) =>
      /^submissions\/\d{4}-\d{2}-\d{2}\/contact\/[^/]+\.json$/.test(key),
    );
    assert.ok(submissionKey, "the submission object is stored");
    const verificationKey = [...store.keys()].find((key) =>
      key.startsWith("submissions/verify/"),
    );
    assert.equal(store.get(verificationKey).submissionKey, submissionKey);

    const token = decodeURIComponent(
      /\/verify\/\?token=([^\s]+)/.exec(sent[0].text)[1],
    );
    const verify = await handler(verifyEvent("/forms/verify-link", token));
    assert.equal(verify.statusCode, 200, verify.body);

    const staffMail = sent.find((mail) =>
      mail.to.includes("staff@example.org"),
    );
    assert.ok(staffMail.text.includes(`key:          ${submissionKey}`));
    assert.ok(!staffMail.text.includes("submissions/status/"));
    const receiptKey = [...store.keys()].find((key) =>
      key.startsWith("notifications/"),
    );
    assert.equal(store.get(receiptKey).submissionKey, submissionKey);
  });
});

test("a verification record written before submissionKey existed notifies staff without guessing a key", async (t) => {
  setEnv(t, {
    RESEND_API_KEY: "re_test_123",
    SUBMISSION_NOTIFICATION_RECIPIENTS: "staff@example.org",
    SUBMISSION_NOTIFICATIONS_TOPIC_ARN: undefined,
  });
  t.mock.method(console, "warn", () => {});
  const { record, secret } = verificationFixture({});
  assert.equal("submissionKey" in record, false);

  await withVerificationStore(record, async ({ store, sent }) => {
    const verify = await handler(
      verifyEvent("/forms/verify-link", `verif_abc.${secret}`),
    );
    assert.equal(verify.statusCode, 200, verify.body);

    const staffMail = sent.find((mail) =>
      mail.to.includes("staff@example.org"),
    );
    assert.ok(
      staffMail.text.includes(
        "key:          not recorded; find */reportNew/sub_abc.json under the submissions prefix",
      ),
    );
    assert.ok(!staffMail.text.includes("submissions/status/"));
    const receiptKey = [...store.keys()].find((key) =>
      key.startsWith("notifications/"),
    );
    assert.equal(store.get(receiptKey).submissionKey, null);
  });
});

// Confirm one link twice while the first PutObjectCommand under
// `failingPrefix` throws once. `afterFirst` runs between the two requests.
async function confirmTwiceWithOneFailedWrite(t, failingPrefix, afterFirst) {
  setEnv(t, {
    RESEND_API_KEY: "re_test_123",
    SUBMISSION_NOTIFICATION_RECIPIENTS: "staff@example.org",
    SUBMISSION_NOTIFICATIONS_TOPIC_ARN:
      "arn:aws:sns:us-east-1:123456789012:test",
    SUBMISSIONS_BUCKET: "test-submissions-bucket",
    SUBMISSIONS_KMS_KEY_ID: "test-kms-key",
  });
  let snsPublishes = 0;
  t.mock.method(SNSClient.prototype, "send", async () => {
    snsPublishes += 1;
    return { MessageId: "test" };
  });
  t.mock.method(console, "error", () => {});
  const { record, secret } = verificationFixture({});
  const recordKey = "submissions/verify/verif_abc.json";
  const statusKey = "submissions/status/sub_abc.json";

  await withVerificationStore(record, async ({ store, sent }) => {
    const storeSend = S3Client.prototype.send;
    let failed = false;
    S3Client.prototype.send = async function (command) {
      if (
        !failed &&
        command?.constructor?.name === "PutObjectCommand" &&
        String(command.input.Key).startsWith(failingPrefix)
      ) {
        failed = true;
        throw new Error("test S3 write failure");
      }
      return storeSend.call(this, command);
    };
    const notified = () => ({
      snsPublishes,
      staffEmails: sent.filter((mail) => mail.to.includes("staff@example.org"))
        .length,
      receipts: [...store.keys()].filter((key) =>
        key.startsWith("notifications/"),
      ).length,
    });

    const first = await handler(
      verifyEvent("/forms/verify-link", `verif_abc.${secret}`),
    );
    assert.equal(first.statusCode, 500, first.body);
    assert.ok(failed, "the chosen write failed");
    afterFirst({ store, recordKey, statusKey, notified });

    const second = await handler(
      verifyEvent("/forms/verify-link", `verif_abc.${secret}`),
    );
    assert.equal(second.statusCode, 200, second.body);
    assert.ok(store.get(recordKey).usedAt, "the record is marked used");
    assert.equal(store.get(statusKey).status, "in_review");
    assert.deepEqual(notified(), {
      snsPublishes: 1,
      staffEmails: 1,
      receipts: 1,
    });
  });
}

test("status write fails", async (t) => {
  await confirmTwiceWithOneFailedWrite(
    t,
    "submissions/status/",
    ({ store, recordKey, statusKey }) => {
      assert.equal(store.get(recordKey).usedAt, null);
      assert.equal(store.has(statusKey), false);
    },
  );
});

test("used-record write fails", async (t) => {
  await confirmTwiceWithOneFailedWrite(
    t,
    "submissions/verify/",
    ({ store, statusKey, notified }) => {
      assert.equal(store.get(statusKey).status, "in_review");
      assert.deepEqual(notified(), {
        snsPublishes: 0,
        staffEmails: 0,
        receipts: 0,
      });
    },
  );
});

test("every error-level forms.notify line has a CloudWatch alarm, and no alarm reads a line the code does not log", async () => {
  const source = await readFile(
    new URL("./index.mjs", import.meta.url),
    "utf8",
  );
  const mainTf = await readFile(
    new URL("../../main.tf", import.meta.url),
    "utf8",
  );
  const logged = [
    ...source.matchAll(
      /console\.error\(\s*JSON\.stringify\(\{\s*msg:\s*"forms\.notify\.([a-z_]+)"/g,
    ),
  ].map((match) => match[1]);
  const block = /forms_notify_failure_alarms = \{([^}]*)\}/.exec(mainTf);
  assert.ok(block, "main.tf defines local.forms_notify_failure_alarms");
  const alarmed = [...block[1].matchAll(/^\s*([a-z_]+)\s*=/gm)].map(
    (match) => match[1],
  );
  assert.deepEqual([...new Set(logged)].sort(), alarmed.sort());
});

// reCAPTCHA assessment retention (openspec change
// retain-recaptcha-assessment-results).

const SECRET_TOKEN = "token-value-never-stored";
const SECRET_FIELD = "rejected-field-value-never-logged";

function captureLogs(t) {
  const lines = [];
  for (const level of ["info", "warn", "error"]) {
    t.mock.method(console, level, (line) =>
      lines.push({ level, text: String(line) }),
    );
  }
  return {
    lines,
    entries: (msg) =>
      lines
        .filter(({ text }) => text.includes(`"msg":"${msg}"`))
        .map(({ level, text }) => ({ level, ...JSON.parse(text) })),
  };
}

function captureSubmissionPuts(t) {
  const puts = [];
  t.mock.method(S3Client.prototype, "send", async (command) => {
    if (command.constructor.name === "PutObjectCommand") {
      puts.push({ key: command.input.Key, body: command.input.Body });
    }
    return {};
  });
  return puts;
}

function mockAssessment(t, result) {
  t.mock.method(
    RecaptchaEnterpriseServiceClient.prototype,
    "createAssessment",
    async () => {
      if (result instanceof Error) throw result;
      return [result];
    },
  );
}

function assessmentSubmitEvent(options = {}) {
  const token = "token" in options ? options.token : SECRET_TOKEN;
  return apiEvent({
    method: "POST",
    path: "/api/forms/submit",
    origin: "https://www.policeconduct.org",
    body: {
      formName: "contact",
      releaseId: "prod-temp",
      dataVersion: "000014",
      ...(token === undefined ? {} : { recaptchaToken: token }),
      data: { email: "person@example.org", message: SECRET_FIELD },
    },
  });
}

const FULL_ASSESSMENT = {
  name: "projects/test/assessments/abc123",
  event: {
    token: SECRET_TOKEN,
    siteKey: "fixture",
    userIpAddress: "203.0.113.10",
  },
  tokenProperties: {
    valid: true,
    invalidReason: "INVALID_REASON_UNSPECIFIED",
    action: "contactSubmit",
    hostname: "policeconduct.org",
    createTime: { seconds: "1797267791", nanos: 500000000 },
  },
  riskAnalysis: {
    score: 0.9,
    reasons: [2, "LOW_CONFIDENCE_SCORE"],
    extendedVerdictReasons: ["EXTENDED_A"],
    challenge: "PASSED",
  },
  accountDefenderAssessment: { labels: ["PROFILE_MATCH"] },
  fraudPreventionAssessment: { transactionRisk: 0.1 },
};

test("an accepted submission stores the sanitized assessment and the threshold applied", async (t) => {
  setEnv(t, {
    ...RECAPTCHA_TEST_CONFIG,
    RESEND_API_KEY: "re_test_123",
    RECAPTCHA_MIN_SCORE: "0.3",
  });
  mockAssessment(t, FULL_ASSESSMENT);
  const logs = captureLogs(t);
  const puts = captureSubmissionPuts(t);
  const response = await handler(assessmentSubmitEvent());
  assert.equal(response.statusCode, 200, response.body);

  const submission = puts.find(({ key }) =>
    /^submissions\/\d{4}-\d{2}-\d{2}\/contact\//.test(key),
  );
  const record = JSON.parse(submission.body);
  const { verifiedAt, ...rest } = record.recaptcha;
  assert.ok(!Number.isNaN(Date.parse(verifiedAt)));
  assert.deepEqual(rest, {
    success: true,
    score: 0.9,
    minimumScore: 0.3,
    action: "contactSubmit",
    expectedAction: "contactSubmit",
    hostname: "policeconduct.org",
    challengeTimestamp: "2026-12-14T17:03:11.500Z",
    reasons: ["UNEXPECTED_ENVIRONMENT", "LOW_CONFIDENCE_SCORE"],
    extendedVerdictReasons: ["EXTENDED_A"],
    challenge: "PASSED",
    name: "projects/test/assessments/abc123",
  });
  for (const { body } of puts) {
    assert.ok(!body.includes(SECRET_TOKEN), "no token in S3");
    assert.ok(!body.includes('"fixture"'), "no site key in S3");
    assert.ok(!body.includes("siteKey"), "no event block in S3");
  }
  for (const { text } of logs.lines) {
    assert.ok(!text.includes(SECRET_TOKEN), `no token in ${text}`);
    assert.ok(!text.includes("fixture"), `no site key in ${text}`);
  }
});

for (const value of [undefined, ""]) {
  test(`an ${value === undefined ? "unset" : "empty"} RECAPTCHA_MIN_SCORE applies 0.5`, async (t) => {
    setEnv(t, {
      ...RECAPTCHA_TEST_CONFIG,
      RESEND_API_KEY: "re_test_123",
      RECAPTCHA_MIN_SCORE: value,
    });
    mockAssessment(t, {
      tokenProperties: { valid: true, action: "contactSubmit" },
      riskAnalysis: { score: 0.5 },
    });
    captureLogs(t);
    const puts = captureSubmissionPuts(t);
    const response = await handler(assessmentSubmitEvent());
    assert.equal(response.statusCode, 200, response.body);
    assert.equal(JSON.parse(puts[0].body).recaptcha.minimumScore, 0.5);
  });
}

test("sanitizeAssessment leaves out empty provider defaults and never throws", () => {
  const { sanitizeAssessment } = __testables;
  const context = {
    minimumScore: 0,
    expectedAction: "contactSubmit",
    verifiedAt: "2026-12-22T17:03:12.412Z",
  };
  const base = {
    tokenProperties: { valid: true, action: "contactSubmit", hostname: "" },
    riskAnalysis: {},
    name: "",
  };
  const keys = new Set([
    "success",
    "score",
    "minimumScore",
    "action",
    "expectedAction",
    "hostname",
    "challengeTimestamp",
    "verifiedAt",
    "reasons",
    "extendedVerdictReasons",
    "challenge",
    "name",
  ]);
  for (const createTime of [
    null,
    undefined,
    {},
    { seconds: 0 },
    { seconds: "0" },
    { seconds: "not a number" },
  ]) {
    const stored = sanitizeAssessment(
      { ...base, tokenProperties: { ...base.tokenProperties, createTime } },
      context,
    );
    assert.deepEqual(
      stored,
      {
        success: true,
        score: 0,
        minimumScore: 0,
        action: "contactSubmit",
        expectedAction: "contactSubmit",
        verifiedAt: "2026-12-22T17:03:12.412Z",
      },
      JSON.stringify(createTime),
    );
  }
  const withTime = sanitizeAssessment(
    {
      ...base,
      tokenProperties: {
        ...base.tokenProperties,
        createTime: { seconds: 1797267791 },
      },
      riskAnalysis: {
        reasons: [],
        extendedVerdictReasons: [],
        challenge: 0,
        score: 0.7,
      },
    },
    context,
  );
  assert.equal(withTime.challengeTimestamp, "2026-12-14T17:03:11.000Z");
  assert.deepEqual(withTime.reasons, []);
  assert.deepEqual(withTime.extendedVerdictReasons, []);
  assert.equal(withTime.challenge, "CHALLENGE_UNSPECIFIED");
  assert.equal(withTime.score, 0.7);
  const unknown = sanitizeAssessment(
    { ...base, riskAnalysis: { reasons: [999], challenge: 999 } },
    context,
  );
  assert.deepEqual(unknown.reasons, ["999"]);
  assert.equal(unknown.challenge, "999");
  for (const stored of [withTime, unknown]) {
    for (const key of Object.keys(stored)) assert.ok(keys.has(key), key);
  }
  const full = sanitizeAssessment(FULL_ASSESSMENT, {
    ...context,
    minimumScore: 0.5,
  });
  assert.deepEqual(new Set(Object.keys(full)), keys);
  assert.doesNotThrow(() => sanitizeAssessment({}, context));
  assert.doesNotThrow(() => sanitizeAssessment(null, context));
});

test("a missing score is stored as the 0 the check compared", async (t) => {
  setEnv(t, {
    ...RECAPTCHA_TEST_CONFIG,
    RESEND_API_KEY: "re_test_123",
    RECAPTCHA_MIN_SCORE: "0",
  });
  mockAssessment(t, {
    tokenProperties: { valid: true, action: "contactSubmit" },
  });
  captureLogs(t);
  const puts = captureSubmissionPuts(t);
  const response = await handler(assessmentSubmitEvent());
  assert.equal(response.statusCode, 200, response.body);
  assert.equal(JSON.parse(puts[0].body).recaptcha.score, 0);
});

for (const [label, assessment, token, expected] of [
  [
    "a missing token",
    null,
    "",
    {
      level: "info",
      category: "policy",
      error: "Missing reCAPTCHA token.",
    },
  ],
  [
    "an absent token field",
    null,
    undefined,
    {
      level: "info",
      category: "policy",
      error: "Missing reCAPTCHA token.",
    },
  ],
  [
    "an invalid token with an enum-number reason",
    { tokenProperties: { valid: false, invalidReason: 3 } },
    SECRET_TOKEN,
    {
      level: "info",
      category: "policy",
      error: "Invalid reCAPTCHA token.",
      details: { invalidReason: "EXPIRED" },
    },
  ],
  [
    "an invalid token",
    { tokenProperties: { valid: false, invalidReason: "MALFORMED" } },
    SECRET_TOKEN,
    {
      level: "info",
      category: "policy",
      error: "Invalid reCAPTCHA token.",
      details: { invalidReason: "MALFORMED" },
    },
  ],
  [
    "a wrong action",
    { tokenProperties: { valid: true, action: "otherSubmit" } },
    SECRET_TOKEN,
    {
      level: "info",
      category: "policy",
      error: "Invalid reCAPTCHA action.",
      details: { action: "otherSubmit", expectedAction: "contactSubmit" },
    },
  ],
  [
    "a low score",
    {
      tokenProperties: { valid: true, action: "contactSubmit" },
      riskAnalysis: { score: 0.1 },
    },
    SECRET_TOKEN,
    {
      level: "info",
      category: "policy",
      error: "reCAPTCHA risk score too low.",
      details: { score: 0.1, minimumScore: 0.5 },
    },
  ],
  [
    "a low score with Google's reasons",
    {
      tokenProperties: { valid: true, action: "contactSubmit" },
      riskAnalysis: { score: 0.1, reasons: [2, "LOW_CONFIDENCE_SCORE"] },
    },
    SECRET_TOKEN,
    {
      level: "info",
      category: "policy",
      error: "reCAPTCHA risk score too low.",
      details: {
        score: 0.1,
        minimumScore: 0.5,
        reasons: ["UNEXPECTED_ENVIRONMENT", "LOW_CONFIDENCE_SCORE"],
      },
    },
  ],
  [
    "a provider error",
    Object.assign(new Error("deadline exceeded"), { code: 4 }),
    SECRET_TOKEN,
    {
      level: "error",
      category: "operational",
      error: "Failed to verify reCAPTCHA Enterprise.",
      details: { providerError: "deadline exceeded", code: 4 },
    },
  ],
]) {
  test(`${label} logs one categorized rejection and keeps its response`, async (t) => {
    setEnv(t, { ...RECAPTCHA_TEST_CONFIG, RECAPTCHA_MIN_SCORE: undefined });
    if (assessment) mockAssessment(t, assessment);
    const logs = captureLogs(t);
    const puts = captureSubmissionPuts(t);
    const response = await handler(assessmentSubmitEvent({ token }));
    assert.equal(response.statusCode, 400, response.body);
    assert.deepEqual(JSON.parse(response.body), { error: expected.error });
    assert.deepEqual(puts, []);
    const failed = logs.entries("forms.submit.recaptcha_failed");
    assert.equal(failed.length, 1);
    assert.equal(failed[0].level, expected.level);
    assert.equal(failed[0].category, expected.category);
    assert.equal(failed[0].error, expected.error);
    if (expected.details) {
      assert.deepEqual(failed[0].details, expected.details);
    }
    for (const { text } of logs.lines) {
      assert.ok(!text.includes(SECRET_TOKEN), `no token in ${text}`);
      assert.ok(!text.includes(SECRET_FIELD), `no form value in ${text}`);
      assert.ok(!text.includes("fixture"), `no site key in ${text}`);
    }
  });
}

test("email confirmation leaves the stored assessment untouched", async (t) => {
  setEnv(t, {
    ...RECAPTCHA_TEST_CONFIG,
    RESEND_API_KEY: "re_test_123",
    SUBMISSION_NOTIFICATION_RECIPIENTS: "staff@example.org",
    SUBMISSION_NOTIFICATIONS_TOPIC_ARN: undefined,
  });
  mockAssessment(t, FULL_ASSESSMENT);
  captureLogs(t);
  await withVerificationStore(null, async ({ store, sent }) => {
    const submit = await handler(assessmentSubmitEvent());
    assert.equal(submit.statusCode, 200, submit.body);
    const submissionKey = [...store.keys()].find((key) =>
      /^submissions\/\d{4}-\d{2}-\d{2}\/contact\/[^/]+\.json$/.test(key),
    );
    const before = JSON.stringify(store.get(submissionKey));
    assert.ok(store.get(submissionKey).recaptcha);
    const token = decodeURIComponent(
      /\/verify\/\?token=([^\s]+)/.exec(sent[0].text)[1],
    );
    const verify = await handler(verifyEvent("/forms/verify-link", token));
    assert.equal(verify.statusCode, 200, verify.body);
    assert.equal(JSON.stringify(store.get(submissionKey)), before);
  });
});

test("every allowed form stores the assessment with its own expected action", async (t) => {
  setEnv(t, { ...RECAPTCHA_TEST_CONFIG, RESEND_API_KEY: "re_test_123" });
  t.mock.method(
    RecaptchaEnterpriseServiceClient.prototype,
    "createAssessment",
    async (request) => [
      {
        tokenProperties: {
          valid: true,
          action: request.assessment.event.expectedAction,
        },
        riskAnalysis: { score: 0.9 },
      },
    ],
  );
  captureLogs(t);
  for (const formName of __testables.ALLOWED_FORM_NAMES) {
    const puts = captureSubmissionPuts(t);
    const response = await handler(
      apiEvent({
        method: "POST",
        path: "/api/forms/submit",
        origin: "https://www.policeconduct.org",
        body: {
          formName,
          releaseId: "prod-temp",
          dataVersion: "000014",
          recaptchaToken: SECRET_TOKEN,
          data: {},
        },
      }),
    );
    assert.equal(response.statusCode, 200, `${formName}: ${response.body}`);
    const submission = puts.find(
      ({ key }) =>
        key.startsWith(`submissions/`) && key.includes(`/${formName}/`),
    );
    const { recaptcha } = JSON.parse(submission.body);
    assert.equal(recaptcha.success, true, formName);
    assert.equal(recaptcha.expectedAction, `${formName}Submit`, formName);
    assert.equal(recaptcha.action, `${formName}Submit`, formName);
  }
});

test("a Long challenge time is stored, and non-string hostname or name is left out", () => {
  const longSeconds = {
    low: 1797267791,
    high: 0,
    unsigned: false,
    toNumber: () => 1797267791,
    toString: () => "1797267791",
  };
  const stored = __testables.sanitizeAssessment(
    {
      name: 42,
      tokenProperties: {
        valid: true,
        action: "contactSubmit",
        hostname: { host: "x" },
        createTime: { seconds: longSeconds, nanos: 0 },
      },
    },
    {
      minimumScore: 0.5,
      expectedAction: "contactSubmit",
      verifiedAt: "2026-12-22T17:03:12.412Z",
    },
  );
  assert.equal(stored.challengeTimestamp, "2026-12-14T17:03:11.000Z");
  assert.equal("hostname" in stored, false);
  assert.equal("name" in stored, false);
});

test("a provider error message is logged with the token redacted", async (t) => {
  setEnv(t, RECAPTCHA_TEST_CONFIG);
  mockAssessment(
    t,
    Object.assign(new Error(`3 INVALID_ARGUMENT: bad token ${SECRET_TOKEN}`), {
      code: 3,
    }),
  );
  const logs = captureLogs(t);
  captureSubmissionPuts(t);
  const response = await handler(assessmentSubmitEvent());
  assert.equal(response.statusCode, 400, response.body);
  const [failed] = logs.entries("forms.submit.recaptcha_failed");
  assert.equal(
    failed.details.providerError,
    "3 INVALID_ARGUMENT: bad token [redacted]",
  );
  for (const { text } of logs.lines) {
    assert.ok(!text.includes(SECRET_TOKEN), `no token in ${text}`);
  }
});
