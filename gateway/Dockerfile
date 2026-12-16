FROM node:24-alpine AS build
WORKDIR /app
COPY gateway/package*.json ./
RUN npm ci
COPY gateway/ .
RUN npm run build && npm prune --omit=dev

FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/package.json ./
CMD ["node", "dist/main.js"]
