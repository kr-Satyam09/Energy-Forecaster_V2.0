"""
Start the API locally. Run from VS Code with the play button, then open
http://127.0.0.1:8000/docs to try the endpoints.

Needs backend/.env (copy .env.example and fill in SECRET_KEY).
"""
import os

import uvicorn

if __name__ == "__main__":
    os.chdir(os.path.dirname(os.path.abspath(__file__)))
    uvicorn.run("app.asgi:app", host="127.0.0.1", port=8000, reload=True)
