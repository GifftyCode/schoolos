import { MongoMemoryReplSet } from "mongodb-memory-server";

// A replica set (not a bare mongod) because staff/student creation uses
// transactions, exactly as in production on Atlas.
let replSet;

export async function setup() {
  replSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  process.env.TEST_MONGO_URI = replSet.getUri("school_test");
}

export async function teardown() {
  await replSet?.stop();
}
