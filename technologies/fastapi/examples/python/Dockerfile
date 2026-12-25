FROM ghcr.io/astral-sh/uv:0.13.9 AS uv

FROM python:3.15.3-slim
COPY --from=uv /uv /usr/local/bin/uv
WORKDIR /app
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy

# The packages change rarely, so this layer is used again for most builds.
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev --no-cache

COPY lib lib
COPY apps apps

# No root, and the exec form: the process itself gets the stop signal.
USER nobody
CMD [".venv/bin/python", "-m", "apps.deployed", "--host", "0.0.0.0", "--port", "8000"]
