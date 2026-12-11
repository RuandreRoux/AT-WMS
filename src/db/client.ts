import { MongoClient, type ClientSession, type Db, type TransactionOptions } from "mongodb";

export const DB_NAME = process.env.MONGODB_DB || "agri_wms";

// One client reused across hot reloads and warm serverless invocations.
const globalForMongo = globalThis as unknown as { _wmsMongo?: Promise<MongoClient>; _wmsUri?: string };

export function getClient(): Promise<MongoClient> {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI is not set");
  if (!globalForMongo._wmsMongo || globalForMongo._wmsUri !== uri) {
    const promise = new MongoClient(uri, {
      maxPoolSize: 10,
      serverSelectionTimeoutMS: 8000,
      retryWrites: true,
      // Majority writes: a stock movement is only confirmed once it survives a failover.
      writeConcern: { w: "majority" },
      readConcern: { level: "majority" },
      appName: "at-wms",
    }).connect();
    promise.catch(() => {
      if (globalForMongo._wmsMongo === promise) globalForMongo._wmsMongo = undefined;
    });
    globalForMongo._wmsMongo = promise;
    globalForMongo._wmsUri = uri;
  }
  return globalForMongo._wmsMongo;
}

export async function getDb(): Promise<Db> {
  return (await getClient()).db(DB_NAME);
}

const TXN: TransactionOptions = {
  readPreference: "primary",
  readConcern: { level: "snapshot" },
  writeConcern: { w: "majority" },
};

/**
 * Runs `work` in a multi-document transaction. The driver retries the whole callback on
 * transient errors (write conflicts between two people scanning the same pallet, failover),
 * so `work` must be safe to run more than once: no side effects outside the session.
 */
export async function withTransaction<T>(db: Db, work: (session: ClientSession) => Promise<T>): Promise<T> {
  const session = db.client.startSession();
  try {
    let result: T | undefined;
    await session.withTransaction(async () => {
      result = await work(session);
    }, TXN);
    return result as T;
  } finally {
    await session.endSession();
  }
}
