from fastapi import Request
from sqlalchemy import create_engine, event
from sqlalchemy.orm import DeclarativeBase, sessionmaker


class Base(DeclarativeBase):
    pass


def make_engine(url: str):
    if url.startswith("sqlite"):
        engine = create_engine(url, connect_args={"check_same_thread": False})

        @event.listens_for(engine, "connect")
        def _fk_on(dbapi_conn, _):          # SQLite ignores foreign keys unless asked
            dbapi_conn.execute("PRAGMA foreign_keys=ON")
        return engine
    # Neon closes idle connections; pre_ping replaces dead ones transparently.
    return create_engine(url, pool_size=5, max_overflow=5, pool_pre_ping=True, pool_recycle=300)


def make_sessionmaker(engine):
    return sessionmaker(engine, autoflush=False, expire_on_commit=False)


def get_db(request: Request):
    with request.app.state.SessionLocal() as db:
        yield db
