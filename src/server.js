import express from 'express';
import { ApolloServer } from '@apollo/server';
import { expressMiddleware } from '@as-integrations/express5';
import grpc from '@grpc/grpc-js';
import protoLoader from '@grpc/proto-loader';
import { XMLParser } from 'fast-xml-parser';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  initDb, listReservations, getReservation, createReservation,
  updateReservation, deleteReservation, pool
} from './repository.js';

const base = dirname(fileURLToPath(import.meta.url));
const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '200kb' }));
app.use(express.text({ type: ['text/xml', 'application/soap+xml'], limit: '200kb' }));
app.use(express.static(join(base, '..', 'public')));

app.get('/health', async (_req, res) => {
  await pool.query('SELECT 1');
  res.json({ status: 'UP' });
});
app.get('/api/clients', async (_req, res) => res.json((await pool.query('SELECT * FROM clients ORDER BY id')).rows));
app.get('/api/chambres', async (_req, res) => res.json((await pool.query('SELECT * FROM chambres ORDER BY id')).rows));
app.get('/api/reservations', async (req, res) => res.json(await listReservations(req.query.limit)));
app.post('/api/reservations/search', async (req, res) => res.json(await listReservations(req.body.limit)));
app.get('/api/reservations/:id', async (req, res) => {
  const value = await getReservation(req.params.id);
  value ? res.json(value) : res.status(404).json({ error: 'Réservation introuvable' });
});
app.post('/api/reservations', async (req, res) => res.status(201).json(await createReservation(req.body)));
app.put('/api/reservations/:id', async (req, res) => {
  const value = await updateReservation(req.params.id, req.body);
  value ? res.json(value) : res.status(404).json({ error: 'Réservation introuvable' });
});
app.delete('/api/reservations/:id', async (req, res) => {
  (await deleteReservation(req.params.id)) ? res.sendStatus(204) : res.sendStatus(404);
});

const typeDefs = `#graphql
  type Reservation { id: Int!, clientId: Int!, chambreId: Int!, dateDebut: String!, dateFin: String!, preferences: String! }
  type Client { id: Int!, nom: String!, prenom: String!, email: String!, telephone: String! }
  type Chambre { id: Int!, type: String!, prix: Float!, disponible: Boolean! }
  input ReservationInput { clientId: Int!, chambreId: Int!, dateDebut: String!, dateFin: String!, preferences: String }
  type Query { reservations(limit: Int, padding: String): [Reservation!]!, reservation(id: Int!): Reservation,
    clients: [Client!]!, chambres: [Chambre!]! }
  type Mutation { createReservation(input: ReservationInput!): Reservation!,
    updateReservation(id: Int!, input: ReservationInput!): Reservation,
    deleteReservation(id: Int!): Boolean! }
`;
const resolvers = {
  Query: {
    reservations: (_p, a) => listReservations(a.limit),
    reservation: (_p, a) => getReservation(a.id),
    clients: async () => (await pool.query('SELECT * FROM clients ORDER BY id')).rows,
    chambres: async () => (await pool.query('SELECT * FROM chambres ORDER BY id')).rows.map(r => ({ ...r, prix: Number(r.prix) }))
  },
  Mutation: {
    createReservation: (_p, a) => createReservation(a.input),
    updateReservation: (_p, a) => updateReservation(a.id, a.input),
    deleteReservation: (_p, a) => deleteReservation(a.id)
  }
};
const apollo = new ApolloServer({ typeDefs, resolvers });
await apollo.start();
app.use('/graphql', expressMiddleware(apollo));

