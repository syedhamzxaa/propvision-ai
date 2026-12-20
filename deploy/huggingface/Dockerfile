# Hugging Face Space (Docker) for the PropVision AI backend. Free CPU, no card needed.
# It builds from the public GitHub repo; to pick up new code, use "Factory rebuild" in the Space settings.
# Set GEMINI_API_KEY, GROQ_API_KEY and FRONTEND_ORIGINS as Secrets in the Space settings.
FROM python:3.12-slim
RUN apt-get update && apt-get install -y --no-install-recommends git ca-certificates && rm -rf /var/lib/apt/lists/*
RUN useradd -m -u 1000 user
USER user
ENV HOME=/home/user PATH=/home/user/.local/bin:$PATH
WORKDIR /home/user
RUN git clone --depth 1 https://github.com/syedhamzxaa/propvision-ai.git app
WORKDIR /home/user/app/backend
RUN pip install --no-cache-dir --user -r requirements.txt
EXPOSE 7860
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "7860"]
