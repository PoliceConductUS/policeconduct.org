// Lambda@Edge, origin-request, on both distributions.
//
// A distribution's origin group asks the site bucket for a page first. When the
// page is missing, CloudFront sends the same path to the redirect origin, which
// is the same bucket with the custom header "x-site-origin: redirect". Only that
// second request is changed: it asks for the file of the same name in the
// folder's redirect/ subfolder. See "Serving" in
// openspec/changes/atomic-sha-deploys/design.md.
export const handler = async (event) => {
  const { request } = event.Records[0].cf;
  const header = request.origin?.s3?.customHeaders?.["x-site-origin"]?.[0];
  if (header?.value === "redirect") {
    request.uri = request.uri.replace(
      /^(\/[^/]+)\/(?:build|override)\//,
      "$1/redirect/",
    );
  }
  return request;
};
