/** @jest-environment node */
import { credential, hosted, serverOrigin } from "../src/login";
import { modelTarget } from "../src/remote";

test("a remote model link cannot change the selected host or silently select Main", () => {
  expect(modelTarget(hosted, hosted + "/m/abc", "option")).toBe("abc~option");
  expect(modelTarget(hosted, "abc")).toBe("abc");
  for (const link of ["https://elsewhere.example/m/abc", hosted + "/m/abc?branch=study", "study.model.json", "abc~other"]) {
    expect(() => modelTarget(hosted, link)).toThrow();
  }
  expect(() => modelTarget(hosted, undefined, "review")).toThrow();
});

test("only loopback permits HTTP and credentials never form part of the URL", () => {
  expect(serverOrigin("http://127.0.0.1:4321/")).toBe("http://127.0.0.1:4321");
  for (const address of ["http://demo.example", "https://user@demo.example", hosted + "/mcp"]) {
    expect(() => serverOrigin(address)).toThrow();
  }
});

test("an environment grant stays with its configured issuer and never falls through to a personal login", async () => {
  const original = process.env;
  process.env = { ...original, MUTINYBIM_TOKEN: "fixture", MUTINYBIM_SERVER: hosted };
  try {
    const get = (origin: string) =>
      credential(origin, "", "cli:read", () => {
        throw new Error("Unexpected browser");
      });
    await expect(get(hosted)).resolves.toBe("fixture");
    await expect(get("https://elsewhere.example")).rejects.toThrow("different server");
    process.env.MUTINYBIM_TOKEN = "";
    await expect(get(hosted)).rejects.toThrow("empty");
  } finally {
    process.env = original;
  }
});
