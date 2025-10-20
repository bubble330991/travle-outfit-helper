# syntax=docker/dockerfile:1
FROM nginx:1.27-alpine

# Copy static site to nginx html directory
COPY ./ /usr/share/nginx/html/

# Expose default nginx port
EXPOSE 80

# Healthcheck: try to fetch index.html
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1/ > /dev/null || exit 1 