"""
Set a new password for someone who forgot theirs. There is no email reset link (sending
email to any user needs a paid, verified domain), so the admin does it from the server side.
Like make_admin.py, it needs access to the server's settings (backend/.env locally, or a
Render shell in production), so nobody can use it from the website.

Usage (from the backend folder, with .venv active):
    python scripts/reset_password.py user@example.com

You are asked for the new password twice. It is never shown and never put on the command
line, so it does not end up in your terminal history. Give it to the person privately and
ask them to change it in Settings after signing in. All their devices are signed out.
"""
import argparse
import getpass
import os
import sys

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))
from sqlalchemy import delete, select  # noqa: E402

from app.config import get_settings  # noqa: E402
from app.db import make_engine, make_sessionmaker  # noqa: E402
from app.models import Session, User  # noqa: E402
from app.security import hash_password  # noqa: E402

MIN_LEN, MAX_LEN = 10, 128


def set_password(database_url: str, email: str, new_password: str) -> str:
    if not MIN_LEN <= len(new_password) <= MAX_LEN:
        return f"Use {MIN_LEN} to {MAX_LEN} characters. Nothing was changed."
    engine = make_engine(database_url)
    with make_sessionmaker(engine)() as db:
        u = db.scalar(select(User).where(User.email == email.strip().lower()))
        if not u:
            return f"No account with {email}. Nothing was changed."
        u.password_hash = hash_password(new_password)
        db.execute(delete(Session).where(Session.user_id == u.id))     # sign out everywhere
        db.commit()
        return f"New password set for {u.email}. They were signed out of every device."


if __name__ == "__main__":
    os.chdir(os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))   # so .env and dev.db are found
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("email")
    a = p.parse_args()
    first = getpass.getpass("New password (hidden): ")
    if first != getpass.getpass("Type it again: "):
        sys.exit("The two passwords did not match. Nothing was changed.")
    print(set_password(get_settings().database_url, a.email, first))
