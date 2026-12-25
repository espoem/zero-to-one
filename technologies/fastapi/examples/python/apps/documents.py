"""The first application of the track: documents in memory."""

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field


class NewDocument(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    pages: int = Field(ge=1)


class Document(NewDocument):
    id: int


app = FastAPI(title="Documents")
documents: dict[int, Document] = {1: Document(id=1, title="Contract", pages=12)}


@app.get("/documents/{document_id}")
async def read_document(document_id: int) -> Document:
    if document_id not in documents:
        raise HTTPException(404, f"Document {document_id} does not exist")
    return documents[document_id]


@app.post("/documents", status_code=201)
async def create_document(new: NewDocument) -> Document:
    document = Document(id=len(documents) + 1, **new.model_dump())
    documents[document.id] = document
    return document
