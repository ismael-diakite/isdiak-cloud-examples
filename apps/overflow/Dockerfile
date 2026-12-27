FROM python:3.13-alpine
COPY app.py /app.py
ENV PYTHONUNBUFFERED=1 PORT=8080
EXPOSE 8080
USER 10001:10001
CMD ["python", "-I", "/app.py"]
