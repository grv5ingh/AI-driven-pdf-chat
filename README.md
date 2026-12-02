# PDF Chat

Upload a PDF, ask a question, and get an AI answer based on the PDF text.
You can also see the page numbers and text used for the answer.

## How it works

1. You upload a PDF.
2. Python reads the text and splits it into small pieces.
3. OpenAI turns each piece into numbers called **embeddings**, which help find related text.
4. DynamoDB saves the text and embeddings.
5. When you ask a question, Python finds the most relevant pieces.
6. The AI uses those pieces to write an answer.

This is called **RAG**: find useful text first, then use it to answer.
An **LLM** is the AI model that writes the answer.

## What you need

Install these on your computer:

- **Python 3.11 or newer** to run the PDF and AI code.
- **Node.js 22.12 or newer** to run Node and React.
- **Docker Desktop** to run DynamoDB locally. Keep Docker running with Linux containers enabled.

You also need an [OpenAI API key](https://platform.openai.com/api-keys) with API credits. AI requests cost money. You do not need an AWS account for this local setup.

## Step 1: Set up the project

Open PowerShell in the project folder (`AI-driven-chat`).

Run these commands to create a separate Python environment and install the required packages:

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
```

If you do not already have a `.env` file, create one:

```powershell
Copy-Item .env.example .env
```

Open `.env` and replace the example key with your real key:

```text
OPENAI_API_KEY=your-openai-api-key
```

Leave the other settings as they are. Keep your key private.

Install the React packages:

```powershell
cd my-react-app
npm install
cd ..
```

## Step 2: Start the database

From the project folder, run:

```powershell
docker compose up -d
```

## Step 3: Start the app

Open **three PowerShell terminals**. Start each one in the `AI-driven-chat` folder and keep them running.

**Terminal 1: Python** reads the PDF and talks to OpenAI.

```powershell
.\.venv\Scripts\python.exe -m uvicorn app:app --reload --host 127.0.0.1 --port 8001
```

**Terminal 2: Node** passes requests from React to Python.

```powershell
cd server
npm run dev
```

**Terminal 3: React** displays the upload and chat screen.

```powershell
cd my-react-app
npm run dev
```

## Step 4: Upload and ask

Open [http://127.0.0.1:5173](http://127.0.0.1:5173) in your browser.

1. Choose a PDF and click **Upload PDF**.
2. Wait until the document is ready.
3. Type a question, such as "What are the key points?"
4. Click **Ask**.
5. Open **Retrieved passages** below an answer to read the source text.

Use PDFs with selectable text. Scanned images are not supported. The limits are 10 MB, 100 pages, and 120,000 text characters.

Ask complete questions: the AI does not remember earlier messages. Refreshing the page clears the chat. Answers can be wrong, so check the source passages.

PDF text and questions are sent to OpenAI. This app is for learning on your own computer.

## Main files

| File | Purpose |
| --- | --- |
| `my-react-app/src/App.jsx` | Upload and chat screen |
| `server/server.js` | Connects React to Python |
| `app.py` | Reads PDFs, searches the text, and asks the AI |
| `.env` | Your API key and settings |
| `compose.yaml` | Starts local DynamoDB |

DynamoDB stores the embeddings; Python compares them to find relevant text.

## If something goes wrong

- **Node says no active version:** run `nvm use 24.22.1` if you have that version installed, then open a new terminal.
- **Database error:** open Docker Desktop and run `docker compose up -d` again.
- **API key error:** check your key and API credits, then restart Python.
- **App cannot connect:** check that all three terminals are running without errors.
- **No readable text:** try a PDF whose text you can select and copy.

To stop the app, press **Ctrl+C** in each terminal. Run `docker compose down` from the project folder to stop the database. Saved PDF text stays in the database.
