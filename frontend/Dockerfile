# ==============================================================================
# API Sentinel — Production Multi-Stage Frontend Dockerfile
# Stage 1: Build static distribution using Node 20
# Stage 2: Serve optimized assets via high-performance Nginx Alpine
# ==============================================================================

FROM node:20-alpine AS builder

WORKDIR /app

# Copy package manifests first to leverage Docker layer cache
COPY package.json package-lock.json ./
RUN npm ci

# Copy source code and build production bundle
COPY . .
ARG VITE_API_URL=""
ENV VITE_API_URL=${VITE_API_URL}
RUN npm run build

# ==============================================================================
# Production Runtime Stage (Nginx)
# ==============================================================================
FROM nginx:alpine-slim AS runner

# Remove default nginx welcome page
RUN rm -rf /usr/share/nginx/html/*
RUN sed -i 's|pid /var/run/nginx.pid;|pid /tmp/nginx.pid;|' /etc/nginx/nginx.conf

# Copy custom production nginx configuration
COPY nginx.conf /etc/nginx/conf.d/default.conf

# Copy production bundle from builder stage
COPY --from=builder --chown=101:101 /app/dist /usr/share/nginx/html

USER 101:101

EXPOSE 8080

HEALTHCHECK --interval=15s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -q --spider http://localhost:8080/healthz || exit 1

CMD ["sh", "-c", "mkdir -p /tmp/client_temp /tmp/proxy_temp && exec nginx -g 'daemon off;'"]
