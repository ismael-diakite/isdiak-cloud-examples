FROM python:3.13-slim
ARG COMMIT=local
ENV COMMIT=$COMMIT PYTHONUNBUFFERED=1
WORKDIR /app
RUN pip install --no-cache-dir flask==3.1.* gunicorn==23.* "psycopg[binary]==3.2.*"
COPY app.py .
USER 1000
EXPOSE 8080
CMD ["gunicorn", "--bind", "0.0.0.0:8080", "--workers", "2", "app:app"]
