# Build stage — compile TypeScript
FROM node:20-alpine AS build
WORKDIR /app
COPY package.json tsconfig.json ./
RUN npm install \
  && npm install --no-save \
       typescript@5.5.4 \
       @types/node@20.11.30 \
       @types/express@4.17.21 \
       @types/uuid@10.0.0
COPY src ./src
RUN npx tsc

# Runtime stage — only production deps + compiled JS
FROM node:20-alpine
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev
COPY --from=build /app/dist ./dist

ENV PORT=3002
EXPOSE 3002

CMD ["node", "dist/index.js"]
