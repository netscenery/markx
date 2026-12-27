# MarkX MCP server — Glama automated checks
# Builds the Go CLI (`markx agent`) and runs the dependency-free Node MCP stdio server.
FROM golang:1.26-alpine AS build
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY . .
RUN CGO_ENABLED=0 go build -o /out/markx ./cmd/markx

FROM node:20-alpine
LABEL io.modelcontextprotocol.server.name="io.github.netscenery/markx"
LABEL org.opencontainers.image.source="https://github.com/netscenery/markx"
COPY --from=build /out/markx /usr/local/bin/markx
WORKDIR /app
COPY integrations/mcp-server/server.mjs ./server.mjs
ENV MARKX_BINARY=/usr/local/bin/markx
ENTRYPOINT ["node", "server.mjs"]
