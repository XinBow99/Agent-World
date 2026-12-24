FROM node:24-alpine
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev --no-audit --no-fund
COPY src ./src
COPY web ./web
RUN mkdir /data && chown node /data
ENV DATA_DIR=/data HOST=0.0.0.0
USER node
ENTRYPOINT ["node", "src/main.mjs"]
