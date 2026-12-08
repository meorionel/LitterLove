import { expect, test } from "bun:test";
import { readConfig } from "../src/config";

test("rejects invalid listener and storage configuration before starting", () => {
  for (const PORT of ["", "-1", "65536", "abc", "3000.5"]) expect(() => readConfig({ PORT })).toThrow();
  expect(() => readConfig({ DATABASE_PATH: " " })).toThrow();
});

test("entry point fails closed on unusable storage and does not echo environment secrets", async () => {
  for (const key of ["", "bad-secret"]) {
    const child = Bun.spawn([process.execPath, "run", "src/index.ts"], {
      cwd: import.meta.dir + "/..", env: { ...process.env, API_KEY: key, DATABASE_PATH: "/dev/null/invalid.sqlite", LOG_LEVEL: "info" }, stdout: "pipe", stderr: "pipe",
    });
    const [exitCode, stdout, stderr] = await Promise.all([child.exited, new Response(child.stdout).text(), new Response(child.stderr).text()]);
    expect(exitCode).toBe(1);
    expect(stdout).toContain("server.start_failed");
    expect(stdout + stderr).not.toContain("bad-secret");
  }
});
