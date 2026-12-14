import grpc from '@grpc/grpc-js';
import protoLoader from '@grpc/proto-loader';
import { resolve } from 'node:path';
import { performance } from 'node:perf_hooks';

const base = process.env.BASE_URL || 'http://127.0.0.1:3000';
const concurrency = Number(process.argv[2] || 10);
const count = Number(process.argv[3] || 100);
const payloadKb = Number(process.argv[4] || 1);
if (concurrency < 1 || count < 1 || payloadKb < 1) throw new Error('concurrency, count, payloadKb doivent être positifs');
const proto = protoLoader.loadSync(resolve('proto/hotel.proto'));
const Client = grpc.loadPackageDefinition(proto).hotel.HotelService;
const client = new Client(process.env.GRPC_ADDRESS || '127.0.0.1:50051', grpc.credentials.createInsecure());
const padding = 'x'.repeat(payloadKb * 1024);
const soap = `<?xml version="1.0"?><soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body><ListReservationsRequest><limit>100</limit><padding>${padding}</padding></ListReservationsRequest></soap:Body></soap:Envelope>`;
const graphql = JSON.stringify({ query: 'query($padding:String){ reservations(limit:100,padding:$padding) { id clientId chambreId dateDebut dateFin preferences } }', variables: { padding } });
const variants = {
  REST: () => fetch(`${base}/api/reservations/search`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ limit: 100, padding }), signal: AbortSignal.timeout(15000) }),
  SOAP: () => fetch(`${base}/soap`, { method: 'POST', headers: { 'content-type': 'text/xml' }, body: soap, signal: AbortSignal.timeout(15000) }),
  GraphQL: () => fetch(`${base}/graphql`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: graphql, signal: AbortSignal.timeout(15000) }),
  gRPC: () => new Promise((ok, bad) => client.listReservations({ limit: 100, padding }, { deadline: Date.now() + 15000 }, (e, r) => e ? bad(e) : ok(r)))
};

function pct(sorted, p) { return sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * p) - 1)]; }
async function measure(name, request) {
  let next = 0, errors = 0, bytes = 0;
  const times = [];
  const started = performance.now();
  await Promise.all(Array.from({ length: concurrency }, async () => {
    while (next++ < count) {
      const t = performance.now();
      try {
        const response = await request();
        if (response instanceof Response) {
          if (!response.ok) throw new Error(`HTTP ${response.status}`);
          bytes += (await response.arrayBuffer()).byteLength;
        } else bytes += Buffer.byteLength(JSON.stringify(response));
        times.push(performance.now() - t);
      } catch (e) { errors++; }
    }
  }));
  times.sort((a, b) => a - b);
  const duration = (performance.now() - started) / 1000;
  return { protocol: name, concurrency, requests: count, payloadKb, successful: times.length, errors,
    p50Ms: times.length ? +pct(times, .5).toFixed(2) : null, p95Ms: times.length ? +pct(times, .95).toFixed(2) : null,
    rps: +(times.length / duration).toFixed(2), responseBytes: bytes };
}
for (const [name, request] of Object.entries(variants)) console.log(JSON.stringify(await measure(name, request)));
client.close();
