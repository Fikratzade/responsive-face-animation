# Dev image for the face renderer: Node lives only in here, not on the host.
FROM node:24-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
EXPOSE 5173 4173
CMD ["npm", "run", "dev"]
