# Étude de cas — performance des API d'un hôtel

Quatre interfaces donnent accès aux **mêmes réservations PostgreSQL** : REST (`/api/reservations`), SOAP (`/soap`), GraphQL (`/graphql`) et gRPC (`localhost:50051`, voir `proto/hotel.proto`). Les entités clients et chambres sont consultables via REST et GraphQL. Les quatre protocoles offrent création, lecture, mise à jour et suppression des réservations.

Cette réalisation garde un service Node.js commun pour isoler l'effet du **protocole** lors des mesures. Le sujet suggère Spring Boot pour REST/SOAP et Java pour gRPC ; une comparaison entre ces technologies ajouterait les différences de runtime et n'isolerait plus le protocole. Les résultats produits ici ne doivent pas être présentés comme une mesure de Spring Boot ou de Java. L'interface React de démonstration permet les parcours REST et GraphQL.

## Démarrage

Prérequis : Docker avec Compose. À la racine de ce dossier :

```sh
docker compose up --build -d
docker compose ps
curl http://localhost:3000/health
```

Ouvrir <http://localhost:3000> pour le formulaire React. Deux clients et deux chambres sont initialisés (IDs 1 et 2). Exemple de création :

```sh
curl -X POST http://localhost:3000/api/reservations -H 'Content-Type: application/json' \
  -d '{"clientId":1,"chambreId":1,"dateDebut":"2027-01-10","dateFin":"2027-01-12","preferences":"calme"}'
```

GraphQL : `POST /graphql` avec `{"query":"{ reservations { id clientId chambreId dateDebut dateFin } }"}`. SOAP : `POST /soap` avec une enveloppe SOAP contenant `ListReservationsRequest`, `GetReservationRequest`, `CreateReservationRequest`, `UpdateReservationRequest` ou `DeleteReservationRequest`. Les requêtes d'écriture prennent `clientId`, `chambreId`, `dateDebut`, `dateFin` et `preferences`; la mise à jour ajoute `id`. gRPC : méthodes correspondantes dans [`proto/hotel.proto`](proto/hotel.proto).

## Mesures reproductibles

```sh
npm ci
npm test
node scripts/smoke.mjs
node scripts/seed.mjs 100
node benchmark/benchmark.mjs 10 100 1
node benchmark/benchmark.mjs 100 1000 10
node benchmark/benchmark.mjs 500 1000 100
node benchmark/benchmark.mjs 1000 1000 1
```

Les arguments sont **concurrence**, **nombre total de requêtes par protocole**, **taille du champ de remplissage en Ko**. Chaque requête a un délai maximal de 15 secondes. La sortie JSON donne succès, erreurs, p50/p95, requêtes/seconde et volume des réponses ; la rediriger vers `results/` pour la conserver. Le volume gRPC est une approximation JSON de la réponse, pas sa taille binaire sur le fil. Les mêmes données SQL et la même opération de lecture sont utilisées. Le remplissage est envoyé dans le corps de chaque protocole et ne modifie pas la réponse. Pour comparer la taille réelle des réponses, créer 1, 10 ou 100 Ko de préférences, puis répéter les mesures. Faire plusieurs passages, alterner l'ordre des protocoles et enregistrer CPU/RAM avec `docker stats`. La concurrence élevée exige d'ajuster les limites de connexions du client et de PostgreSQL. Les chiffres du cours sont des hypothèses ; **aucun résultat chiffré n'est inventé dans ce dépôt**.

Les scripts utilisent `127.0.0.1` par défaut : sous Windows, la redirection Docker sur `localhost` en IPv6 (`::1`) a cessé de répondre pendant notre essai à 500 connexions. `BASE_URL` et `GRPC_ADDRESS` permettent de choisir d'autres adresses.

### Exemple mesuré le 14 décembre 2026

Avec 100 réservations, 1 Ko de requête, 1 000 appels par protocole et un seul passage local :

| Concurrence | REST p95 / req·s⁻¹ | SOAP p95 / req·s⁻¹ | GraphQL p95 / req·s⁻¹ | gRPC p95 / req·s⁻¹ |
| ---: | ---: | ---: | ---: | ---: |
| 10 | 48,83 ms / 364,84 | 34,35 ms / 462,36 | 55,99 ms / 283,62 | 34,79 ms / 509,64 |
| 100 | 636,63 ms / 456,51 | 238,19 ms / 513,05 | 400,26 ms / 284,68 | 298,82 ms / 616,85 |
| 500 | 2 029,75 ms / 438,95 | 1 026,74 ms / 516,19 | 1 848,59 ms / 280,22 | 1 610,98 ms / 531,82 |
| 1 000 | 2 190,57 ms / 404,33 | 1 771,11 ms / 514,16 | 3 456,72 ms / 273,67 | 2 147,59 ms / 455,73 |

Les valeurs intégrales, y compris les erreurs et le volume des réponses, sont dans [`reports/sample-2026-12-14.jsonl`](reports/sample-2026-12-14.jsonl). Les essais de 10 et 100 Ko (100 appels, concurrence 100) sont dans [`reports/payload-2026-12-14.jsonl`](reports/payload-2026-12-14.jsonl). Dans cet essai, gRPC avait le meilleur débit à faible et moyenne concurrence ; SOAP a gardé un débit plus stable à 500 et 1 000, avec des réponses XML plus volumineuses. GraphQL était le plus lent sur cette opération de liste. Un seul passage ne suffit pas à établir un classement général ; refaire au moins trois passages, contrôler CPU/RAM **pendant** la charge et comparer des tailles de réponse identiques.

## Analyse

REST est simple à intégrer et à mettre en cache ; GraphQL choisit les champs de la réponse ; SOAP apporte une enveloppe XML structurée, mais plus volumineuse ; gRPC utilise Protobuf et HTTP/2. Le benchmark compare la même lecture et la même base, mais la taille de l'en-tête HTTP, la sérialisation, la concurrence et le cache peuvent changer le classement. Cette démo utilise gRPC sans TLS et des identifiants de développement : configurer TLS, authentification, contrôle d'accès et secrets avant tout déploiement public.
