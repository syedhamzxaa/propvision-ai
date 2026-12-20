# Hugging Face Space (Docker): the whole PropVision AI site (website + AI backend) on one free address, no card.
# It builds from the public GitHub repo; to pick up new code, use "Factory rebuild" in the Space settings.
# Set GEMINI_API_KEY and GROQ_API_KEY as Secrets in the Space settings.

# 1) build the website
FROM node:22-slim AS web
RUN apt-get update && apt-get install -y --no-install-recommends git ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /src
RUN git clone --depth 1 https://github.com/syedhamzxaa/propvision-ai.git .
WORKDIR /src/frontend
RUN npm ci && npx vite build

# 2) run the API and serve the built site from it
FROM python:3.14-slim
RUN useradd -m -u 1000 user
USER user
ENV HOME=/home/user PATH=/home/user/.local/bin:$PATH
WORKDIR /home/user/app
COPY --from=web --chown=user /src /home/user/app
RUN rm -rf frontend/node_modules && pip install --no-cache-dir --user -r backend/requirements.txt
WORKDIR /home/user/app/backend
EXPOSE 7860
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "7860"]
