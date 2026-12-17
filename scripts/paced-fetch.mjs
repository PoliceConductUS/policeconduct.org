import { setTimeout as sleep } from "node:timers/promises";

/**
 * Returns a GET for one site that does not follow redirects. It sends at most
 * one request every `intervalMs`, because the site firewall blocks an address
 * after 3,000 requests in 5 minutes. It tries three times to get an accepted
 * status; waiting out a 429 does not use up a try.
 */
export function pacedFetch(origin, { intervalMs = 125, retryMs = 1000 } = {}) {
  let next = 0;
  return async (pathname, accepted) => {
    let failure;
    for (let attempt = 1; attempt <= 3;) {
      const wait = next - Date.now();
      next = Math.max(next, Date.now()) + intervalMs;
      if (wait > 0) await sleep(wait);
      let limited;
      try {
        const response = await fetch(new URL(pathname, origin), {
          redirect: "manual",
          signal: AbortSignal.timeout(30_000),
        });
        const { status, headers } = response;
        const body = await response.text();
        if (accepted.includes(status)) return { status, headers, body };
        failure = `HTTP ${status}`;
        if (status === 429) limited = Number(headers.get("retry-after"));
      } catch (error) {
        failure = error.message;
      }
      if (limited === undefined) {
        attempt += 1;
        await sleep(retryMs);
      } else if (limited > 0) await sleep(limited * 1000);
      else
        throw new Error(`${origin} limits requests and gives no Retry-After`);
    }
    throw new Error(`Could not read ${pathname} from ${origin}: ${failure}`);
  };
}
