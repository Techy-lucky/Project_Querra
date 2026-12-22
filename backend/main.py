import os
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from dotenv import load_dotenv

load_dotenv()

app = FastAPI(title="Querra API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/")
def read_root():
    return {"status": "ok", "message": "Querra backend is running"}


@app.get("/api/health")
def health_check():
    return {
        "status": "ok",
        "system_db": os.getenv("DB_SYSTEM_NAME", "querra_system"),
        "data_db": os.getenv("DB_DATA_NAME", "querra_data"),
    }