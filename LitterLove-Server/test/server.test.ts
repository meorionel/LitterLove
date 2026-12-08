import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { io, type Socket } from "socket.io-client";
import { startServer } from "../src/server";
import { createLogger } from "../src/lib/logger";
import { batch, sample } from "./fixtures";
import { openDatabase } from "../src/models/database";
import { loadOrCreateApiKey } from "../src/models/api-key";

const directory = mkdtempSync(join(tmpdir(), "litterlove-server-"));
let apiKey: string;
const options = { databasePath: join(directory, "data.sqlite"), hostname: "127.0.0.1", port: 0, logger: createLogger({ level: "silent" }) };
let server: ReturnType<typeof startServer>;
let url: string;
const sockets: Socket[] = [];

beforeAll(() => { server = startServer(options); apiKey = server.createdApiKey!; url = `http://127.0.0.1:${server.port}`; });
afterAll(async () => { sockets.forEach(socket => socket.disconnect()); await server?.close(); rmSync(directory, { recursive: true, force: true }); });

function client(transport: "websocket" | "polling" | "upgrade", headers: Record<string, string> = { "x-api-key": apiKey }, auth?: object) {
  const socket = io(url, { transports: transport === "upgrade" ? ["polling", "websocket"] : [transport], extraHeaders: headers, auth, forceNew: true, reconnection: false, autoConnect: false, timeout: 1500 });
  sockets.push(socket);
  return socket;
}
function connect(socket: Socket) {
  return new Promise<void>((resolve, reject) => { socket.once("connect", () => resolve()); socket.once("connect_error", reject); socket.connect(); });
}

test("every transport request is authenticated, including polling session requests", async () => {
  for (const path of ["/", "/api/collectors", "/api/info/bpm", "/api/samples?collector_id=phone-a", "/api/sleep-reports?collector_id=phone-a", "/socket.io/?EIO=4&transport=polling", "/socket.io/?EIO=4&transport=websocket", "/socket.io/socket.io.js", "/unknown"]) {
    expect((await fetch(url + path)).status).toBe(401);
  }
  for (const transport of ["websocket", "polling"] as const) {
    const unauthorized = client(transport, {});
    await expect(connect(unauthorized)).rejects.toBeDefined();
    unauthorized.disconnect();
  }
  const invalidAuth = client("websocket", { "x-api-key": apiKey }, { apiKey: "wrong" });
  await expect(connect(invalidAuth)).rejects.toThrow("Unauthorized");
  invalidAuth.disconnect();
  const handshake = await fetch(url + "/socket.io/?EIO=4&transport=polling", { headers: { "x-api-key": apiKey } });
  const sid = JSON.parse((await handshake.text()).slice(1)).sid;
  expect(typeof sid).toBe("string");
  for (const method of ["GET", "POST", "OPTIONS"]) {
    expect((await fetch(url + `/socket.io/?EIO=4&transport=polling&sid=${sid}`, { method })).status).toBe(401);
  }
});

test("real Socket.IO websocket, polling and upgrade clients upload, retry and query SQLite data", async () => {
  for (const [index, transport] of (["websocket", "polling", "upgrade"] as const).entries()) {
    const socket = client(transport);
    await connect(socket);
    const collector_id = `transport-${index}`;
    const payload = { ...batch, collector_id };
    expect(await socket.timeout(2000).emitWithAck("data:upload", payload)).toMatchObject({ ok: true, data: { samples: { inserted: 1, duplicates: 0 } } });
    expect(await socket.timeout(2000).emitWithAck("data:upload", payload)).toMatchObject({ ok: true, data: { samples: { inserted: 0, duplicates: 1 } } });
    expect(await socket.timeout(2000).emitWithAck("samples:list", { collector_id })).toMatchObject({ ok: true, data: { items: [sample] } });
    const response = await fetch(url + `/api/samples?collector_id=${collector_id}`, { headers: { authorization: `Bearer ${apiKey}` } });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ ok: true, data: { items: [sample] } });
    const info = await fetch(url + `/api/info/bpm?collector_id=${collector_id}`, { headers: { authorization: `Bearer ${apiKey}` } });
    expect(info.status).toBe(200);
    expect(await info.json()).toEqual({ ok: true, data: {
      type: "bpm", value: 72, collector_id, device_key: "band-a", bucket: 1800000000000, captured_at: 1800000020000,
    } });
    const reports = await socket.timeout(2000).emitWithAck("sleep-reports:list", { collector_id });
    expect(reports.data.items).toHaveLength(1);
    if (transport === "upgrade") {
      if (socket.io.engine.transport.name !== "websocket") await new Promise(resolve => socket.io.engine.once("upgrade", resolve));
      expect(socket.io.engine.transport.name).toBe("websocket");
    }
    socket.disconnect();
  }
});

