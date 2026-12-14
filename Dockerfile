FROM node:22-alpine AS builder
WORKDIR /app
COPY package.json tsconfig.json ./
RUN npm install --no-audit --no-fund
COPY src ./src
RUN npm run build

FROM node:22-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production PORT=7396 HOST=0.0.0.0
COPY package.json ./
COPY --from=builder /app/dist ./dist
COPY static ./static
COPY examples ./examples
RUN addgroup -S mp && adduser -S -G mp mp && chown -R mp:mp /app
USER mp
EXPOSE 7396
HEALTHCHECK --interval=30s --timeout=5s --start-period=8s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:7396/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "dist/cli.js", "serve"]
