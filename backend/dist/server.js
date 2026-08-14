"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = __importDefault(require("express"));
const cors_1 = __importDefault(require("cors"));
const helmet_1 = __importDefault(require("helmet"));
const morgan_1 = __importDefault(require("morgan"));
require("dotenv/config");
const user_route_1 = __importDefault(require("./route/user.route"));
const auth_route_1 = __importDefault(require("./route/auth.route"));
const chat_route_1 = __importDefault(require("./route/chat.route"));
const sendResponse_1 = require("./utils/sendResponse");
const cookie_parser_1 = __importDefault(require("cookie-parser"));
const translation_service_1 = require("./services/translation.service");
const app = (0, express_1.default)();
// CORS
app.use((0, cors_1.default)({
    origin: process.env.CLIENT_URL || "http://localhost:8080",
    credentials: true,
}));
app.use((0, cookie_parser_1.default)());
app.use(express_1.default.json());
app.use(express_1.default.urlencoded({ extended: true }));
app.use((0, helmet_1.default)());
app.use((0, morgan_1.default)("dev"));
// Root endpoint
app.get("/", (req, res) => {
    return (0, sendResponse_1.sendResponse)(res, {
        success: true,
        message: "LinguaLink API is running",
    });
});
// Health check endpoint
app.get("/health", (req, res) => {
    const translationReady = (0, translation_service_1.isTranslationReady)();
    return (0, sendResponse_1.sendResponse)(res, {
        success: true,
        message: translationReady
            ? "All systems operational"
            : "Server running, translation model loading...",
        data: {
            server: "running",
            translation: translationReady ? "ready" : "loading",
            timestamp: new Date().toISOString()
        }
    });
});
// Routes
app.use("/users", user_route_1.default);
app.use("/auth", auth_route_1.default);
app.use("/chat", chat_route_1.default);
// Global Error Handler
app.use((err, req, res, next) => {
    console.error("Global Error:", err);
    return (0, sendResponse_1.sendResponse)(res, {
        success: false,
        message: err?.message || "Something went wrong",
        statusCode: err?.statusCode || 500,
        error: err,
    });
});
exports.default = app;
