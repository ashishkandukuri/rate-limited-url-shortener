# Stage 1: Build TypeScript source code
FROM node:26-slim AS builder

WORKDIR /app

# Copy dependency manifests first so Docker can cache `npm ci`
# unless package.json or package-lock.json changes.
COPY package.json package-lock.json ./

RUN npm ci

# Copy TypeScript config and source files, then compile to dist/
COPY tsconfig.json ./
COPY src ./src

RUN npm run build

# Stage 2: Minimal production runtime image
FROM node:26-slim AS production

ENV NODE_ENV=production

WORKDIR /app

# Install only production dependencies (no TypeScript, Vitest, etc.)
COPY package.json package-lock.json ./

RUN npm ci --omit=dev && npm cache clean --force

# Copy compiled JavaScript from the builder stage
COPY --from=builder --chown=node:node /app/dist ./dist

# Run as the built-in non-root user for security
USER node

# Document the port the Express server listens on
EXPOSE 3000

# Start the compiled application directly with Node (proper SIGTERM handling)
CMD ["node", "dist/server.js"]
