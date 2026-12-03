FROM ubuntu:24.04
ENV DEBIAN_FRONTEND=noninteractive
RUN apt-get update && apt-get install -y ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY reader_server /app/reader_server
RUN chmod +x /app/reader_server || true
EXPOSE 8090
CMD ["/app/reader_server"]
