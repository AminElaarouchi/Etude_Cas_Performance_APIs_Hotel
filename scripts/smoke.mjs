import assert from 'node:assert/strict';
import grpc from '@grpc/grpc-js';
import protoLoader from '@grpc/proto-loader';
import { resolve } from 'node:path';

const base = process.env.BASE_URL || 'http://localhost:3000';
const proto = protoLoader.loadSync(resolve('proto/hotel.proto'));
const Client = grpc.loadPackageDefinition(proto).hotel.HotelService;
const client = new Client(process.env.GRPC_ADDRESS || 'localhost:50051', grpc.credentials.createInsecure());
const rpc = (name, request) => new Promise((ok, bad) => client[name](request, (e, r) => e ? bad(e) : ok(r)));
const data = { clientId: 1, chambreId: 1, dateDebut: '2027-01-10', dateFin: '2027-01-12', preferences: 'calme' };
function envelope(body) {
  return `<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body>${body}</soap:Body></soap:Envelope>`;
}
async function soap(body) {
  const response = await fetch(`${base}/soap`, { method: 'POST', headers: { 'content-type': 'text/xml' }, body: envelope(body) });
  assert.equal(response.status, 200);
  return response.text();
}
const health = await fetch(`${base}/health`);
assert.equal(health.status, 200);

const restCreated = await fetch(`${base}/api/reservations`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) });
assert.equal(restCreated.status, 201);
const rest = await restCreated.json();
assert.equal((await rpc('getReservation', { id: rest.id })).id, rest.id);
const soapList = await soap('<ListReservationsRequest><limit>100</limit></ListReservationsRequest>');
assert.match(soapList, new RegExp(`<id>${rest.id}</id>`));
const graph = await fetch(`${base}/graphql`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ query: 'query($id:Int!){reservation(id:$id){id clientId}}', variables: { id: rest.id } }) });
assert.equal((await graph.json()).data.reservation.id, rest.id);
const soapUpdated = await soap(`<UpdateReservationRequest><id>${rest.id}</id><clientId>1</clientId><chambreId>2</chambreId><dateDebut>2027-01-10</dateDebut><dateFin>2027-01-12</dateFin><preferences>étage</preferences></UpdateReservationRequest>`);
assert.match(soapUpdated, /<chambreId>2<\/chambreId>/);
assert.equal((await rpc('getReservation', { id: rest.id })).chambreId, 2);
const gCreated = await rpc('createReservation', data);
assert.equal(gCreated.clientId, 1);
const gUpdated = await rpc('updateReservation', { id: gCreated.id, reservation: { ...data, chambreId: 2 } });
assert.equal(gUpdated.chambreId, 2);
assert.equal((await rpc('deleteReservation', { id: gCreated.id })).deleted, true);
const soapDeleted = await soap(`<DeleteReservationRequest><id>${rest.id}</id></DeleteReservationRequest>`);
assert.match(soapDeleted, /<deleted>true<\/deleted>/);
client.close();
console.log('REST, SOAP, GraphQL et gRPC : CRUD partagé vérifié');
