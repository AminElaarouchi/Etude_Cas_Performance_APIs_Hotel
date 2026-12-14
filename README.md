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
node benchmark/benchmark.mjs 10 100 1
node benchmark/benchmark.mjs 100 1000 10
node benchmark/benchmark.mjs 500 1000 100
node benchmark/benchmark.mjs 1000 1000 1
```

Les arguments sont **concurrence**, **nombre total de requêtes par protocole**, **taille du champ de remplissage en Ko**. La sortie JSON donne succès, erreurs, p50/p95, requêtes/seconde et volume des réponses ; la rediriger vers `results/` pour la conserver. Le volume gRPC est une approximation JSON de la réponse, pas sa taille binaire sur le fil. Les mêmes données SQL et la même opération de lecture sont utilisées. Le remplissage est envoyé dans le corps de chaque protocole et ne modifie pas la réponse. Pour comparer la taille réelle des réponses, créer 1, 10 ou 100 Ko de préférences, puis répéter les mesures. Faire plusieurs passages, alterner l'ordre des protocoles et enregistrer CPU/RAM avec `docker stats`. La concurrence élevée exige d'ajuster les limites de connexions du client et de PostgreSQL. Les chiffres du cours sont des hypothèses ; **aucun résultat chiffré n'est inventé dans ce dépôt**.

## Analyse

REST est simple à intégrer et à mettre en cache ; GraphQL choisit les champs de la réponse ; SOAP apporte une enveloppe XML structurée, mais plus volumineuse ; gRPC utilise Protobuf et HTTP/2. Le benchmark compare la même lecture et la même base, mais la taille de l'en-tête HTTP, la sérialisation, la concurrence et le cache peuvent changer le classement. Cette démo utilise gRPC sans TLS et des identifiants de développement : configurer TLS, authentification, contrôle d'accès et secrets avant tout déploiement public.
