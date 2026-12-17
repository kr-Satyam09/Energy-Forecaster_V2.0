"""
Give or remove admin access. Runs directly against the database, so only someone with
access to the server's settings (backend/.env locally, or a Render shell in production)
can use it. There is no default admin account and no admin password in the code.

Usage (from the backend folder, with .venv active):
    python scripts/make_admin.py you@example.com            # make an existing account admin
    python scripts/make_admin.py you@example.com --remove   # back to a normal user

The account must exist first: create it on the website (email + password, or Google).
"""
import argparse
import os
import sys

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))
from sqlalchemy import select  # noqa: E402

from app.config import get_settings  # noqa: E402
from app.db import Base, make_engine, make_sessionmaker  # noqa: E402
from app.models import User  # noqa: E402


def set_role(database_url: str, email: str, admin: bool) -> str:
    engine = make_engine(database_url)
    Base.metadata.create_all(engine)
    with make_sessionmaker(engine)() as db:
        u = db.scalar(select(User).where(User.email == email.strip().lower()))
        if not u:
            return f"No account with {email}. Create it on the website first, then run this again."
        u.role = "admin" if admin else "user"
        db.commit()
        return f"{u.email} is now {'an admin' if admin else 'a normal user'}. Refresh the website to see the change."


if __name__ == "__main__":
    os.chdir(os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))   # so .env and dev.db are found
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("email")
    p.add_argument("--remove", action="store_true", help="remove admin access")
    a = p.parse_args()
    print(set_role(get_settings().database_url, a.email, not a.remove))
