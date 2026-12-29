import { startScheduler } from "./server/scheduler";
import { createServer } from "node:http";
import { createRequestHandler } from "./server/app";
import { getAuthMode } from "./server/authProvider";
import { HOST, PORT } from "./server/config";
import { send } from "./server/http";

const handle = createRequestHandler();

const server = createServer((req, res) => {
  handle(req, res).catch((err) => {
    send(res, 500, String(err), "text/plain; charset=utf-8");
  });
}).listen(PORT, HOST, () => {
  const stop = startScheduler();
  server.once("close", stop);
  const shutdown = () => {
    stop();
    server.close();
  };
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
  console.log(`GitHub Issues Dashboard -> http://${HOST}:${PORT}`);
  console.log(`Auth mode: ${getAuthMode()}`);
});
