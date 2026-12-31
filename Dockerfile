FROM node:22-alpine AS web-builder

WORKDIR /web

COPY package.json package-lock.json ./
RUN npm ci

COPY index.html tsconfig.json vite.config.ts ./
COPY src/ ./src/
RUN npm run build

FROM golang:1.27-alpine AS go-builder

WORKDIR /src

COPY go.mod ./
RUN go mod download

COPY main.go ./
COPY --from=web-builder /web/dist ./dist

RUN CGO_ENABLED=0 GOOS=linux go build -o /out/interface .

FROM alpine:3.21

WORKDIR /app
COPY --from=go-builder /out/interface /app/interface

ENV PORT=8200
ENV CONTROLLER_URL=http://controller:8100
EXPOSE 8200

CMD ["/app/interface"]
