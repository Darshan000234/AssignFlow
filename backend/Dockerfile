FROM node:24-bookworm
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run db:generate
USER node
EXPOSE 5000
CMD ["node", "src/server.js"]
