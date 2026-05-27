# =============================================================================
# JobPulse — Multi-stage Production Dockerfile
# =============================================================================
# Stage 1 (deps)     — install ALL dependencies (including devDeps for build)
# Stage 2 (builder)  — compile TypeScript, run next build, produce standalone
# Stage 3 (runner)   — minimal Alpine image with only the standalone output
#
# Build:  docker build -t jobpulse:latest .
# Run:    docker run -p 3000:3000 --env-file .env.local jobpulse:latest
# =============================================================================

# ---- Base image pin ----
ARG NODE_VERSION=20-alpine

# =============================================================================
# Stage 1: deps
# Install production + development dependencies.
# Cached separately so "npm install" only re-runs when package-lock changes.
# =============================================================================
FROM node:${NODE_VERSION} AS deps

# Security: install libc compat for Alpine (needed by some native modules)
RUN apk add --no-cache libc6-compat

WORKDIR /app

# Copy manifests only — maximises layer caching
COPY package.json package-lock.json ./

# Install all deps (including devDeps) so the builder stage can compile TS
RUN npm ci --ignore-scripts

# =============================================================================
# Stage 2: builder
# Run next build with standalone output enabled.
# =============================================================================
FROM node:${NODE_VERSION} AS builder

WORKDIR /app

# Copy installed node_modules from deps stage
COPY --from=deps /app/node_modules ./node_modules

# Copy full source tree
COPY . .

# Generate Prisma client before building
RUN npx prisma generate

# Build the Next.js application
# NEXT_TELEMETRY_DISABLED suppresses the telemetry prompt during CI builds
ENV NEXT_TELEMETRY_DISABLED=1
ENV NODE_ENV=production

RUN npm run build

# =============================================================================
# Stage 3: runner
# Minimal image: only the standalone Next.js output + static assets.
# No devDependencies, no source code, no build tools.
# =============================================================================
FROM node:${NODE_VERSION} AS runner

WORKDIR /app

# Security hardening
RUN apk add --no-cache libc6-compat dumb-init \
  && addgroup --system --gid 1001 nodejs \
  && adduser  --system --uid 1001 nextjs

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1

# Copy the standalone Next.js server bundle
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./

# Copy static assets (images, fonts, etc.) into the standalone server's public dir
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
COPY --from=builder --chown=nextjs:nodejs /app/public ./public

# Copy Prisma client (generated artefacts needed at runtime)
COPY --from=builder --chown=nextjs:nodejs /app/node_modules/.prisma ./node_modules/.prisma
COPY --from=builder --chown=nextjs:nodejs /app/node_modules/@prisma ./node_modules/@prisma

# Drop privileges
USER nextjs

EXPOSE 3000

# PORT env var is read by Next.js standalone server
ENV PORT=3000
ENV HOSTNAME="0.0.0.0"

# dumb-init as PID 1 ensures proper signal forwarding and zombie reaping
ENTRYPOINT ["dumb-init", "--"]
CMD ["node", "server.js"]
