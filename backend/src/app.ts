import http from "http";
import app from "./server";
import dotenv from "dotenv";
import { initWebSocket } from "./websocket";
import { preloadTranslationModel, isTranslationReady } from './services/translation.service';

dotenv.config();

const server = http.createServer(app);
initWebSocket(server);

const PORT = process.env.PORT || 3000;

// Start server function with model pre-loading
async function startServer() {
  try {
    console.log("🚀 Starting LinguaLink server...");
    
    // Start HTTP server
    server.listen(PORT, () => {
      console.log(`✅ Server running on port ${PORT}`);
      console.log(`🌐 WebSocket server ready`);
      console.log(`📡 API available at http://localhost:${PORT}`);
    });

    // Check translation service configuration (NVIDIA LLM API)
    await preloadTranslationModel();
    console.log("✨ LinguaLink is fully operational!\n");

  } catch (error) {
    console.error("\n❌ Translation service not configured:", error);
    console.log("⚠️  Server is running but translations will not work");
    console.log("💡 Tip: set NVIDIA_API_KEY in backend/.env\n");
  }
}

// Start everything
startServer();