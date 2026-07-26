# LLM Monitor — local OTLP receiver + live cost dashboard.
# Small, single-stage image: no native builds needed (node:sqlite is built
# into Node itself; protobufjs is pure JS).

FROM node:22-alpine

WORKDIR /app

# Install deps first so this layer is cached unless package*.json changes.
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

# App code.
COPY server.js db.js pricing.js otlp.proto gen.js ./
COPY public ./public

# Persist the SQLite db OUTSIDE the app directory, in a dedicated volume
# mount point. Without mounting a volume at /data, the container filesystem
# is ephemeral and every recreation silently wipes history — see README.
ENV VR_DB=/data/monitor.db
RUN mkdir -p /data
VOLUME ["/data"]

EXPOSE 4318
CMD ["node", "server.js"]
