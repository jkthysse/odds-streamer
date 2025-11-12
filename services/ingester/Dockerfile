FROM node:20-alpine AS builder
WORKDIR /app

COPY package.json tsconfig.base.json tsconfig.json jest.config.js .eslintrc.cjs .prettierrc.json ./
COPY packages ./packages
COPY services/ingester ./services/ingester

RUN npm install
RUN npm run build --workspace @odds-streamer/shared
RUN npm run build --workspace @odds-streamer/ingester
RUN npm prune --omit=dev

FROM node:20-alpine
WORKDIR /opt/app
ENV NODE_ENV=production

COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages ./packages
COPY --from=builder /app/services/ingester/dist ./dist
COPY --from=builder /app/services/ingester/package.json ./package.json

CMD ["node", "dist/index.js"]

