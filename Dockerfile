# One container: the website (built with Node) is served by the API (Python).
# Build:  docker build -t energy-forecaster .
# Run:    docker run -p 8000:8000 --env-file backend/.env energy-forecaster

# ---- 1. build the website ----
FROM node:22-slim AS web
WORKDIR /src/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
RUN npm run build                      # writes ../backend/static

# ---- 2. the API, serving the website ----
FROM python:3.13-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1 ENV=production
WORKDIR /app
COPY backend/requirements.txt backend/requirements.txt
RUN pip install -r backend/requirements.txt
COPY backend/ backend/
COPY ml/__init__.py ml/__init__.py
COPY ml/nonresidential/ ml/nonresidential/
COPY models/nonresidential_model.joblib models/hourly_profiles.json models/household_norms.json \
     models/home_model.joblib models/home_hourly.json models/campus_factors.json models/campus_report.json models/
COPY --from=web /src/backend/static backend/static
# run as a normal user, not root
RUN useradd --create-home --uid 10001 app && chown -R app /app
USER app
WORKDIR /app/backend
EXPOSE 8000
# Render (and most hosts) put the port in $PORT. --proxy-headers so rate limits see each visitor's
# address instead of the host's proxy; only safe because the host's proxy is the only way in.
CMD ["sh", "-c", "exec uvicorn app.asgi:app --host 0.0.0.0 --port ${PORT:-8000} --proxy-headers --forwarded-allow-ips='*' --no-server-header"]
