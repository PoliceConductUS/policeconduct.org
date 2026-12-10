// CloudFront Function (runtime cloudfront-js-2.0), viewer-response, on both
// distributions.
//
// A redirect file is an empty S3 object whose x-amz-meta-redirect-location
// header holds the new path. Turn it into a 301 with the request's query string
// and drop the header. Every other response passes through. See "Serving" in
// openspec/changes/atomic-sha-deploys/design.md.
const targetHeader = "x-amz-meta-redirect-location";

function querySuffix(querystring) {
  const parts = [];
  const keys = Object.keys(querystring || {});
  for (let keyIndex = 0; keyIndex < keys.length; keyIndex += 1) {
    const key = keys[keyIndex];
    const entry = querystring[key];
    const values = entry.multiValue || [entry];
    for (let valueIndex = 0; valueIndex < values.length; valueIndex += 1) {
      parts.push(key + "=" + values[valueIndex].value);
    }
  }
  return parts.length ? "?" + parts.join("&") : "";
}

// CloudFront requires a global handler and invokes it outside this module.
function handler(event) {
  const response = event.response;
  const target = response.headers[targetHeader];
  if (!target) return response;
  delete response.headers[targetHeader];
  // Every redirect file is empty, so all share one ETag. A browser that
  // revalidates with it would keep an old target.
  delete response.headers.etag;
  delete response.headers["last-modified"];
  response.statusCode = 301;
  response.statusDescription = "Moved Permanently";
  response.headers.location = {
    value: target.value + querySuffix(event.request.querystring),
  };
  return response;
}

// Register the entry point on the runtime global rather than exporting a module.
globalThis.handler = handler;
