FROM node:24-bookworm-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund && npm cache clean --force
COPY backend/ backend/
USER node
ENV HOME=/data NODE_ENV=production FV_DATABASE=/data/festiveverse.sqlite
CMD ["node", "backend/host.mjs"]
