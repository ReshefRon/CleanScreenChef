from __future__ import annotations
from .schemas import RegisterIn, RegisterOut, LoginIn, LoginOut, UserOut
from .store import UserStore
from fastapi import APIRouter, HTTPException
try:
    # server-side analytics (no client hooks)
    from backend.analytics.service import log_event
except ModuleNotFoundError:
    from analytics.service import log_event

router = APIRouter(prefix="/auth", tags=["auth"])
store = UserStore()

INVALID_LOGIN_MSG = "Invalid email or password. Please try again."

@router.post("/register", response_model=RegisterOut, status_code=201)
def register(payload: RegisterIn):
    try:
        new_user = store.create_user(
            email=payload.email,
            username=payload.username,
            password=payload.password,
        )
        # analytics: count successful registrations (logged as a 'login' via 'signup' method),
        # or change to 'signup' event if you prefer a separate event type.
        try:
            log_event(new_user["id"], "login", {"method": "signup"})
        except Exception:
            pass
        return {
            "message": "Registered successfully.",
            "user": UserOut(**store.sanitize(new_user)),
        }
    except ValueError as ve:
        raise HTTPException(status_code=409, detail=str(ve))
    except Exception:
        raise HTTPException(status_code=500, detail="Registration failed.")

@router.post("/login", response_model=LoginOut)
def login(payload: LoginIn):
    rec = store.verify_login(email=payload.email, password=payload.password)
    if not rec:
        raise HTTPException(status_code=401, detail=INVALID_LOGIN_MSG)
    # analytics: successful password login
    try:
        log_event(rec["id"], "login", {"method": "password"})
    except Exception:
        pass
    return {
        "message": "Login successful.",
        "user": UserOut(**store.sanitize(rec)),
    }
