"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const http_1 = __importDefault(require("http"));
const server_1 = __importDefault(require("./server"));
const dotenv_1 = __importDefault(require("dotenv"));
const websocket_1 = require("./websocket");
const translation_service_1 = require("./services/translation.service");
dotenv_1.default.config();
const server = http_1.default.createServer(server_1.default);
(0, websocket_1.initWebSocket)(server);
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
        // Pre-load translation model in background
        console.log("\n📦 Initializing translation service...");
        console.log("⏳ First-time setup: Downloading translation model (~300MB)");
        console.log("⏳ This will take 2-5 minutes, please wait...\n");
        await (0, translation_service_1.preloadTranslationModel)();
        console.log("\n🎉 Translation model ready!");
        console.log("✨ LinguaLink is fully operational!");
        console.log("⚡ All translations will now be instant!\n");
    }
    catch (error) {
        console.error("\n❌ Failed to load translation model:", error);
        console.log("⚠️  Server is running but translations may not work");
        console.log("💡 Tip: Check your RAM (need at least 512MB available)\n");
    }
}
// Start everything
startServer();
