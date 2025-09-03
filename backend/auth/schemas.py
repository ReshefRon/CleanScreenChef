from __future__ import annotations
from pydantic import BaseModel, EmailStr, field_validator
import re

USERNAME_RE = re.compile(r"^[a-zA-Z0-9._-]{3,20}$")
PASSWORD_RE = re.compile(r"^(?=.*[A-Za-z])(?=.*\d).{8,}$")

class RegisterIn(BaseModel):
    email: EmailStr
    username: str
    password: str
    confirm_password: str

    @field_validator("username")
    @classmethod
    def validate_username(cls, v: str) -> str:
        v = v.strip()
        if not USERNAME_RE.match(v):
            raise ValueError("Username must be 3–20 chars, letters/digits/dot/underscore/hyphen only.")
        return v

    @field_validator("password")
    @classmethod
    def validate_password(cls, v: str) -> str:
        if not PASSWORD_RE.match(v):
            raise ValueError("Password must be at least 8 chars and include letters and digits.")
        return v

    @field_validator("confirm_password")
    @classmethod
    def validate_confirm(cls, v: str, info):
        pwd = info.data.get("password", "")
        if v != pwd:
            raise ValueError("Passwords do not match.")
        return v

class LoginIn(BaseModel):
    email: EmailStr
    password: str

class UserOut(BaseModel):
    id: str
    username: str
    email: EmailStr

class RegisterOut(BaseModel):
    message: str
    user: UserOut

class LoginOut(BaseModel):
    message: str
    user: UserOut
