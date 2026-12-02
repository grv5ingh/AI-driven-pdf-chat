# Start PDF Chat

First, open **Docker Desktop** and wait until it is running.
Make sure your OpenAI key is saved in `.env` and your API account has credits.

For first-time installation, follow [README.md](README.md).

## 1. Open three PowerShell terminals

Run each command below in its matching terminal. Keep all three terminals open.
If a service is already running, you do not need to start it again.

### Terminal 1: Database and Python

Stores the PDF text and prepares AI answers.

```powershell
cd D:\my-project\AI-driven-chat
docker compose up -d
.\.venv\Scripts\python.exe -m uvicorn app:app --reload --host 127.0.0.1 --port 8001
```

### Terminal 2: Node

Connects the chat screen to Python.

```powershell
cd D:\my-project\AI-driven-chat\server
npm run dev
```

### Terminal 3: React

Starts the upload and chat screen.

```powershell
cd D:\my-project\AI-driven-chat\my-react-app
npm run dev
```

## 2. Open the app

Go to **[http://127.0.0.1:5173](http://127.0.0.1:5173)**.

1. Choose a PDF with selectable text and click **Upload PDF**.
2. Wait until the PDF is ready.
3. Type your question and click **Ask**.

Uploads and questions use OpenAI API credits.

## 3. Stop the app

Press **Ctrl+C** in each terminal. Then stop the database:

```powershell
cd D:\my-project\AI-driven-chat
docker compose down
```
