FROM golang:1.27-alpine AS builder

WORKDIR /src

COPY go.mod ./
RUN go mod download

COPY main.go index.html ./

RUN CGO_ENABLED=0 GOOS=linux go build -o /out/interface .

FROM alpine:3.21

WORKDIR /app
COPY --from=builder /out/interface /app/interface

ENV PORT=8200
ENV CONTROLLER_URL=http://controller:8100
EXPOSE 8200

CMD ["/app/interface"]
