# PDF Chat frontend

This React app is the upload and chat interface for the PDF Chat project.
See [the main README](../README.md) for Python, Node, DynamoDB, and API-key setup.

From this directory:

```powershell
npm install
npm run dev
```

Open http://127.0.0.1:5173. Python and Node must also be running to upload and chat.
Use `npm run build` to check the production build. The Vite `/api` proxy is configured
for local development; production hosting would need its own API routing.
