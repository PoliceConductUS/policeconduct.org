import { createServer } from "node:http";
import { promises as fs } from "node:fs";
import path from "node:path";

const CONTENT_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
};

const isFile = async (filePath) => {
  try {
    return (await fs.stat(filePath)).isFile();
  } catch {
    return false;
  }
};

// Serves the files of a built site. A directory path answers with its
// index.html; a path with no file answers 404. Port 0 takes a free port; read
// the port in use from `server.address().port`.
export const startStaticSiteServer = async ({ root, host, port }) => {
  const siteRoot = path.resolve(root);
  const server = createServer(async (req, res) => {
    try {
      const { pathname } = new URL(req.url || "/", `http://${host}`);
      const requested = path.join(siteRoot, decodeURIComponent(pathname));
      if (
        requested !== siteRoot &&
        !requested.startsWith(siteRoot + path.sep)
      ) {
        throw new Error("The path is outside the site.");
      }
      const filePath = (await isFile(requested))
        ? requested
        : path.join(requested, "index.html");
      const file = await fs.readFile(filePath);
      res.statusCode = 200;
      res.setHeader(
        "Content-Type",
        CONTENT_TYPES[path.extname(filePath).toLowerCase()] ||
          "application/octet-stream",
      );
      res.end(file);
    } catch {
      res.statusCode = 404;
      res.end("Not found");
    }
  });

  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, resolve);
  });

  return server;
};
