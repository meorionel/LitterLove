import { startServer } from "../../LitterLove-Server/src/server";
import { createLogger } from "../../LitterLove-Server/src/lib/logger";
import { batch, sample } from "../../LitterLove-Server/test/fixtures";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";

const logs: any[] = [];
const server = startServer({ databasePath: ":memory:", hostname: "127.0.0.1", port: 0,
  logger: createLogger({}, { write: line => { logs.push(JSON.parse(line)); } }) });
const key = server.createdApiKey!;
let attempts = 0, connections = 0;
const retry = Bun.serve({ hostname: "127.0.0.1", port: 0,
  fetch(request, server) {
    assert.equal(request.headers.get("x-api-key"), key);
    assert.equal(request.headers.get("x-collector-id"), "phone-a");
    connections++;
    if (server.upgrade(request)) return;
    return new Response(null, { status: 426 });
  },
  websocket: { message(ws, message) {
    assert.deepEqual(JSON.parse(String(message)), batch);
    attempts++;
    if (attempts === 1) ws.close(1011, "Dropped acknowledgement");
    else if (attempts === 2) ws.send(JSON.stringify({ ok: false, error: { code: "INTERNAL_ERROR" } }));
    else ws.send(JSON.stringify({ ok: true, data: { samples: { inserted: 1 } } }));
  } },
});
const directory = mkdtempSync(join(tmpdir(), "litterlove-report-"));
try {
  const fixture = join(directory, "batch.json");
  writeFileSync(fixture, JSON.stringify(batch));
  const child = Bun.spawn([process.env.JAVA_HOME + "/bin/java", "-cp", process.env.REPORT_TEST_CLASSPATH!,
    "dev.litterlove.lsposed.ReportClientIntegration", `ws://127.0.0.1:${server.port}/ws`, key, fixture,
    `ws://127.0.0.1:${retry.port}/ws`], { stdout: "inherit", stderr: "inherit" });
  assert.equal(await child.exited, 0, "JVM reporter integration failed");
  assert.equal(attempts, 3, "failed acknowledgements must not mark data as uploaded");
  assert.equal(connections, 3, "reporter must reconnect, and stop reconnecting after pause");
  const result = await fetch(`http://127.0.0.1:${server.port}/api/samples?collector_id=phone-a`, { headers: { "x-api-key": key } });
  assert.deepEqual((await result.json()).data.items[0], { ...sample, collector_id: "phone-a" });
  assert.equal(logs.filter(log => log.msg === "data.received").length, 1);
  assert(!JSON.stringify(logs).includes(key));
  console.log("PASS: persisted data matches the Java upload; console data event emitted without credentials");
} finally {
  await server.close();
  void retry.stop(true);
  rmSync(directory, { recursive: true, force: true });
}
