FROM node:20-alpine AS builder
WORKDIR /app

COPY package.json tsconfig.base.json tsconfig.json jest.config.js .eslintrc.cjs .prettierrc.json ./
COPY packages ./packages
COPY services/mock-api ./services/mock-api

RUN npm install
RUN npm run build --workspace @odds-streamer/shared
RUN npm run build --workspace @odds-streamer/mock-api
RUN npm prune --omit=dev

FROM node:20-alpine
WORKDIR /opt/app
ENV NODE_ENV=production

COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages ./packages
COPY --from=builder /app/services/mock-api/dist ./dist
COPY --from=builder /app/services/mock-api/package.json ./package.json

EXPOSE 4000
CMD ["node", "dist/index.js"]

