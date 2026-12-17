/**
 * Sends a JSON POST to the forms API with the SHA-256 of the exact bytes sent.
 * CloudFront signs its request to the forms API and needs that hash to do so.
 */
export async function postJson(
  url: string,
  value: unknown,
  init: Pick<RequestInit, "signal" | "keepalive"> = {},
) {
  const body = new TextEncoder().encode(JSON.stringify(value));
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", body));
  return fetch(url, {
    ...init,
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-amz-content-sha256": Array.from(digest, (byte) =>
        byte.toString(16).padStart(2, "0"),
      ).join(""),
    },
    body,
  });
}
