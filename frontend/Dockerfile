FROM node:20-alpine AS base

FROM base AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund

FROM base AS builder
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN rm -rf node_modules/@capacitor/android

ARG PORTAL_MODE=citizen
ARG NEXT_PUBLIC_API_URL=/backend-api
ARG NEXT_PUBLIC_WS_URL=ws://localhost:8000
ARG BACKEND_INTERNAL_URL=http://api:8000
ENV PORTAL_MODE=$PORTAL_MODE
ENV NEXT_PUBLIC_PORTAL_MODE=$PORTAL_MODE
ENV NEXT_DIST_DIR=.next
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL
ENV NEXT_PUBLIC_WS_URL=$NEXT_PUBLIC_WS_URL
ENV BACKEND_INTERNAL_URL=$BACKEND_INTERNAL_URL
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build

FROM base AS runner
WORKDIR /app

ARG PORTAL_MODE=citizen
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORTAL_MODE=$PORTAL_MODE
ENV NEXT_PUBLIC_PORTAL_MODE=$PORTAL_MODE
ENV NEXT_DIST_DIR=.next

RUN addgroup --system --gid 1001 nodejs && adduser --system --uid 1001 nextjs

COPY --from=builder /app/public ./public
COPY --from=builder /app/.next ./.next
COPY --from=deps /app/node_modules ./node_modules
COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/package-lock.json ./package-lock.json
COPY --from=builder /app/next.config.mjs ./next.config.mjs

RUN chown -R nextjs:nodejs /app

USER nextjs

EXPOSE 3000 3001

ENV PORT=3000
ENV HOSTNAME="0.0.0.0"

CMD ["node", "node_modules/next/dist/bin/next", "start"]
