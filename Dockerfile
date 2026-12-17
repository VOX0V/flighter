FROM node:22.23.5-alpine3.24 AS deps
WORKDIR /usr/src/app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

FROM node:22.23.5-alpine3.24
ENV NODE_ENV=production \
    CONFIG_FILE=/data/config.yml
WORKDIR /usr/src/app
COPY --from=deps /usr/src/app/node_modules ./node_modules
COPY . .
RUN mkdir -p /data && chown node:node /data
USER node
EXPOSE 80
CMD ["node", "server.js"]
