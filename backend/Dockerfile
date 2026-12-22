FROM node:24-bookworm

WORKDIR /app

COPY package.json package-lock.json ./

RUN npm ci --include=dev

COPY . .

RUN npm run db:generate

USER node

EXPOSE 5000

CMD ["sh", "-c", "npm run db:deploy && exec node src/server.js"]