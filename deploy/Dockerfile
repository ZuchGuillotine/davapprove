FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 DATA_DIR=/data
RUN apt-get update && apt-get install -y --no-install-recommends tesseract-ocr poppler-utils ca-certificates nodejs && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY backend/requirements.lock ./requirements.txt
RUN pip install --no-cache-dir -r requirements.txt && useradd --uid 10001 --create-home app && mkdir /data && chown app:app /data
COPY backend/app ./app
COPY backend/rules ./rules
COPY bid-assistant/api-screening.cjs ./bid-assistant/
COPY bid-assistant/data/data.js bid-assistant/data/regions.js ./bid-assistant/data/
COPY bid-assistant/data/bundles ./bid-assistant/data/bundles
COPY bid-assistant/lib ./bid-assistant/lib
COPY bid-assistant/packs ./bid-assistant/packs
COPY bid-assistant/rules ./bid-assistant/rules
USER app
EXPOSE 8000
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
