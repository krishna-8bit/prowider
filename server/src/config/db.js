import dns from 'node:dns';
import mongoose from 'mongoose';

const PUBLIC_DNS_SERVERS = ['1.1.1.1', '8.8.8.8'];

function srvLookupName(uri) {
  const match = uri.match(/^mongodb\+srv:\/\/(?:[^@/]+@)?([^/?]+)/i);
  return match ? `_mongodb._tcp.${match[1]}` : null;
}

// Node on Windows sometimes reports 127.0.0.1 as the only resolver. That
// address refuses SRV queries (querySrv ECONNREFUSED) even when the system
// DNS can resolve mongodb+srv hosts. Fall back to public resolvers in that case.
async function ensureSrvDns(uri) {
  const lookupName = srvLookupName(uri);
  if (!lookupName) return;

  try {
    await dns.promises.resolveSrv(lookupName);
  } catch (error) {
    const dnsTransportFailure = ['ECONNREFUSED', 'ETIMEOUT', 'ESERVFAIL'].includes(error?.code);
    if (!dnsTransportFailure) throw error;

    dns.setServers(PUBLIC_DNS_SERVERS);
    await dns.promises.resolveSrv(lookupName);
  }
}

export async function connectDatabase() {
  if (!process.env.MONGODB_URI) {
    throw new Error('MONGODB_URI is missing. Add it to server/.env.');
  }

  await ensureSrvDns(process.env.MONGODB_URI);

  mongoose.set('strictQuery', true);
  await mongoose.connect(process.env.MONGODB_URI, {
    serverSelectionTimeoutMS: 15000
  });
  console.log(`MongoDB connected: ${mongoose.connection.name}`);
}
