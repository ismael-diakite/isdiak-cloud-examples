FROM nginxinc/nginx-unprivileged:1.29-alpine
ARG COMMIT=local
COPY index.html style.css /usr/share/nginx/html/
RUN echo "$COMMIT" > /tmp/commit
USER root
RUN mv /tmp/commit /usr/share/nginx/html/commit.txt
USER 101
EXPOSE 8080
