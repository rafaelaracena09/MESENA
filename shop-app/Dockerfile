FROM node:22
WORKDIR /app
COPY package*.json ./
RUN npm install --omit=dev
COPY . ./
ENV NODE_ENV=production DATA_DIR=/data
RUN mkdir -p /data
EXPOSE 3000
CMD ["node", "src/server.js"]
