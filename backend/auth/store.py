from __future__ import annotations
import json, uuid, time, threading
from pathlib import Path
from typing import Dict, List, Optional
import bcrypt

HERE = Path(__file__).resolve()
BACKEND_DIR = HERE.parents[1]
STORAGE_DIR = (BACKEND_DIR / "storage").resolve()
USERS_FILE = (STORAGE_DIR / "users.json").resolve()

_lock = threading.Lock()

def _ensure_files():
    STORAGE_DIR.mkdir(parents=True, exist_ok=True)
    if not USERS_FILE.exists():
        USERS_FILE.write_text("[]", encoding="utf-8")

def _now_iso() -> str:
    return time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())

class UserStore:
    """JSON-based user store for local dev."""
    def __init__(self, path: Path = USERS_FILE):
        _ensure_files()
        self.path = path

    def _load(self) -> List[Dict]:
        with _lock:
            try:
                return json.loads(self.path.read_text(encoding="utf-8"))
            except Exception:
                return []

    def _save(self, users: List[Dict]) -> None:
        with _lock:
            self.path.write_text(json.dumps(users, ensure_ascii=False, indent=2), encoding="utf-8")

    def get_by_email(self, email: str) -> Optional[Dict]:
        email = email.strip().lower()
        for u in self._load():
            if u.get("email", "").lower() == email:
                return u
        return None

    def email_exists(self, email: str) -> bool:
        return self.get_by_email(email) is not None

    def username_exists(self, username: str) -> bool:
        username = username.strip()
        for u in self._load():
            if u.get("username") == username:
                return True
        return False

    def create_user(self, email: str, username: str, password: str) -> Dict:
        email = email.strip().lower()
        username = username.strip()
        users = self._load()

        if self.email_exists(email):
            raise ValueError("Email already exists.")
        if self.username_exists(username):
            raise ValueError("Username already exists.")

        salt = bcrypt.gensalt(rounds=12)
        pwd_hash = bcrypt.hashpw(password.encode("utf-8"), salt).decode("utf-8")

        user = {
            "id": str(uuid.uuid4()),
            "email": email,
            "username": username,
            "password_hash": pwd_hash,
            "created_at": _now_iso(),
            "updated_at": _now_iso(),
        }
        users.append(user)
        self._save(users)
        return user

    def verify_login(self, email: str, password: str) -> Optional[Dict]:
        rec = self.get_by_email(email)
        if not rec:
            return None
        try:
            ok = bcrypt.checkpw(password.encode("utf-8"), rec["password_hash"].encode("utf-8"))
            return rec if ok else None
        except Exception:
            return None

    @staticmethod
    def sanitize(user: Dict) -> Dict:
        return {
            "id": user["id"],
            "username": user["username"],
            "email": user["email"],
        }
