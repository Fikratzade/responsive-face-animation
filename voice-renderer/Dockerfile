# Dev image for the voice renderer: Node lives only in here, not on the host.
FROM node:24-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
EXPOSE 5174 4174
CMD ["npm", "run", "dev"]
