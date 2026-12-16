FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps ./apps
RUN npm ci
RUN VITE_METRIKA_ENABLED=false npm run build --workspace @dyahan/web -- --mode docker-local

FROM nginx:alpine
COPY infra/local/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/apps/web/dist /usr/share/nginx/html
