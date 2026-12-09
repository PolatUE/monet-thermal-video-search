"""/api altındaki JSON uçları: /api/meta ve /api/search."""
from fastapi import APIRouter, Depends, Query

from monet.api.errors import ERROR_RESPONSES
from monet.api.schemas import MetaResponse, SearchResponse
from monet.api.search import run_search
from monet.api.service import AppState, get_state

router = APIRouter(prefix="/api", tags=["api"], responses={500: ERROR_RESPONSES[500]})


@router.get("/meta", response_model=MetaResponse, summary="Index, sequences and filterable fields")
def meta(state: AppState = Depends(get_state)) -> MetaResponse:
    return state.meta()


@router.get("/search", response_model=SearchResponse, responses={400: ERROR_RESPONSES[400]},
            summary="Search segments (interpret mode: q; direct mode: vq + filter)")
def search(
    q: str | None = Query(None, description="Interpret mode: natural language query"),
    vq: str | None = Query(None, description="Direct mode: visual query sent to CLIP as is (English)"),
    lang: str = Query("en", description="Query language in interpret mode; one of meta.languages. "
                                        "Ignored in direct mode"),
    filters: list[str] = Query([], alias="filter",
                               description="Direct mode: one condition per parameter, e.g. altitude_m>=90"),
    k: int = Query(12, ge=1, le=100, description="Page size"),
    offset: int = Query(0, ge=0, description="Number of results to skip"),
    state: AppState = Depends(get_state),
) -> SearchResponse:
    return run_search(state, q=q, vq=vq, lang=lang, filters=filters, k=k, offset=offset)