test("collector endpoint reports an upload connection until its socket closes", async () => {
  const collector_id = "presence-check";
  const socket = client("websocket");
  await connect(socket);
  expect(await socket.timeout(2000).emitWithAck("data:upload", { ...batch, collector_id })).toMatchObject({ ok: true });
  const read = async () => {
    const response = await fetch(url + "/api/collectors", { headers: { "x-api-key": apiKey } });
    expect(response.status).toBe(200);
    return (await response.json()).data.items.find((row: { collector_id: string }) => row.collector_id === collector_id);
  };
  expect(await read()).toEqual({ collector_id, device_key: "band-a", last_sample_at: sample.captured_at, connected: true });
  socket.disconnect();
  for (let attempt = 0; attempt < 20; attempt++) {
    if ((await read()).connected === false) return;
    await Bun.sleep(20);
  }
  expect((await read()).connected).toBe(false);
});

test("oversized packets disconnect without writing and other connections remain usable", async () => {
  const socket = client("websocket");
  await connect(socket);
  const disconnected = new Promise(resolve => socket.once("disconnect", resolve));
  socket.emit("data:upload", { ...batch, collector_id: "oversized", extra: "x".repeat(1_000_001) }, () => {});
  await disconnected;
  const response = await fetch(url + "/api/samples?collector_id=oversized", { headers: { "x-api-key": apiKey } });
  expect(await response.json()).toMatchObject({ ok: true, data: { items: [] } });
});

test("validation failures are safe acknowledgements and a connection remains usable", async () => {
  const socket = client("websocket");
  await connect(socket);
  for (const payload of [null, {}, { ...batch, samples: [{ ...sample, battery: 101 }] }, { ...batch, samples: Array(501).fill(sample) }]) {
    expect(await socket.timeout(2000).emitWithAck("data:upload", payload)).toMatchObject({ ok: false, error: { code: "INVALID_REQUEST" } });
  }
  const protocolError = new Promise(resolve => socket.once("protocol:error", resolve));
  socket.emit("data:upload", { ...batch, collector_id: "no-ack" });
  expect(await protocolError).toMatchObject({ ok: false, error: { code: "ACK_REQUIRED" } });
  expect(await socket.timeout(2000).emitWithAck("samples:list", { collector_id: "no-ack" })).toMatchObject({ ok: true, data: { items: [] } });
  for (const path of ["/api/samples?collector_id=x&limit=bad", "/api/sleep-reports?collector_id=", "/api/samples?collector_id=x&limit=501"]) {
    const response = await fetch(url + path, { headers: { "x-api-key": apiKey } });
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ ok: false, error: { code: "INVALID_REQUEST" } });
  }
  expect(await socket.timeout(2000).emitWithAck("data:upload", { ...batch, collector_id: "after-invalid" })).toMatchObject({ ok: true });
  socket.disconnect();
});

test("reconnect and server restart preserve uploaded data", async () => {
  const socket = client("websocket");
  await connect(socket);
  const payload = { ...batch, collector_id: "restart" };
  await socket.timeout(2000).emitWithAck("data:upload", payload);
  socket.disconnect();
  await connect(socket);
  expect(await socket.timeout(2000).emitWithAck("data:upload", payload)).toMatchObject({ ok: true, data: { samples: { duplicates: 1 } } });
  socket.disconnect();
  const previousPort = server.port;
  await server.close();
  server = startServer({ ...options, port: previousPort });
  expect(server.createdApiKey).toBeUndefined();
  url = `http://127.0.0.1:${server.port}`;
  const response = await fetch(url + "/api/samples?collector_id=restart", { headers: { "x-api-key": apiKey } });
  expect(await response.json()).toMatchObject({ ok: true, data: { items: [sample] } });
});