function xmlEscape(value) {
  return String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]);
}
function reservationXml(r) {
  return `<reservation><id>${r.id}</id><clientId>${r.clientId}</clientId><chambreId>${r.chambreId}</chambreId><dateDebut>${r.dateDebut}</dateDebut><dateFin>${r.dateFin}</dateFin><preferences>${xmlEscape(r.preferences)}</preferences></reservation>`;
}
function soapEnvelope(body) {
  return `<?xml version="1.0" encoding="UTF-8"?><soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body>${body}</soap:Body></soap:Envelope>`;
}
const parser = new XMLParser({ ignoreAttributes: false, processEntities: false });
app.post('/soap', async (req, res) => {
  try {
    const envelope = parser.parse(req.body);
    const body = envelope['soap:Envelope']?.['soap:Body'] || envelope['Envelope']?.['Body'];
    if (body?.ListReservationsRequest !== undefined) {
      const items = await listReservations(body.ListReservationsRequest?.limit);
      return res.type('text/xml').send(soapEnvelope(`<ListReservationsResponse>${items.map(reservationXml).join('')}</ListReservationsResponse>`));
    }
    if (body?.GetReservationRequest !== undefined) {
      const item = await getReservation(Number(body.GetReservationRequest.id));
      if (!item) return res.status(404).type('text/xml').send(soapEnvelope('<Fault>Réservation introuvable</Fault>'));
      return res.type('text/xml').send(soapEnvelope(`<GetReservationResponse>${reservationXml(item)}</GetReservationResponse>`));
    }
    if (body?.CreateReservationRequest !== undefined) {
      const item = await createReservation(body.CreateReservationRequest);
      return res.type('text/xml').send(soapEnvelope(`<CreateReservationResponse>${reservationXml(item)}</CreateReservationResponse>`));
    }
    if (body?.UpdateReservationRequest !== undefined) {
      const request = body.UpdateReservationRequest;
      const item = await updateReservation(Number(request.id), request);
      if (!item) return res.status(404).type('text/xml').send(soapEnvelope('<Fault>Réservation introuvable</Fault>'));
      return res.type('text/xml').send(soapEnvelope(`<UpdateReservationResponse>${reservationXml(item)}</UpdateReservationResponse>`));
    }
    if (body?.DeleteReservationRequest !== undefined) {
      const deleted = await deleteReservation(Number(body.DeleteReservationRequest.id));
      return res.type('text/xml').send(soapEnvelope(`<DeleteReservationResponse><deleted>${deleted}</deleted></DeleteReservationResponse>`));
    }
    res.status(400).type('text/xml').send(soapEnvelope('<Fault>Opération inconnue</Fault>'));
  } catch (error) {
    res.status(400).type('text/xml').send(soapEnvelope(`<Fault>${xmlEscape(error.message)}</Fault>`));
  }
});

app.use((error, _req, res, _next) => {
  const status = error.code === '23503' || error.code === '23514' || error.message?.includes('requis') ? 400 : 500;
  console.error(error);
  res.status(status).json({ error: status === 500 ? 'Erreur interne' : error.message });
});

const definition = protoLoader.loadSync(join(base, '..', 'proto', 'hotel.proto'), { keepCase: false, longs: String });
const hotelService = grpc.loadPackageDefinition(definition).hotel.HotelService.service;
const grpcServer = new grpc.Server();
function grpcError(error) {
  return { code: error.code === '23503' || error.code === '23514' || error.message?.includes('requis')
    ? grpc.status.INVALID_ARGUMENT : grpc.status.INTERNAL, message: error.message };
}
grpcServer.addService(hotelService, {
  listReservations: (call, callback) => listReservations(call.request.limit || 100)
    .then(reservations => callback(null, { reservations })).catch(e => callback(grpcError(e))),
  getReservation: (call, callback) => getReservation(call.request.id)
    .then(r => r ? callback(null, r) : callback({ code: grpc.status.NOT_FOUND, message: 'Réservation introuvable' }))
    .catch(e => callback(grpcError(e))),
  createReservation: (call, callback) => createReservation({
    clientId: call.request.clientId, chambreId: call.request.chambreId,
    dateDebut: call.request.dateDebut, dateFin: call.request.dateFin, preferences: call.request.preferences
  }).then(r => callback(null, r)).catch(e => callback(grpcError(e))),
  updateReservation: (call, callback) => {
    const v = call.request.reservation;
    updateReservation(call.request.id, { clientId: v.clientId, chambreId: v.chambreId,
      dateDebut: v.dateDebut, dateFin: v.dateFin, preferences: v.preferences })
      .then(r => r ? callback(null, r) : callback({ code: grpc.status.NOT_FOUND, message: 'Réservation introuvable' }))
      .catch(e => callback(grpcError(e)));
  },
  deleteReservation: (call, callback) => deleteReservation(call.request.id)
    .then(deleted => callback(null, { deleted })).catch(e => callback(grpcError(e)))
});

await initDb();
const httpPort = Number(process.env.HTTP_PORT || 3000);
const grpcPort = Number(process.env.GRPC_PORT || 50051);
await new Promise((resolve, reject) => grpcServer.bindAsync(`0.0.0.0:${grpcPort}`, grpc.ServerCredentials.createInsecure(),
  (error) => error ? reject(error) : resolve()));
const httpServer = app.listen(httpPort, () => console.log(`HTTP ${httpPort}, gRPC ${grpcPort}`));
process.on('SIGTERM', async () => {
  httpServer.close();
  grpcServer.forceShutdown();
  await pool.end();
});
