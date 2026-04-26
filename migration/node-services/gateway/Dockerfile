# Build stage — compile TypeScript
FROM node:20-alpine AS build
WORKDIR /app
COPY package.json tsconfig.json ./
# Install runtime deps + TS toolchain + type defs
RUN npm install \
  && npm install --no-save \
       typescript@5.5.4 \
       @types/node@20.11.30 \
       @types/express@4.17.21 \
       @types/jsonwebtoken@9.0.7 \
       @types/swagger-ui-express@4.1.6 \
       @types/uuid@10.0.0
COPY src ./src
RUN npx tsc

# Runtime stage — only production deps + compiled JS + static UI
FROM node:20-alpine
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev
COPY --from=build /app/dist ./dist
COPY public ./public
COPY openapi.yaml ./openapi.yaml

ENV PORT=3000
EXPOSE 3000

CMD ["node", "dist/index.js"]
