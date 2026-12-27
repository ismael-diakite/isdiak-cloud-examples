FROM node:22-alpine
ARG COMMIT=local
ENV COMMIT=$COMMIT
WORKDIR /app
COPY server.js .
USER 1000
EXPOSE 8080
CMD ["node", "server.js"]
