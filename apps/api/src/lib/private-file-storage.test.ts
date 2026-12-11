import { mkdtemp, readFile, rm, stat, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createPrivateFileStorage } from "./private-file-storage.js";

const directories: string[] = [];
async function temporaryDirectory() {
  const directory = await mkdtemp(join(tmpdir(), "ujumu-private-storage-"));
  directories.push(directory);
  return directory;
}
afterEach(async () => {
  await Promise.all(directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })));
});

describe("private file storage adapter", () => {
  it("stores files in a private namespace with 0700 directories and 0600 files", async () => {
    const root = await temporaryDirectory();
    const storage = createPrivateFileStorage({ rootDirectory: root, namespace: "document-requests" });
    const key = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.pdf";
    const contents = Buffer.from("%PDF-1.7\nprivate evidence\n");

    await storage.write(key, contents);

    expect((await stat(join(root, "document-requests"))).mode & 0o777).toBe(0o700);
    expect((await stat(join(root, "document-requests", key))).mode & 0o777).toBe(0o600);
    expect((await storage.read(key)).equals(contents)).toBe(true);
    await expect(storage.write(key, contents)).rejects.toMatchObject({ code: "EEXIST" });
    await storage.delete(key);
    await expect(readFile(join(root, "document-requests", key))).rejects.toMatchObject({ code: "ENOENT" });
  });

  it("rejects traversal, unsupported extensions and symlinked files", async () => {
    const root = await temporaryDirectory();
    const outside = join(root, "outside.pdf");
    const storage = createPrivateFileStorage({ rootDirectory: root, namespace: "exception-evidence" });
    await expect(storage.write("../outside.pdf", Buffer.from("x"))).rejects.toThrow("stored file reference is invalid");
    await expect(storage.read("bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb.exe")).rejects.toThrow("stored file reference is invalid");
    await storage.write("cccccccc-cccc-4ccc-8ccc-cccccccccccc.pdf", Buffer.from("%PDF-1.7"));
    await symlink(outside, join(root, "exception-evidence", "dddddddd-dddd-4ddd-8ddd-dddddddddddd.pdf"));
    await expect(storage.read("dddddddd-dddd-4ddd-8ddd-dddddddddddd.pdf")).rejects.toThrow("not a regular file");
  });

  it("rejects an unsafe namespace", async () => {
    expect(() => createPrivateFileStorage({ rootDirectory: "/tmp", namespace: "../public" })).toThrow("namespace is invalid");
  });
});
