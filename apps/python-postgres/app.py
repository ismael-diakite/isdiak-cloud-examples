"""A guest book: what is written stays in the database of the site, across restarts and new versions."""
import os

import psycopg
from flask import Flask, make_response, request

app = Flask(__name__)


def database():
    connection = psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=5)
    connection.execute("create table if not exists note (id bigserial primary key, text text not null, at timestamptz not null default now())")
    return connection


@app.after_request
def commit(response):
    response.headers["X-Commit"] = os.environ["COMMIT"]
    response.headers["Cache-Control"] = "no-store"
    return response


@app.get("/")
def home():
    with database() as connection:
        notes, version = connection.execute("select count(*), current_setting('server_version') from note").fetchone()
    return make_response(f"Python and PostgreSQL {version}, {notes} notes, commit {os.environ['COMMIT']}\n", 200, {"Content-Type": "text/plain; charset=utf-8"})


@app.post("/notes")
def write():
    with database() as connection:
        number = connection.execute("insert into note (text) values (%s) returning id", (request.get_data(as_text=True)[:500],)).fetchone()[0]
    return {"id": number}, 201


@app.get("/notes/<int:number>")
def read(number):
    with database() as connection:
        row = connection.execute("select text from note where id = %s", (number,)).fetchone()
    return {"text": row[0]} if row else ({"error": "not found"}, 404)
