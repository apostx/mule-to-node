# Build stage — compile the Mule app into a deployable .jar
# Notes:
#  - Maven must be 3.8.x (mule-maven-plugin 3.8.5 breaks on Maven 3.9+).
#  - Java must be 11 — Mule 4.4 supports 8/11 only (17 added in 4.6+), and
#    mule-maven-plugin 3.8.5 hits a JPMS access error on JDK 17+
#    (sun.net.www.protocol.jar not exported).
FROM maven:3.8-eclipse-temurin-11 AS build
WORKDIR /build
COPY pom.xml mule-artifact.json ./
COPY src ./src
RUN mvn -B -DskipTests package

# Runtime stage — Mule CE standalone runtime
# Note: Mule CE is distributed by MuleSoft. This Dockerfile pulls the
# standalone tarball from the Mule public Nexus. If your environment can't
# reach it, drop mule-standalone-4.4.0.tar.gz into this folder and switch
# the RUN block to `COPY mule-standalone-4.4.0.tar.gz /tmp/mule.tar.gz`.
FROM eclipse-temurin:11-jre
ARG MULE_VERSION=4.4.0
ENV MULE_HOME=/opt/mule

RUN apt-get update \
 && apt-get install -y --no-install-recommends curl \
 && rm -rf /var/lib/apt/lists/*

RUN set -eux; \
    curl -fSL "https://repository.mulesoft.org/nexus/content/repositories/releases/org/mule/distributions/mule-standalone/${MULE_VERSION}/mule-standalone-${MULE_VERSION}.tar.gz" -o /tmp/mule.tar.gz; \
    tar -xzf /tmp/mule.tar.gz -C /opt; \
    mv /opt/mule-standalone-${MULE_VERSION} ${MULE_HOME}; \
    rm /tmp/mule.tar.gz

COPY --from=build /build/target/*.jar ${MULE_HOME}/apps/mule-learning.jar

EXPOSE 8081

CMD ["/opt/mule/bin/mule"]
