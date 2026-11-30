import { PassThrough } from "node:stream";
import { expect, it } from "vitest";
import { readHiddenPassword } from "../prisma/scripts/hidden-password";

class TerminalInput extends PassThrough {
  isTTY = true;
  isRaw = false;
  setRawMode(value: boolean) {
    this.isRaw = value;
    return this;
  }
}
class TerminalOutput extends PassThrough {
  isTTY = true;
}

it("never echoes the password and restores the terminal after confirmation", async () => {
  const input = new TerminalInput();
  const output = new TerminalOutput();
  let printed = "";
  output.on("data", (chunk) => {
    printed += chunk.toString();
  });
  input.pause();
  const result = readHiddenPassword("Password: ", input, output);
  expect(input.isRaw).toBe(true);
  input.emit("keypress", "secret value", {});
  input.emit("keypress", undefined, { name: "backspace" });
  input.emit("keypress", undefined, { name: "return" });
  expect(await result).toBe("secret valu");
  expect(printed).toBe("Password: \n");
  expect(input.isRaw).toBe(false);
  expect(input.isPaused()).toBe(true);
  expect(input.listenerCount("keypress")).toBe(0);
});

it.each(["c", "d", "z"])(
  "Ctrl-%s cancels silently and restores terminal state",
  async (name) => {
    const input = new TerminalInput();
    const output = new TerminalOutput();
    let printed = "";
    output.on("data", (chunk) => {
      printed += chunk.toString();
    });
    const result = readHiddenPassword("Password: ", input, output);
    input.emit("keypress", "secret", {});
    input.emit("keypress", undefined, { ctrl: true, name });
    await expect(result).rejects.toThrow("cancelled");
    expect(input.isRaw).toBe(false);
    expect(printed).not.toContain("secret");
  },
);

it("rejects redirected input or output before reading any password", async () => {
  const input = new TerminalInput();
  const output = new TerminalOutput();
  input.isTTY = false;
  await expect(readHiddenPassword("Password: ", input, output)).rejects.toThrow(
    "interactive terminal",
  );
  input.isTTY = true;
  output.isTTY = false;
  await expect(readHiddenPassword("Password: ", input, output)).rejects.toThrow(
    "interactive terminal",
  );
  expect(input.isRaw).toBe(false);
});

it("CLI rejects password arguments without echoing their values or connecting to the DB", async () => {
  const { spawnSync } = await import("node:child_process");
  const result = spawnSync(
    process.execPath,
    [
      "--import",
      "tsx",
      "prisma/scripts/cli.ts",
      "admins",
      "bootstrap",
      "--email",
      "admin@example.test",
      "--operator",
      "test",
      "--password",
      "never-accepted",
    ],
    { encoding: "utf8" },
  );
  expect(result.status).toBe(1);
  expect(result.stderr).toContain("accepts only");
  expect(result.stdout + result.stderr).not.toContain("never-accepted");
});

it("length overflow and end of input restore raw mode without echoing secrets", async () => {
  for (const mode of ["overflow", "end"]) {
    const input = new TerminalInput();
    const output = new TerminalOutput();
    let printed = "";
    output.on("data", (chunk) => {
      printed += chunk.toString();
    });
    const result = readHiddenPassword("Password: ", input, output);
    if (mode === "overflow") input.emit("keypress", "x".repeat(129), {});
    else input.emit("end");
    await expect(result).rejects.toThrow();
    expect(input.isRaw).toBe(false);
    expect(printed).toBe("Password: \n");
  }
});
