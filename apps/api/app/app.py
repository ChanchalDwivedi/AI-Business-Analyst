"""Expose the FastAPI application using Vercel's standard app/app.py entrypoint."""

from app.main import app

__all__ = ["app"]
