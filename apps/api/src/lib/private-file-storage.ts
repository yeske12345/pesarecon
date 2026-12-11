import { chmod, lstat, mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { isAbsolute, join, resolve, sep } from "node:path";
import { ServiceUnavailableError } from "@ujumu/shared";

const DEFAULT_EXTENSIONS = ["pdf", "jpg", "png", "webp", "csv", "xlsx", "xls"] as const;

export interface PrivateFileStorage {
  write(storageKey: string, contents: Buffer): Promise<void>;
  read(storageKey: string): Promise<Buffer>;
  delete(storageKey: string): Promise<void>;
}

export interface PrivateFileStorageOptions {
  rootDirectory: string;
  namespace: string;
  allowedExtensions?: readonly string[];
}

/**
 * Private local filesystem storage for uploaded evidence and documents.
 * It deliberately does not pretend to be object storage: mount rootDirectory
 * on durable private storage and back it up separately in production.
 */
export function createPrivateFileStorage(options: PrivateFileStorageOptions): PrivateFileStorage {
  const namespace = options.namespace.trim();
  if (!/^[a-z0-9][a-z0-9-]{0,49}$/.test(namespace)) {
    throw new Error("Private file storage namespace is invalid.");
  }

  const rootDirectory = isAbsolute(options.rootDirectory)
    ? options.rootDirectory
    : resolve(process.cwd(), options.rootDirectory);
  const directory = join(rootDirectory, namespace);
  const extensions = new Set(
    (options.allowedExtensions ?? DEFAULT_EXTENSIONS).map((extension) => extension.toLowerCase().replace(/^\./, ""))
  );
  if (!extensions.size || [...extensions].some((extension) => !/^[a-z0-9]{1,10}$/.test(extension))) {
    throw new Error("Private file storage extensions are invalid.");
  }
  const extensionPattern = [...extensions].sort().join("|");
  const keyPattern = new RegExp("^[0-9a-f-]{36}\\.(?:" + extensionPattern + ")$", "i");

  function pathFor(storageKey: string): string {
    if (!keyPattern.test(storageKey)) {
      throw new ServiceUnavailableError("The stored file reference is invalid.");
    }
    const path = resolve(directory, storageKey);
    if (!path.startsWith(directory + sep)) {
      throw new ServiceUnavailableError("The stored file reference is invalid.");
    }
    return path;
  }

  async function ensureDirectory(): Promise<void> {
    await mkdir(directory, { recursive: true, mode: 0o700 });
    const details = await lstat(directory);
    if (!details.isDirectory() || details.isSymbolicLink()) {
      throw new ServiceUnavailableError("The private file storage directory is not safe.");
    }
    await chmod(directory, 0o700);
  }

  async function assertRegularFile(path: string): Promise<void> {
    let details;
    try {
      details = await lstat(path);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        throw new ServiceUnavailableError("The private stored file is unavailable.");
      }
      throw error;
    }
    if (!details.isFile() || details.isSymbolicLink()) {
      throw new ServiceUnavailableError("The private stored file is not a regular file.");
    }
  }

  return {
    async write(storageKey, contents) {
      if (!Buffer.isBuffer(contents) || contents.byteLength === 0) {
        throw new Error("Private file storage requires a non-empty Buffer.");
      }
      await ensureDirectory();
      await writeFile(pathFor(storageKey), contents, { flag: "wx", mode: 0o600 });
    },

    async read(storageKey) {
      await ensureDirectory();
      const path = pathFor(storageKey);
      await assertRegularFile(path);
      return readFile(path);
    },

    async delete(storageKey) {
      await ensureDirectory();
      const path = pathFor(storageKey);
      try {
        await assertRegularFile(path);
        await unlink(path);
      } catch (error) {
        if (error instanceof ServiceUnavailableError && error.message.includes("unavailable")) return;
        throw error;
      }
    },
  };
}
