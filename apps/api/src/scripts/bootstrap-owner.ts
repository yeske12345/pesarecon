import { lstat, readFile, unlink } from "node:fs/promises";
import { isAbsolute, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";
import { createDatabase } from "@ujumu/database";
import { hashPassword } from "../modules/auth/password.js";

interface BootstrapInput {
  email: string;
  fullName: string;
  workspaceName: string;
  password: string;
}

export interface BootstrappedOwner {
  userId: string;
  email: string;
  workspaceId: string;
  workspaceName: string;
}

/**
 * Create the first owner and their first workspace in one transaction.
 * This deliberately refuses to run once any user or workspace exists.
 */
export async function bootstrapFirstOwner(
  database: ReturnType<typeof createDatabase>,
  input: BootstrapInput
): Promise<BootstrappedOwner> {
  const email = input.email.trim().toLowerCase();
  const fullName = input.fullName.trim();
  const workspaceName = input.workspaceName.trim();

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 255) {
    throw new Error("Enter a valid email address (maximum 255 characters).");
  }
  if (fullName.length < 2 || fullName.length > 255) {
    throw new Error("Full name must be between 2 and 255 characters.");
  }
  if (workspaceName.length < 2 || workspaceName.length > 255) {
    throw new Error("Workspace name must be between 2 and 255 characters.");
  }
  if (input.password.length < 14 || input.password.length > 128) {
    throw new Error("The first-owner password must be between 14 and 128 characters.");
  }

  const passwordHash = await hashPassword(input.password);

  return database.sql.begin(async (tx) => {
    await tx`SELECT pg_advisory_xact_lock(hashtext('ujumu:first-owner-bootstrap'))`;

    const [existing] = await tx<{ users: number; workspaces: number }[]>`
      SELECT
        (SELECT count(*)::int FROM users) AS users,
        (SELECT count(*)::int FROM workspaces) AS workspaces
    `;

    if (!existing || existing.users !== 0 || existing.workspaces !== 0) {
      throw new Error(
        "Bootstrap refused: the target database is not empty. This procedure only creates the first owner in a fresh database."
      );
    }

    const [user] = await tx<{ id: string; email: string }[]>`
      INSERT INTO users (email, password_hash, full_name, is_active)
      VALUES (${email}, ${passwordHash}, ${fullName}, true)
      RETURNING id, email
    `;
    if (!user) throw new Error("Could not create the first owner.");

    const [workspace] = await tx<{ id: string; name: string }[]>`
      INSERT INTO workspaces (name)
      VALUES (${workspaceName})
      RETURNING id, name
    `;
    if (!workspace) throw new Error("Could not create the first workspace.");

    await tx`
      INSERT INTO workspace_memberships (workspace_id, user_id, role)
      VALUES (${workspace.id}, ${user.id}, 'OWNER')
    `;

    await tx`
      INSERT INTO audit_events (actor_user_id, action, entity_type, entity_id, after_data)
      VALUES (
        ${user.id},
        'FIRST_OWNER_BOOTSTRAPPED',
        'WORKSPACE',
        ${workspace.id},
        ${JSON.stringify({ email: user.email, workspaceName: workspace.name, method: "private_operator_cli" })}::jsonb
      )
    `;

    return {
      userId: user.id,
      email: user.email,
      workspaceId: workspace.id,
      workspaceName: workspace.name,
    };
  });
}

async function ask(label: string): Promise<string> {
  const terminal = createInterface({ input: stdin, output: stdout });
  try {
    return (await terminal.question(label)).trim();
  } finally {
    terminal.close();
  }
}

async function readAndConsumeSecretFile(filePath: string): Promise<string> {
  if (!isAbsolute(filePath)) throw new Error("Password file paths must be absolute.");
  const details = await lstat(filePath);
  if (!details.isFile() || details.isSymbolicLink()) throw new Error("Password input must be a regular, non-symlink file.");
  if ((details.mode & 0o077) !== 0) throw new Error("Password files must have owner-only permissions (0600 or stricter).");
  if (typeof process.getuid === "function" && details.uid !== process.getuid()) {
    throw new Error("Password files must be owned by the operator running this command.");
  }
  try {
    return (await readFile(filePath, "utf8")).replace(/\r?\n$/, "");
  } finally {
    await unlink(filePath).catch(() => undefined);
  }
}

