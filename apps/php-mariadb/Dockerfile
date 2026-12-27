FROM php:8.4-apache
ARG COMMIT=local
ENV COMMIT=$COMMIT
RUN docker-php-ext-install pdo_mysql \
 && sed -i 's/^Listen 80$/Listen 8080/' /etc/apache2/ports.conf \
 && sed -i 's/:80>/:8080>/' /etc/apache2/sites-available/000-default.conf \
 && chown -R 1000:1000 /var/run/apache2 /var/log/apache2
COPY index.php /var/www/html/
USER 1000
EXPOSE 8080
