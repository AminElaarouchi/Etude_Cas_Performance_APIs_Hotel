FROM node:22-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY src src
COPY proto proto
COPY public public
USER node
EXPOSE 3000 50051
CMD ["node", "src/server.js"]
