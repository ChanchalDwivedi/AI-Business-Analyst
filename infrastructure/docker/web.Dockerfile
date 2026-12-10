FROM node:22-bookworm-slim AS build
WORKDIR /repo
COPY package.json package-lock.json ./
COPY apps/web/package.json apps/web/package.json
COPY packages/shared/package.json packages/shared/package.json
RUN npm ci
COPY apps/web apps/web
COPY packages/shared packages/shared
ARG API_INTERNAL_URL=http://api:8000
ARG PUBLIC_APP_URL=http://localhost:3000
ENV API_INTERNAL_URL=${API_INTERNAL_URL} PUBLIC_APP_URL=${PUBLIC_APP_URL} NEXT_TELEMETRY_DISABLED=1
RUN npm run build --workspace @ai-business-analyst/web

FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000
ARG PUBLIC_APP_URL=http://localhost:3000
ENV PUBLIC_APP_URL=${PUBLIC_APP_URL}
COPY --chown=node:node --from=build /repo/apps/web/.next/standalone ./
COPY --chown=node:node --from=build /repo/apps/web/.next/static ./apps/web/.next/static
COPY --chown=node:node --from=build /repo/apps/web/public ./apps/web/public
USER node
EXPOSE 3000
CMD ["node", "apps/web/server.js"]
