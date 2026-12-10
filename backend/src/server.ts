import express, { Application, Request, Response, NextFunction } from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import "dotenv/config";
import userRouter from "./route/user.route";
import authRouter from "./route/auth.route";
import chatRouter from "./route/chat.route";
import { sendResponse } from "./utils/sendResponse";
import cookieParser from "cookie-parser";
import { isTranslationReady } from "./services/translation.service";

const app: Application = express();

// CORS
app.use(cors({
  origin: process.env.CLIENT_URL || "http://localhost:8080",
  credentials: true,
}));

app.use(cookieParser());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(helmet());
app.use(morgan("dev"));

// Root endpoint
app.get("/", (req: Request, res: Response) => {
  return sendResponse(res, {
    success: true,
    message: "LinguaLink API is running",
  });
});

// Health check endpoint
app.get("/health", (req: Request, res: Response) => {
  const translationReady = isTranslationReady();
  
  return sendResponse(res, {
    success: true,
    message: translationReady 
      ? "All systems operational" 
      : "Server running, translation not configured (NVIDIA_API_KEY missing)",
    data: {
      server: "running",
      translation: translationReady ? "ready" : "not_configured",
      timestamp: new Date().toISOString()
    }
  });
});

// Routes
app.use("/users", userRouter);
app.use("/auth", authRouter);
app.use("/chat", chatRouter);

// Global Error Handler
app.use((err: any, req: Request, res: Response, next: NextFunction) => {
  console.error("Global Error:", err);

  return sendResponse(res, {
    success: false,
    message: err?.message || "Something went wrong",
    statusCode: err?.statusCode || 500,
    error: err,
  });
});

export default app;