const base = process.env.BASE_URL || 'http://127.0.0.1:3000';
const count = Number(process.argv[2] || 100);
if (!Number.isInteger(count) || count < 1 || count > 1000) throw new Error('Nombre attendu entre 1 et 1000');
for (let i = 0; i < count; i++) {
  const response = await fetch(`${base}/api/reservations`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ clientId: i % 2 + 1, chambreId: i % 2 + 1,
      dateDebut: '2027-03-10', dateFin: '2027-03-12', preferences: `préférence-${i}` })
  });
  if (response.status !== 201) throw new Error(`Ligne ${i}: HTTP ${response.status} ${await response.text()}`);
}
console.log(`${count} réservations créées`);
