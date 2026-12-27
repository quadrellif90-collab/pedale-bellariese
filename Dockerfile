# Immagine di produzione: build "standalone" di Next.js, eseguibile su qualsiasi host
# (Docker, Fly.io, Railway, Render, VPS...) oltre che su Appwrite Sites.
# Appwrite Sites compila con il proprio builder: questo Dockerfile serve per gli altri host.

FROM node:22-slim AS deps
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

FROM node:22-slim AS builder
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
ENV NODE_ENV=production
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM node:22-slim AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=8080
ENV HOSTNAME=0.0.0.0
RUN groupadd --system --gid 1001 nodejs \
  && useradd --system --uid 1001 --gid nodejs nextjs
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
COPY --from=builder --chown=nextjs:nodejs /app/public ./public
# Guida del gestionale: file Markdown letto e salvato lato server da /guida e /llms.txt.
COPY --from=builder --chown=nextjs:nodejs /app/content ./content
# Regole Firestore e indici: servono a Impostazioni → Sistema → «Distribuisci regole e indici».
COPY --from=builder --chown=nextjs:nodejs /app/firestore.rules /app/firestore.indexes.json ./
USER nextjs
EXPOSE 8080
HEALTHCHECK --interval=60s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||8080)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server.js"]
