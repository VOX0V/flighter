# Runtime dependencies only.
FROM node:22.23.5-alpine3.24 AS deps
WORKDIR /usr/src/app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

# Builds the YAML editor bundle (CodeMirror). Only the bundle reaches the final image.
FROM node:22.23.5-alpine3.24 AS editor
WORKDIR /usr/src/app
COPY package.json package-lock.json ./
RUN npm ci
COPY editor ./editor
RUN npm run build:editor

FROM node:22.23.5-alpine3.24
ENV NODE_ENV=production \
    CONFIG_FILE=/data/config.yml
WORKDIR /usr/src/app
COPY --from=deps /usr/src/app/node_modules ./node_modules
COPY package.json config.default.yml server.js ./
COPY core ./core
COPY display ./display
COPY admin ./admin
COPY --from=editor /usr/src/app/admin/public/vendor ./admin/public/vendor
RUN mkdir -p /data && chown node:node /data
USER node
EXPOSE 80 8081
CMD ["node", "server.js"]
