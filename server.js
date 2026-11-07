import "dotenv/config";
import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";

const app = express();
const port = Number(process.env.PORT || 3000);
const apiUrl = process.env.MET_OFFICE_WARNINGS_URL;
const apiKey = process.env.MET_OFFICE_API_KEY;
const authHeader = process.env.MET_OFFICE_AUTH_HEADER || "X-API-Key";
const requestTimeoutMs = 10000;

app.use(express.static(path.dirname(fileURLToPath(import.meta.url))));

app.get("/api/warnings", async (_request, response) => {
  if (!apiUrl || !apiKey || apiUrl.includes("replace-with-your")) {
    response.status(503).json({
      status: "not_configured",
      error: "Set MET_OFFICE_WARNINGS_URL and MET_OFFICE_API_KEY in .env, then restart the server."
    });
    return;
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), requestTimeoutMs);
    const headers = { [authHeader]: apiKey };

    // Step 1: Fetch the Atom feed
    const feedRes = await fetch(apiUrl, { headers, signal: controller.signal });
    const feedXml = await feedRes.text();

    // Step 2: Extract the current snapshot URL from <link rel="related" href="..."/>
    const match = feedXml.match(/<link[^>]*rel=["']related["'][^>]*href=["']([^"']+)["']/);
    if (!match) {
      clearTimeout(timeout);
      response.status(502).json({ status: "upstream_error", error: "No related link found in feed" });
      return;
    }
    const snapshotUrl = match[1];

    // Step 3: Fetch the GeoJSON snapshot
    const warnRes = await fetch(snapshotUrl, { headers, signal: controller.signal });
    clearTimeout(timeout);
    const warnings = await warnRes.json();
    response.status(warnRes.status).json(warnings);
  } catch (error) {
    const reason = error.name === "AbortError" ? "The warnings service timed out after 10 seconds." : "Could not connect to the warnings endpoint.";
    console.error(`Met Office warnings request failed: ${reason} (${error.message})`);
    response.status(502).json({ status: "upstream_error", error: reason });
  }
});   

app.listen(port, () => {
  console.log(`Atmos Web running at http://localhost:${port}`);
});
