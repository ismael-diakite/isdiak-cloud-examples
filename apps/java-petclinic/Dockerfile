# The official Spring sample, built from its own repository.
FROM eclipse-temurin:21-jdk AS build
RUN apt-get update && apt-get install -y --no-install-recommends git && rm -rf /var/lib/apt/lists/*
WORKDIR /src
RUN git clone --depth 1 https://github.com/spring-projects/spring-petclinic.git . && ./mvnw -q -B package -DskipTests && mv target/*.jar /app.jar

FROM eclipse-temurin:21-jre
ARG COMMIT=local
ENV COMMIT=$COMMIT JAVA_TOOL_OPTIONS="-XX:MaxRAMPercentage=60"
COPY --from=build /app.jar /app.jar
USER 1000
EXPOSE 8080
CMD ["java", "-jar", "/app.jar", "--spring.application.name=petclinic", "--management.info.env.enabled=true", "--info.commit=${COMMIT}"]
