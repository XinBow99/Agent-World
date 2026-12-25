FROM node:24-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY src ./src
COPY web ./web
RUN mkdir /data && chown node /data
ENV DATA_DIR=/data HOST=0.0.0.0
USER node
CMD ["node", "src/main.mjs"]
