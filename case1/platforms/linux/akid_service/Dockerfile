FROM ubuntu:24.04
ENV DEBIAN_FRONTEND=noninteractive
RUN apt-get update && apt-get install -y ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY akid_server /app/akid_server
RUN chmod +x /app/akid_server || true
EXPOSE 8080
CMD ["/app/akid_server"]
