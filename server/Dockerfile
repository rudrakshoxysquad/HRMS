FROM node:20-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY . .
RUN mkdir -p /app/storage/uploads
EXPOSE 5001
CMD ["node", "server.js"]
