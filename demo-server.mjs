import { createServer } from "node:http";
import { readFileSync } from "node:fs";

const portal = readFileSync(new URL("./mock-admin.html", import.meta.url));
const host = "127.0.0.1";
const port = 8765;

createServer((request, response) => {
  const path = request.url.split("?")[0];
  if (request.method !== "GET" || (path !== "/" && path !== "/mock-admin.html")) {
    response.writeHead(404).end();
    return;
  }

  response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(portal);
}).listen(port, host, () => {
  console.log("Runbook Pack demo: http://" + host + ":" + port + "/");
});
