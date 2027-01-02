FROM ubuntu:24.04
ENV DEBIAN_FRONTEND=noninteractive
RUN apt-get update && apt-get install -y ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY attachment_server /app/attachment_server
RUN chmod +x /app/attachment_server || true
EXPOSE 8100
CMD ["/app/attachment_server"]
