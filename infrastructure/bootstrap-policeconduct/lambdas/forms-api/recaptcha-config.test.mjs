// reCAPTCHA failures that reach the handler's catch: 500, forms.request.error
// and a Sentry report. Sentry is enabled here, so these tests run in their own
// process. Each event is recorded when Sentry prepares it (before its dedupe
// step) and then dropped by an event processor, so nothing is sent.
import assert from "node:assert/strict";
import test from "node:test";
import * as Sentry from "@sentry/node";
import { RecaptchaEnterpriseServiceClient } from "@google-cloud/recaptcha-enterprise";
import { S3Client } from "@aws-sdk/client-s3";

process.env.SENTRY_DSN = "https://public@sentry.invalid/1";
process.env.SENTRY_ENVIRONMENT = "test";
process.env.SUBMISSIONS_BUCKET = "test-submissions-bucket";
process.env.SUBMISSIONS_KMS_KEY_ID = "test-kms-key";
process.env.EMAIL_VERIFICATION_FROM_ADDRESS = "noreply@mail.policeconduct.org";
process.env.EMAIL_VERIFICATION_HMAC_SECRET = "test-hmac-secret";
process.env.RESEND_API_KEY = "re_test_123";
process.env.FORMS_ORIGIN_ENVIRONMENT = "production";
process.env.FORMS_API_VERSION = "0123456789abcdef0123456789abcdef01234567";
process.env.RELEASE_DATA_BUCKET = "prod-roster";

const { handler } = await import("./index.mjs");

const captured = [];
Sentry.getClient().on("preprocessEvent", (event) => captured.push(event));
Sentry.addEventProcessor(() => null);

const RECAPTCHA_CONFIG = {
  RECAPTCHA_SITE_KEY: "fixture",
  RECAPTCHA_PROJECT_ID: "test",
  RECAPTCHA_SERVICE_ACCOUNT_EMAIL: "test@example.org",
  RECAPTCHA_WIF_PROVIDER_RESOURCE_NAME:
    "projects/1/locations/global/workloadIdentityPools/test/providers/test",
  RECAPTCHA_WIF_AUDIENCE:
    "//iam.googleapis.com/projects/1/locations/global/workloadIdentityPools/test/providers/test",
  RECAPTCHA_MIN_SCORE: undefined,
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

function submitEvent({ token = "test-token" } = {}) {
  return {
    rawPath: "/api/forms/submit",
    headers: { Origin: "https://www.policeconduct.org" },
    requestContext: {
      requestId: "req_test",
      http: {
        method: "POST",
        path: "/api/forms/submit",
        sourceIp: "203.0.113.10",
        userAgent: "test",
      },
    },
    body: JSON.stringify({
      formName: "contact",
      releaseId: "prod-temp",
      dataVersion: "000014",
      ...(token === undefined ? {} : { recaptchaToken: token }),
      data: { message: "rejected-field-value-never-logged" },
    }),
  };
}

async function run(t, event = submitEvent()) {
  captured.length = 0;
  const lines = [];
  for (const level of ["info", "warn", "error"]) {
    t.mock.method(console, level, (line) =>
      lines.push({ level, text: String(line) }),
    );
  }
  const puts = [];
  t.mock.method(S3Client.prototype, "send", async (command) => {
    if (command.constructor.name === "PutObjectCommand") puts.push(command);
    return {};
  });
  const assessments = [];
  t.mock.method(
    RecaptchaEnterpriseServiceClient.prototype,
    "createAssessment",
    async (request) => {
      assessments.push(request);
      return [
        {
          tokenProperties: { valid: true, action: "contactSubmit" },
          riskAnalysis: { score: 0.9 },
        },
      ];
    },
  );
  const response = await handler(event);
  const entries = (msg) =>
    lines
      .filter(({ text }) => text.includes(`"msg":"${msg}"`))
      .map(({ level, text }) => ({ level, ...JSON.parse(text) }));
  return { response, lines, entries, puts, assessments };
}

function assertLoudFailure(result, message) {
  const { response, entries, puts, assessments, lines } = result;
  assert.equal(response.statusCode, 500, response.body);
  assert.equal(JSON.parse(response.body).error, "Internal server error");
  const errors = entries("forms.request.error");
  assert.equal(errors.length, 1);
  assert.equal(errors[0].level, "error");
  assert.match(errors[0].error.message, message);
  assert.equal(captured.length, 1, "one Sentry report");
  assert.match(captured[0].exception.values[0].value, message);
  assert.deepEqual(puts, [], "nothing stored");
  assert.deepEqual(assessments, [], "no assessment requested");
  for (const { text } of lines) {
    assert.ok(!text.includes("test-token"), `no token in ${text}`);
    assert.ok(!text.includes("rejected-field-value"), `no data in ${text}`);
  }
}

// Must run before any test builds a working client: the client is kept for
// the life of the module.
test("a client-build failure logs an operational rejection, then the request error, and reports to Sentry", async (t) => {
  setEnv(t, {
    ...RECAPTCHA_CONFIG,
    RECAPTCHA_SERVICE_ACCOUNT_EMAIL: undefined,
  });
  const result = await run(t);
  assert.equal(result.response.statusCode, 500, result.response.body);
  const failed = result.entries("forms.submit.recaptcha_failed");
  assert.equal(failed.length, 1);
  assert.equal(failed[0].level, "error");
  assert.equal(failed[0].category, "operational");
  assert.match(
    failed[0].details.providerError,
    /Missing RECAPTCHA_SERVICE_ACCOUNT_EMAIL/,
  );
  const order = result.lines
    .map(({ text }) => JSON.parse(text).msg)
    .filter((msg) =>
      ["forms.submit.recaptcha_failed", "forms.request.error"].includes(msg),
    );
  assert.deepEqual(order, [
    "forms.submit.recaptcha_failed",
    "forms.request.error",
  ]);
  assert.equal(captured.length, 1);
  assert.deepEqual(result.puts, []);
  for (const { text } of result.lines) {
    assert.ok(!text.includes("test-token"), `no token in ${text}`);
    assert.ok(!text.includes("rejected-field-value"), `no data in ${text}`);
    assert.ok(!text.includes("fixture"), `no site key in ${text}`);
  }
});

for (const [name, token] of [
  ["RECAPTCHA_PROJECT_ID", "test-token"],
  ["RECAPTCHA_PROJECT_ID", undefined],
  ["RECAPTCHA_SITE_KEY", "test-token"],
  ["RECAPTCHA_SITE_KEY", undefined],
]) {
  test(`a missing ${name} returns 500 ${token ? "with" : "without"} a token, reports to Sentry and logs no reCAPTCHA rejection`, async (t) => {
    setEnv(t, { ...RECAPTCHA_CONFIG, [name]: undefined });
    const result = await run(t, submitEvent({ token }));
    assertLoudFailure(result, new RegExp(`Missing ${name}`));
    assert.deepEqual(result.entries("forms.submit.recaptcha_failed"), []);
  });
}

for (const token of ["test-token", undefined]) {
  test(`a non-numeric RECAPTCHA_MIN_SCORE returns 500 ${token ? "with" : "without"} a token`, async (t) => {
    setEnv(t, { ...RECAPTCHA_CONFIG, RECAPTCHA_MIN_SCORE: "high" });
    const result = await run(t, submitEvent({ token }));
    assertLoudFailure(result, /RECAPTCHA_MIN_SCORE/);
    assert.deepEqual(result.entries("forms.submit.recaptcha_failed"), []);
  });
}