test("failed binding does not consume the first key announcement", () => {
  const databasePath = join(directory, "failed-start.sqlite");
  expect(() => startServer({ ...options, databasePath, port: server.port })).toThrow();
  const db = openDatabase(databasePath);
  expect(loadOrCreateApiKey(db).created).toBe(true);
  db.close();
});

test("entry point prints the key only on first startup and exits with active connections", async () => {
  const reservation = startServer({ ...options, databasePath: ":memory:" });
  const port = reservation.port;
  await reservation.close();
  const child = Bun.spawn([process.execPath, "run", "src/index.ts"], {
    cwd: import.meta.dir + "/..",
    env: { ...process.env, API_KEY: apiKey, HOST: "127.0.0.1", PORT: String(port), LOG_LEVEL: "info", DATABASE_PATH: join(directory, "entry.sqlite") },
    stdout: "pipe", stderr: "pipe",
  });
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const reader = child.stdout.getReader();
    let output = "";
    while (!output.includes("server.started")) {
      const chunk = await reader.read();
      if (chunk.done) throw new Error("Child exited before startup");
      output += new TextDecoder().decode(chunk.value);
    }
    const childKey = /API Key \(first startup\): ([a-f0-9]{64})/.exec(output)?.[1];
    expect(childKey).toBeDefined();
    expect(childKey).not.toBe(apiKey);
    const remaining = (async () => {
      let text = "";
      for (;;) {
        const chunk = await reader.read();
        if (chunk.done) return text;
        text += new TextDecoder().decode(chunk.value);
      }
    })();
    const socket = io(`http://127.0.0.1:${port}`, { transports: ["websocket"], extraHeaders: { "x-api-key": childKey! }, autoConnect: false, reconnection: false });
    sockets.push(socket);
    await connect(socket);
    expect(await socket.timeout(2000).emitWithAck("data:upload", batch)).toMatchObject({ ok: true });
    child.kill("SIGTERM");
    const exitCode = await Promise.race([
      child.exited,
      new Promise<never>((_resolve, reject) => { timer = setTimeout(() => reject(new Error("SIGTERM did not exit")), 2000); }),
    ]);
    expect(exitCode).toBe(0);
    output += await remaining;
    expect(output).toContain("server.stopping");
    expect(output).not.toContain(apiKey);
    expect(output.split(childKey!).length - 1).toBe(1);
    expect(await new Response(child.stderr).text()).toBe("");
    const restarted = Bun.spawn([process.execPath, "run", "src/index.ts"], {
      cwd: import.meta.dir + "/..",
      env: { ...process.env, API_KEY: "ignored-environment-key", HOST: "127.0.0.1", PORT: String(port), LOG_LEVEL: "info", DATABASE_PATH: join(directory, "entry.sqlite") },
      stdout: "pipe", stderr: "pipe",
    });
    try {
      const restartedReader = restarted.stdout.getReader();
      let restartedOutput = "";
      while (!restartedOutput.includes("server.started")) {
        const chunk = await restartedReader.read();
        if (chunk.done) throw new Error("Restart failed");
        restartedOutput += new TextDecoder().decode(chunk.value);
      }
      const response = await fetch(`http://127.0.0.1:${port}/api/samples?collector_id=phone-a`, { headers: { "x-api-key": childKey! } });
      expect(await response.json()).toMatchObject({ ok: true, data: { items: [sample] } });
      restarted.kill("SIGTERM");
      for (;;) {
        const chunk = await restartedReader.read();
        if (chunk.done) break;
        restartedOutput += new TextDecoder().decode(chunk.value);
      }
      expect(await restarted.exited).toBe(0);
      expect(restartedOutput).not.toContain("API Key");
      expect(restartedOutput).not.toContain(childKey!);
    } finally {
      if (restarted.exitCode === null) restarted.kill("SIGKILL");
      await restarted.exited;
    }
  } finally {
    clearTimeout(timer);
    if (child.exitCode === null) child.kill("SIGKILL");
    await child.exited;
  }
});
