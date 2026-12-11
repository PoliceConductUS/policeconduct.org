// Shared CloudFront viewer-request router (runtime cloudfront-js-2.0).
// Terraform renders these hosts. A request becomes a file name in the folder the
// host serves. Only the production function has a key value store, and it holds
// one value: "current", the folder the production hosts serve.
import cf from "cloudfront";

const apexHost = "${domain_name}";
const canonicalHost = "${canonical_host}";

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

function redirect(to, querystring) {
  return {
    statusCode: 301,
    statusDescription: "Moved Permanently",
    headers: { location: { value: to + querySuffix(querystring) } },
  };
}

// CloudFront requires a global handler and invokes it outside this module.
async function handler(event) {
  const request = event.request;
  const host = request.headers.host
    ? request.headers.host.value.toLowerCase()
    : "";
  const uri = request.uri;

  const missing = { statusCode: 404, statusDescription: "Not Found" };
  if (host === "preview." + apexHost || host === "release." + apexHost) {
    return missing;
  }

  if (host === apexHost && apexHost !== canonicalHost) {
    return redirect("https://" + canonicalHost + uri, request.querystring);
  }

  // One build serves every host, so only the production hosts may be crawled.
  // Every other host answers with a deny-all file instead of the build's own.
  if (uri === "/robots.txt" && host !== apexHost && host !== canonicalHost) {
    return {
      statusCode: 200,
      statusDescription: "OK",
      headers: {
        "content-type": { value: "text/plain; charset=utf-8" },
        "cache-control": { value: "no-store" },
      },
      body: { encoding: "text", data: "User-agent: *\nDisallow: /\n" },
    };
  }

  let pathForValidation;
  try {
    pathForValidation = decodeURIComponent(uri);
  } catch (_error) {
    return missing;
  }
  if (
    /^\/(builds|data|evidence|news-discovery|com\/serpapi\/landing-page-search)(\/|$)/.test(
      pathForValidation,
    ) ||
    /(?:^|\/)\.{1,2}(?:\/|$)|[\\%]/.test(pathForValidation)
  ) {
    return missing;
  }

  let releaseId;
  if (host === apexHost || host === canonicalHost) {
    releaseId = await cf.kvs().get("current");
  } else {
    const labels = host.split(".");
    if (labels.slice(2).join(".") !== apexHost) return missing;
    if (
      (labels[1] === "preview" || labels[1] === "release") &&
      /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(labels[0])
    ) {
      releaseId = labels[0];
    } else {
      return missing;
    }
  }

  if (
    typeof releaseId !== "string" ||
    !releaseId ||
    releaseId === "." ||
    releaseId === ".." ||
    /[\\/]/.test(releaseId) ||
    Array.from(releaseId).some(
      (character) =>
        character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127,
    )
  )
    return missing;

  let path = uri;
  if (path.endsWith("/")) {
    path += "index.html";
  } else if (path.substring(path.lastIndexOf("/") + 1).indexOf(".") === -1) {
    path += "/index.html";
  }
  // A redirect file is empty, and S3 answers 416 to a byte range of an empty file.
  if (path.endsWith(".html")) delete request.headers.range;
  request.uri = "/" + encodeURIComponent(releaseId) + path;
  return request;
}

// Register the entry point on the runtime global rather than exporting a module.
globalThis.handler = handler;
