# Built from the root of the project: docker build -f apps/api/Dockerfile .
FROM node:22-alpine AS base
RUN apk add --no-cache openssl
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/

# Also applies the migrations: it is the stage with the Prisma command in it.
FROM base AS build
RUN npm ci -w @last-train/api --ignore-scripts --no-audit --no-fund
COPY apps/api apps/api
RUN npm run build -w @last-train/api
WORKDIR /app/apps/api
CMD ["npx", "prisma", "migrate", "deploy"]

FROM base
ENV NODE_ENV=production PORT=3000
RUN npm ci -w @last-train/api --omit=dev --ignore-scripts --no-audit --no-fund && npm cache clean --force
COPY --from=build /app/node_modules/.prisma node_modules/.prisma
COPY --from=build /app/apps/api/dist apps/api/dist
WORKDIR /app/apps/api
USER node
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=3s --start-period=20s CMD wget -qO /dev/null http://127.0.0.1:3000/health || exit 1
CMD ["node", "--enable-source-maps", "dist/main.js"]
