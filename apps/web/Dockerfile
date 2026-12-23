# Built from the root of the project: docker build -f apps/web/Dockerfile .
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci -w @last-train/web --ignore-scripts --no-audit --no-fund
COPY apps/web apps/web
# Where accounts live. Empty builds a game without accounts, which only saves on the device.
ARG VITE_API_URL=/api
ARG VITE_ASSET_BASE=
RUN VITE_API_URL=$VITE_API_URL VITE_ASSET_BASE=$VITE_ASSET_BASE npm run build -w @last-train/web
# Compressed once here, instead of again for every visitor.
RUN find apps/web/dist -type f \( -name '*.js' -o -name '*.css' -o -name '*.html' -o -name '*.svg' -o -name '*.glb' -o -name '*.webmanifest' \) -exec gzip -9 -k {} +

FROM nginxinc/nginx-unprivileged:1.28-alpine
ENV API_UPSTREAM=api:3000 ASSET_ORIGIN= NGINX_ENTRYPOINT_LOCAL_RESOLVERS=1
COPY apps/web/nginx.conf.template /etc/nginx/templates/default.conf.template
COPY --from=build /app/apps/web/dist /usr/share/nginx/html
EXPOSE 8080
HEALTHCHECK --interval=15s --timeout=3s CMD wget -qO /dev/null http://127.0.0.1:8080/ || exit 1
