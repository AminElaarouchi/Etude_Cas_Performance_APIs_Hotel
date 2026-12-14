import { readFile } from 'node:fs/promises';
import pg from 'pg';

const { Pool } = pg;
export const pool = new Pool({ connectionString: process.env.DATABASE_URL || 'postgres://hotel:hotel_dev_only@localhost:5432/hotel' });

export async function initDb() {
  await pool.query(await readFile(new URL('./schema.sql', import.meta.url), 'utf8'));
}

export function normalize(row) {
  return {
    id: row.id,
    clientId: row.client_id,
    chambreId: row.chambre_id,
    dateDebut: row.date_debut instanceof Date ? row.date_debut.toISOString().slice(0, 10) : row.date_debut,
    dateFin: row.date_fin instanceof Date ? row.date_fin.toISOString().slice(0, 10) : row.date_fin,
    preferences: row.preferences
  };
}

export async function listReservations(limit = 100) {
  const n = Math.max(1, Math.min(Number(limit) || 100, 1000));
  const result = await pool.query('SELECT * FROM reservations ORDER BY id LIMIT $1', [n]);
  return result.rows.map(normalize);
}

export async function getReservation(id) {
  const result = await pool.query('SELECT * FROM reservations WHERE id = $1', [id]);
  return result.rows[0] ? normalize(result.rows[0]) : null;
}

export function validateReservation(input) {
  const clientId = Number(input.clientId);
  const chambreId = Number(input.chambreId);
  const dateDebut = String(input.dateDebut || '');
  const dateFin = String(input.dateFin || '');
  if (!Number.isInteger(clientId) || clientId < 1 || !Number.isInteger(chambreId) || chambreId < 1 ||
      !/^\d{4}-\d{2}-\d{2}$/.test(dateDebut) || !/^\d{4}-\d{2}-\d{2}$/.test(dateFin) || dateFin <= dateDebut) {
    throw new Error('clientId, chambreId et dates ISO valides sont requis (fin > début)');
  }
  return { clientId, chambreId, dateDebut, dateFin, preferences: String(input.preferences || '') };
}

export async function createReservation(input) {
  const v = validateReservation(input);
  const result = await pool.query(
    'INSERT INTO reservations(client_id,chambre_id,date_debut,date_fin,preferences) VALUES ($1,$2,$3,$4,$5) RETURNING *',
    [v.clientId, v.chambreId, v.dateDebut, v.dateFin, v.preferences]
  );
  return normalize(result.rows[0]);
}

export async function updateReservation(id, input) {
  const v = validateReservation(input);
  const result = await pool.query(
    'UPDATE reservations SET client_id=$1,chambre_id=$2,date_debut=$3,date_fin=$4,preferences=$5 WHERE id=$6 RETURNING *',
    [v.clientId, v.chambreId, v.dateDebut, v.dateFin, v.preferences, id]
  );
  return result.rows[0] ? normalize(result.rows[0]) : null;
}

export async function deleteReservation(id) {
  const result = await pool.query('DELETE FROM reservations WHERE id=$1', [id]);
  return result.rowCount > 0;
}
