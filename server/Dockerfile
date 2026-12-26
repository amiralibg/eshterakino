FROM node:24-alpine
WORKDIR /app
ENV TZ=Asia/Tehran NODE_ENV=production

RUN apk add --no-cache dumb-init wget

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY index.ts check.ts app.ts auth.ts attach.ts backups.ts database.ts devices.ts records.ts bot.ts analytics.ts ./

# SQLite lives outside the image so a volume can persist it
ENV DB_PATH=/data/eshterakino.db
RUN mkdir -p /data && chown -R node:node /app /data

USER node
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s CMD wget -qO- http://127.0.0.1:8000/health || exit 1
ENTRYPOINT ["dumb-init", "--"]
CMD ["node", "index.ts"]
