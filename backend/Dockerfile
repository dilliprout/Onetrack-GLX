# Build stage
FROM golang:alpine AS builder

WORKDIR /app

# Copy dependency files
COPY go.mod go.sum ./
RUN go mod download

# Copy application source
COPY . .

# Build statically linked binary
RUN CGO_ENABLED=0 GOOS=linux go build -o server ./cmd/server/main.go

# Development stage: Air polls the bind-mounted source and rebuilds on changes.
FROM golang:alpine AS development
WORKDIR /app
RUN go install github.com/air-verse/air@v1.61.7
COPY go.mod go.sum ./
RUN go mod download
COPY . .
EXPOSE 8081
CMD ["air", "-c", ".air.toml"]

# Production stage
FROM alpine:latest
WORKDIR /app

# wget is used by docker-compose.yml's HEALTHCHECK to probe /health — installed
# explicitly rather than assumed, so the healthcheck can't silently fail to run.
RUN apk add --no-cache wget

# Copy binary
COPY --from=builder /app/server .

EXPOSE 8081

CMD ["./server"]
