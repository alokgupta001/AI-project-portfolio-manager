"""HTTP adapters; business operations belong to the feature service."""

from uuid import UUID

from fastapi import APIRouter, Request

from ppm_api.modules.identity.service import Auth
from ppm_api.modules.ml import registry as _registry
from ppm_api.modules.ml import service as _operations
from ppm_api.modules.ml.eligibility import RegistryView, TransitionResult
from ppm_api.modules.ml.schemas import (
    DatasetInput,
    DatasetView,
    GroundTruthFeedbackRequest,
    GroundTruthFeedbackResponse,
    HistoryInput,
    InferenceLogRequest,
    InferenceLogResponse,
    MLHistoryView,
    ModelDriftMetrics,
    RegistryAction,
    RegistryInput,
    RunInput,
    RunView,
    Target,
)

router = APIRouter(prefix="/api/v1/ml", tags=["Local datasets and baselines"])


@router.get("/template", response_model=dict)
async def template(project_id: UUID, p: Auth, target: Target = "delay") -> dict:
    return await _operations.template(project_id=project_id, p=p, target=target)


@router.get("/histories", response_model=list[MLHistoryView])
async def history_list(p: Auth) -> list[dict]:
    return await _operations.history_list(p=p)


@router.post("/histories", response_model=MLHistoryView, status_code=201)
async def import_history(body: HistoryInput, request: Request, p: Auth) -> dict:
    return await _operations.import_history(body=body, request=request, p=p)


@router.post("/histories/{id_}/withdraw", response_model=MLHistoryView)
async def withdraw(id_: UUID, request: Request, p: Auth) -> dict:
    return await _operations.withdraw(id_=id_, request=request, p=p)


@router.get("/datasets", response_model=list[DatasetView])
async def dataset_list(p: Auth) -> list[dict]:
    return await _operations.dataset_list(p=p)


@router.post("/datasets", response_model=DatasetView, status_code=201)
async def create_dataset(body: DatasetInput, request: Request, p: Auth) -> dict:
    return await _operations.create_dataset(body=body, request=request, p=p)


@router.get("/datasets/{id_}", response_model=DatasetView)
async def dataset_detail(id_: UUID, p: Auth) -> dict:
    return await _operations.dataset_detail(id_=id_, p=p)


@router.get("/runs", response_model=list[RunView])
async def run_list(p: Auth) -> list[dict]:
    return await _operations.run_list(p=p)


@router.post("/runs", response_model=RunView, status_code=202)
async def train(body: RunInput, request: Request, p: Auth) -> dict:
    return await _operations.train(body=body, request=request, p=p)


@router.get("/runs/{id_}", response_model=RunView)
async def run_detail(id_: UUID, p: Auth) -> dict:
    return await _operations.run_detail(id_=id_, p=p)


@router.get("/runs/{id_}/artifacts", response_model=dict)
async def artifacts(id_: UUID, p: Auth) -> dict:
    return await _operations.artifacts(id_=id_, p=p)


@router.get("/registry", response_model=list[RegistryView])
async def registry_list(request: Request, p: Auth) -> list[RegistryView]:
    return await _registry.list_registered(request=request, p=p)


@router.post("/registry", response_model=RegistryView, status_code=201)
async def register_model(body: RegistryInput, request: Request, p: Auth) -> RegistryView:
    return await _registry.register(body=body, request=request, p=p)


@router.get("/registry/{id_}", response_model=RegistryView)
async def registry_detail(id_: UUID, request: Request, p: Auth) -> RegistryView:
    return await _registry.detail(id_=id_, request=request, p=p)


@router.post("/registry/{id_}/transitions", response_model=TransitionResult)
async def registry_control(
    id_: UUID, body: RegistryAction, request: Request, p: Auth
) -> TransitionResult:
    return await _registry.control(id_=id_, body=body, request=request, p=p)


@router.get("/registry/{id_}/events", response_model=list[TransitionResult])
async def registry_events(id_: UUID, request: Request, p: Auth) -> list[TransitionResult]:
    return await _registry.events(id_=id_, request=request, p=p)


@router.post("/inferences", response_model=InferenceLogResponse, status_code=201)
async def log_inference_route(body: InferenceLogRequest, request: Request, p: Auth) -> dict:
    return await _operations.log_inference(body=body, request=request, p=p)


@router.post("/feedback", response_model=GroundTruthFeedbackResponse, status_code=201)
async def record_feedback_route(
    body: GroundTruthFeedbackRequest, request: Request, p: Auth
) -> dict:
    return await _operations.record_feedback(body=body, request=request, p=p)


@router.get("/registry/{id_}/drift", response_model=ModelDriftMetrics)
async def model_drift(id_: UUID, p: Auth) -> dict:
    return await _operations.get_model_drift_metrics(registry_id=id_, p=p)