async function getBootstrapPassword(): Promise<string> {
  const passwordFile = process.env.UJUMU_BOOTSTRAP_PASSWORD_FILE;
  const confirmationFile = process.env.UJUMU_BOOTSTRAP_PASSWORD_CONFIRM_FILE;
  if (passwordFile || confirmationFile) {
    if (!passwordFile || !confirmationFile || passwordFile === confirmationFile) {
      throw new Error("Supply two different one-use password files: UJUMU_BOOTSTRAP_PASSWORD_FILE and UJUMU_BOOTSTRAP_PASSWORD_CONFIRM_FILE.");
    }
    const password = await readAndConsumeSecretFile(passwordFile);
    const confirmation = await readAndConsumeSecretFile(confirmationFile);
    if (password !== confirmation) throw new Error("Passwords do not match.");
    return password;
  }
  const password = await askSecret("Owner password (14-128 characters): ");
  const confirmation = await askSecret("Confirm owner password: ");
  if (password !== confirmation) throw new Error("Passwords do not match.");
  return password;
}

async function askSecret(label: string): Promise<string> {
  if (!stdin.isTTY || !stdout.isTTY || typeof stdin.setRawMode !== "function") {
    throw new Error("A real interactive terminal is required so the password can be entered without echo.");
  }

  return new Promise((resolveSecret, reject) => {
    let value = "";
    stdout.write(label);
    stdin.setEncoding("utf8");
    stdin.setRawMode(true);
    stdin.resume();

    const restoreTerminal = () => {
      stdin.removeListener("data", onData);
      stdin.setRawMode(false);
      stdin.pause();
      stdout.write("\n");
    };

    const onData = (chunk: string) => {
      for (const character of chunk) {
        if (character === "\u0003") {
          restoreTerminal();
          reject(new Error("Bootstrap cancelled."));
          return;
        }
        if (character === "\r" || character === "\n") {
          restoreTerminal();
          resolveSecret(value);
          return;
        }
        if (character === "\u007f" || character === "\b") {
          value = Array.from(value).slice(0, -1).join("");
          continue;
        }
        if (character >= " " && character !== "\u007f") value += character;
      }
    };

    stdin.on("data", onData);
  });
}

async function main(): Promise<void> {
  if (process.env.NODE_ENV !== "production") {
    throw new Error("Set NODE_ENV=production explicitly. This command never loads the local .env file.");
  }
  if (process.env.UJUMU_BOOTSTRAP_CONFIRM !== "CREATE_FIRST_OWNER") {
    throw new Error("Set UJUMU_BOOTSTRAP_CONFIRM=CREATE_FIRST_OWNER after verifying the production target.");
  }
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error("DATABASE_URL must be supplied by the production secret manager.");

  const parsed = new URL(databaseUrl);
  if (!["postgres:", "postgresql:"].includes(parsed.protocol)) {
    throw new Error("DATABASE_URL must use PostgreSQL.");
  }

  stdout.write("\nUJUMU FIRST-OWNER BOOTSTRAP\n");
  stdout.write("Creates one owner account and one workspace in a completely empty database.\n");
  stdout.write(`Database target: ${parsed.hostname}/${parsed.pathname.replace(/^\//, "")}\n`);
  stdout.write("The password is hidden and never written to logs. This does not create a signup bypass.\n\n");

  const email = await ask("Owner email: ");
  const fullName = await ask("Owner full name: ");
  const workspaceName = await ask("First workspace name: ");
  const password = await getBootstrapPassword();

  const database = createDatabase({ url: databaseUrl, maxConnections: 2 });
  try {
    const owner = await bootstrapFirstOwner(database, { email, fullName, workspaceName, password });
    stdout.write("\nFirst owner created successfully.\n");
    stdout.write(`Owner email: ${owner.email}\nWorkspace: ${owner.workspaceName}\n`);
    stdout.write("Sign in through the normal Ujumu login page. Invite additional users from Workspace settings.\n");
  } finally {
    await database.close();
  }
}

const entrypoint = process.argv[1] ? pathToFileURL(resolve(process.argv[1])).href : "";
if (import.meta.url === entrypoint) {
  main().catch((error: unknown) => {
    const message = error instanceof Error ? error.message : "Unknown bootstrap error.";
    console.error(`Bootstrap failed: ${message}`);
    process.exitCode = 1;
  });
}
