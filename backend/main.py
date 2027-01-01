import os
from pathlib import Path
from dotenv import load_dotenv
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from database.connection import test_db_connection
from routes.auth import router as auth_router
from routes.admin import router as admin_router
from routes.dashboard import router as dashboard_router
from routes.profile import router as profile_router
from routes.query import router as query_router
from routes.tables import router as tables_router
from routes.feedback import router as feedback_router

ENV_PATH = Path(__file__).resolve().parent / ".env"
load_dotenv(dotenv_path=ENV_PATH)

app = FastAPI(title="Querra API")

frontend_url = os.getenv("FRONTEND_URL", "http://localhost:5173")
allowed_origins = [
    frontend_url,
    "http://localhost:5173",
    "http://127.0.0.1:5173",
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=list(set(allowed_origins)),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(dashboard_router)
app.include_router(auth_router)
app.include_router(tables_router)
app.include_router(query_router)
app.include_router(admin_router)
app.include_router(profile_router)
app.include_router(feedback_router)


@app.get("/")
def root():
    return {"message": "Querra backend is running"}


@app.get("/api/health")
def health_check():
    is_ok, _ = test_db_connection()
    if is_ok:
        return {"status": "ok", "database": "connected"}
    return JSONResponse(
        status_code=500,
        content={"status": "error", "database": "connection_failed"},
    )
