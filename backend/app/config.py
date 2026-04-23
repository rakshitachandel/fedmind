from dataclasses import dataclass
from dotenv import load_dotenv
import os

load_dotenv()

@dataclass(frozen=True)
class Settings:
    app_name: str = os.getenv("APP_NAME", "FedMind API")
    env: str = os.getenv("ENV", "development")
    database_url: str = os.getenv("DATABASE_URL", "sqlite:///./fedmind.db")
    jwt_secret: str = os.getenv("JWT_SECRET", "change-me-in-production")
    jwt_algorithm: str = os.getenv("JWT_ALGORITHM", "HS256")
    access_token_expire_minutes: int = int(os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "10080"))
    frontend_origin: str = os.getenv("FRONTEND_ORIGIN", "http://localhost:5173")
    ollama_host: str = os.getenv("OLLAMA_HOST", "http://localhost:11434")
    ollama_model: str = os.getenv("OLLAMA_MODEL", "gpt-oss:120b-cloud")


class BatchConfig:

    def __init__(self):
        self.batch_size: int = int(os.getenv("FL_BATCH_SIZE", "5"))
        self.interval_seconds: int = int(os.getenv("FL_INTERVAL_SECONDS", "60"))
        self.training_running: bool = False
        self.last_batch_size: int = 0

    def to_dict(self) -> dict:
        return {
            "batch_size": self.batch_size,
            "interval_seconds": self.interval_seconds,
            "training_running": self.training_running,
            "last_batch_size": self.last_batch_size,
        }


settings = Settings()
batch_config = BatchConfig()
