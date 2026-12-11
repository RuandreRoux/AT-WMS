/**
 * npm run create-admin -- <username> "<Full Name>"
 * Creates the first administrator. The password is read from ADMIN_PASSWORD, or typed in
 * (hidden) when run in a terminal. Refused if an active administrator already exists.
 */
import "./_env";
import { createInterface } from "node:readline";
import { getClient, getDb } from "@/db/client";
import { migrate } from "@/db/migrate";
import { bootstrapAdmin } from "@/domain/users";

function ask(question: string): Promise<string> {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    const out = rl as unknown as { _writeToOutput: (s: string) => void; output: NodeJS.WriteStream };
    out._writeToOutput = (s: string) => {
      if (s.includes(question)) out.output.write(s);
    };
    rl.question(question, (answer) => {
      rl.close();
      process.stdout.write("\n");
      resolve(answer);
    });
  });
}

async function main() {
  const [username, name] = process.argv.slice(2);
  if (!username || !name) {
    console.error('Usage: npm run create-admin -- <username> "<Full Name>"');
    process.exitCode = 2;
    return;
  }
  const password = process.env.ADMIN_PASSWORD ?? (process.stdin.isTTY ? await ask("Password: ") : "");
  if (!password) throw new Error("Set ADMIN_PASSWORD or run in a terminal to type it");
  const db = await getDb();
  await migrate(db);
  const user = await bootstrapAdmin(db, { username, name, password });
  console.log(`Administrator ${user.username} created. Sign in and add the other users from Admin › Users.`);
}

main()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(async () => (await getClient().catch(() => null))?.close());
