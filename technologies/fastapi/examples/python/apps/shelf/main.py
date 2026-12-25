"""Puts the parts together."""

from fastapi import FastAPI
from fastapi.routing import APIRoute
from pydantic import BaseModel

from apps.shelf import admin, documents


def operation_id(route: APIRoute) -> str:
    """`documents-add` instead of `add_documents_post`. Clients get this as a function name."""
    return f"{route.tags[0]}-{route.name}" if route.tags else route.name


class DocumentAdded(BaseModel):
    title: str


def create_app() -> FastAPI:
    app = FastAPI(title="Shelf", version="1.0.0", generate_unique_id_function=operation_id)
    app.include_router(documents.router)
    app.include_router(admin.router)

    @app.webhooks.post("document-added", tags=["webhooks"])
    def document_added(body: DocumentAdded) -> None:
        """This service sends this request to the address that you have registered."""

    return app


app = create_app()
