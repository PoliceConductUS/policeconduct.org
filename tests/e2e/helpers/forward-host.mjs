// Serve this checkout behind a production-shaped URL: the dev server at
// baseURL answers every request whose hostname matches origin's.
export async function forwardHost(page, baseURL, origin) {
  const { hostname } = new URL(origin);
  await page.route(
    (url) => url.hostname === hostname,
    async (route) => {
      const request = route.request();
      const requested = new URL(request.url());
      // The dev server resets an idle keep-alive connection that is reused
      // while it renders a slow page for the other worker. maxRetries resends
      // only after that reset (ECONNRESET), never after an HTTP error.
      const response = await page.request.fetch(
        new URL(requested.pathname + requested.search, baseURL).href,
        { method: request.method(), maxRetries: 3 },
      );
      await route.fulfill({ response });
    },
  );
}
