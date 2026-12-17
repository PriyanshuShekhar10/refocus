/**
 * Manage site content API keys from the command line (same as the admin-only
 * /api/site/keys endpoints). Keys are shown once, at creation; only their
 * SHA-256 is stored.
 *
 *   node scripts/site/run.cjs scripts/site/keys.ts create "<name>" [scope,scope…]
 *   node scripts/site/run.cjs scripts/site/keys.ts list
 *   node scripts/site/run.cjs scripts/site/keys.ts revoke "<name>"
 *
 * Scopes: read, write, delete, publish, media, admin (default: all).
 * Needs MONGODB_URI (e.g. node --env-file=.env …).
 */
import { generateApiKey, type ApiKeyDoc } from "@/lib/site/auth";
import { API_SCOPES, COLLECTIONS, type ApiScope } from "@/lib/site/constants";

async function main() {
  const [cmd, name, scopeArg] = process.argv.slice(3);
  const { getDb } = await import("@/lib/mongodb");
  const col = (await getDb()).collection<ApiKeyDoc>(COLLECTIONS.keys);

  if (cmd === "list") {
    const keys = await col.find({}, { projection: { sha256: 0 } }).sort({ createdAt: 1 }).toArray();
    for (const k of keys) {
      const state = k.revokedAt ? `revoked ${k.revokedAt.toISOString()}` : "active";
      const used = k.lastUsedAt ? `last used ${k.lastUsedAt.toISOString()}` : "never used";
      console.log(`${k.prefix}…  ${k.name}  [${k.scopes.join(",")}]  ${state}, ${used}`);
    }
    if (!keys.length) console.log("No keys yet.");
    return;
  }

  if (cmd === "create") {
    if (!name) throw new Error('Give the key a name: create "<who or what uses it>"');
    const scopes = (scopeArg ? scopeArg.split(",").map((s) => s.trim()) : [...API_SCOPES]) as ApiScope[];
    const bad = scopes.filter((s) => !(API_SCOPES as readonly string[]).includes(s));
    if (bad.length) throw new Error(`Unknown scope(s): ${bad.join(", ")}. Use: ${API_SCOPES.join(", ")}`);
    if (await col.findOne({ name, revokedAt: null })) throw new Error("An active key already has that name");
    const { key, sha256, prefix } = generateApiKey();
    await col.insertOne({ name, sha256, prefix, scopes: [...new Set(scopes)], createdAt: new Date(), createdBy: "cli", revokedAt: null });
    console.log(`Created "${name}" [${scopes.join(",")}]. Store this key now; it can't be shown again:\n\n${key}\n`);
    return;
  }

  if (cmd === "revoke") {
    if (!name) throw new Error('Which key? revoke "<name>"');
    const res = await col.updateMany({ name, revokedAt: null }, { $set: { revokedAt: new Date() } });
    console.log(res.modifiedCount ? `Revoked "${name}".` : `No active key named "${name}".`);
    return;
  }

  console.log('Usage: keys.ts create "<name>" [scopes] | list | revoke "<name>"');
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
