"""
Bring the database up to date on start-up, without losing data.

A database made before migrations existed (an old dev.db) already has the baseline
tables, so it is marked as being at the baseline first, then upgraded normally.
"""
import os

from alembic import command
from alembic.config import Config
from sqlalchemy import inspect

HERE = os.path.dirname(os.path.abspath(__file__))
BASELINE = "0001"


def upgrade(engine):
    cfg = Config(os.path.join(HERE, "..", "alembic.ini"))
    cfg.set_main_option("script_location", os.path.join(HERE, "..", "migrations"))
    with engine.begin() as conn:
        cfg.attributes["connection"] = conn
        tables = set(inspect(conn).get_table_names())
        if "users" in tables and "alembic_version" not in tables:
            command.stamp(cfg, BASELINE)
        command.upgrade(cfg, "head")
