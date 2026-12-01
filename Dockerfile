FROM node:22
WORKDIR /app
COPY package*.json ./
RUN npm install --omit=dev
COPY mecenas-app/ ./
ENV NODE_ENV=production DATA_DIR=/data
EXPOSE 3000
CMD ["node", "src/server.js"]
