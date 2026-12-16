FROM node:22.11.0-alpine3.20 AS deps
WORKDIR /usr/src/app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

FROM node:22.11.0-alpine3.20
ENV NODE_ENV=production
WORKDIR /usr/src/app
COPY --from=deps /usr/src/app/node_modules ./node_modules
COPY . .
USER node
EXPOSE 80
CMD ["node", "server.js"]
