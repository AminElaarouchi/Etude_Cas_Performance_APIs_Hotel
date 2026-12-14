CREATE TABLE IF NOT EXISTS clients (
  id SERIAL PRIMARY KEY,
  nom TEXT NOT NULL,
  prenom TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  telephone TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS chambres (
  id SERIAL PRIMARY KEY,
  type TEXT NOT NULL,
  prix NUMERIC(10,2) NOT NULL CHECK (prix >= 0),
  disponible BOOLEAN NOT NULL DEFAULT true
);
CREATE TABLE IF NOT EXISTS reservations (
  id SERIAL PRIMARY KEY,
  client_id INTEGER NOT NULL REFERENCES clients(id),
  chambre_id INTEGER NOT NULL REFERENCES chambres(id),
  date_debut DATE NOT NULL,
  date_fin DATE NOT NULL,
  preferences TEXT NOT NULL DEFAULT '',
  CHECK (date_fin > date_debut)
);
INSERT INTO clients(id, nom, prenom, email, telephone) VALUES
  (1, 'Selimani', 'Rabab', 'rabab@example.test', '0600000001'),
  (2, 'Rami', 'Amal', 'amal@example.test', '0600000002')
ON CONFLICT (id) DO NOTHING;
INSERT INTO chambres(id, type, prix, disponible) VALUES
  (1, 'simple', 450, true), (2, 'double', 700, true)
ON CONFLICT (id) DO NOTHING;
SELECT setval(pg_get_serial_sequence('clients','id'), GREATEST((SELECT MAX(id) FROM clients), 1));
SELECT setval(pg_get_serial_sequence('chambres','id'), GREATEST((SELECT MAX(id) FROM chambres), 1));
