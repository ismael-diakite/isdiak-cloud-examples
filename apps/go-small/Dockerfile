FROM golang:1.25-alpine AS build
WORKDIR /src
COPY main.go .
RUN go mod init example.test/small && CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /small .

FROM scratch
ARG COMMIT=local
ENV COMMIT=$COMMIT
COPY --from=build /small /small
USER 65532
EXPOSE 8080
ENTRYPOINT ["/small"]
