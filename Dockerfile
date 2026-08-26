# ---- build the frontend ----
FROM node:24-alpine AS builder
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# empty = same-origin: the app calls /api/… on its own host (nginx proxies to the server)
ARG VITE_SYNC_URL=""
ENV VITE_SYNC_URL=$VITE_SYNC_URL
# t.me link of the reminder bot, shown in settings
ARG VITE_BOT_URL="https://t.me/eshterakino_bot"
ENV VITE_BOT_URL=$VITE_BOT_URL
RUN npm run build

# ---- serve ----
FROM nginx:alpine
RUN apk add --no-cache wget
COPY --from=builder /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=5s CMD wget -qO- http://127.0.0.1/ || exit 1
