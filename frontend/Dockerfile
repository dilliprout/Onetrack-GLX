# Build stage
FROM node:20-alpine AS builder

WORKDIR /app

# Copy configuration and package details
COPY package*.json ./
RUN npm ci

# Copy application files and build static bundle
COPY . .
RUN npm run build

# Development stage: run Vite against the bind-mounted source tree.
FROM node:20-alpine AS development
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
EXPOSE 5173
CMD ["npm", "run", "dev", "--", "--host", "0.0.0.0"]

# Production server stage
FROM nginx:1.25-alpine

# Copy built frontend assets to Nginx html directory
COPY --from=builder /app/dist /usr/share/nginx/html

# Copy custom Nginx configuration for SPA routing and API reverse-proxying
COPY nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
