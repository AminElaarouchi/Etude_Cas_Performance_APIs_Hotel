import test from 'node:test';
import assert from 'node:assert/strict';
import { validateReservation, normalize } from '../src/repository.js';

test('valide les dates et les identifiants de réservation', () => {
  assert.deepEqual(validateReservation({ clientId: 1, chambreId: 2, dateDebut: '2027-01-10', dateFin: '2027-01-12' }),
    { clientId: 1, chambreId: 2, dateDebut: '2027-01-10', dateFin: '2027-01-12', preferences: '' });
  assert.throws(() => validateReservation({ clientId: 1, chambreId: 2, dateDebut: '2027-01-12', dateFin: '2027-01-10' }));
});
test('normalise les dates PostgreSQL', () => {
  assert.equal(normalize({ id: 1, client_id: 1, chambre_id: 2, date_debut: new Date('2027-01-10T00:00:00Z'), date_fin: '2027-01-12', preferences: '' }).dateDebut, '2027-01-10');
});
