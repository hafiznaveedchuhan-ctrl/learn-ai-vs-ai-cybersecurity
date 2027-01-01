# The lab bridge: one static Go program in a container with nothing else in it (no shell, no package manager).
# Built with the official golang image, version pinned. lab/bridge/run.sh builds and starts it as valmora-bridge.
FROM golang:1.27.5 AS build
WORKDIR /src
COPY go.mod ./
COPY *.go ./
RUN CGO_ENABLED=0 GOOS=linux go build -trimpath -ldflags="-s -w" -o /bridge .

FROM scratch
COPY --from=build /etc/ssl/certs/ca-certificates.crt /etc/ssl/certs/ca-certificates.crt
COPY --from=build /bridge /bridge
USER 65534:65534
ENTRYPOINT ["/bridge"]
