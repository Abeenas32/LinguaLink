"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.initWebSocket = initWebSocket;
const ws_1 = __importStar(require("ws"));
const chat_service_1 = require("../services/chat.service");
const jwt_1 = require("../utils/jwt");
const prisma_1 = require("../utils/prisma");
const translation_service_1 = require("../services/translation.service");
function initWebSocket(server) {
    const wss = new ws_1.WebSocketServer({
        server,
        path: "/chat",
    });
    console.log("🔌 WebSocket server initialized at /chat");
    // Heartbeat to detect dead connections
    const heartbeat = setInterval(() => {
        wss.clients.forEach((ws) => {
            const extWs = ws;
            if (extWs.isAlive === false) {
                console.log("💀 Terminating dead connection");
                return extWs.terminate();
            }
            extWs.isAlive = false;
            extWs.ping();
        });
    }, 30000);
    wss.on("close", () => {
        clearInterval(heartbeat);
    });
    wss.on("connection", async (socket, req) => {
        socket.isAlive = true;
        socket.on("pong", () => {
            socket.isAlive = true;
        });
        console.log("🔗 New WebSocket connection attempt");
        try {
            const url = new URL(req.url, `http://${req.headers.host}`);
            const token = url.searchParams.get("token");
            if (!token) {
                socket.send(JSON.stringify({
                    type: "error",
                    message: "Unauthorized: Missing token",
                    code: "AUTH_MISSING_TOKEN"
                }));
                return socket.close(4001, "Unauthorized");
            }
            // Verify JWT
            const decoded = (0, jwt_1.verifyToken)(token);
            if (!decoded || !decoded.userId) {
                socket.send(JSON.stringify({
                    type: "error",
                    message: "Invalid or expired token",
                    code: "AUTH_INVALID_TOKEN"
                }));
                return socket.close(4001, "Unauthorized");
            }
            socket.userId = decoded.userId;
            // Get user's language from database
            const user = await prisma_1.prisma.user.findUnique({
                where: { id: decoded.userId },
                select: { language: true, username: true }
            });
            socket.userLang = user?.language || "en";
            console.log(`✅ User authenticated: ${user?.username} (${decoded.userId}) | Language: ${socket.userLang}`);
            // Send connection success
            socket.send(JSON.stringify({
                type: "connected",
                message: "Successfully connected to LinguaLink",
                userId: decoded.userId,
                language: socket.userLang
            }));
        }
        catch (error) {
            console.error("❌ Connection error:", error);
            socket.send(JSON.stringify({
                type: "error",
                message: error.message,
                code: "CONNECTION_ERROR"
            }));
            return socket.close(4000, "Connection error");
        }
        // Handle incoming messages
        socket.on("message", async (raw) => {
            try {
                const msg = JSON.parse(raw.toString());
                const userId = socket.userId;
                if (!userId) {
                    return socket.send(JSON.stringify({
                        type: "error",
                        message: "Unauthorized",
                        code: "AUTH_REQUIRED"
                    }));
                }
                console.log(`📨 Message from ${userId}:`, msg.type);
                // JOIN ROOM 
                if (msg.type === "join-room") {
                    if (!msg.roomId) {
                        return socket.send(JSON.stringify({
                            type: "error",
                            message: "roomId is required",
                            code: "MISSING_ROOM_ID"
                        }));
                    }
                    // Verify user has access to this room
                    try {
                        const accessCheck = await chat_service_1.roomService.verifyUserAccess(userId, msg.roomId);
                        if (!accessCheck.success || !accessCheck.hasAccess) {
                            console.log(`❌ Access denied for user ${userId} to room ${msg.roomId}`);
                            return socket.send(JSON.stringify({
                                type: "error",
                                message: "You don't have access to this room",
                                code: "ACCESS_DENIED"
                            }));
                        }
                    }
                    catch (error) {
                        console.error("Error verifying access:", error);
                        return socket.send(JSON.stringify({
                            type: "error",
                            message: "Failed to verify access",
                            code: "ACCESS_CHECK_ERROR",
                            details: error.message
                        }));
                    }
                    // Get room details
                    const roomResult = await chat_service_1.roomService.getRoom(msg.roomId);
                    if (!roomResult.success) {
                        return socket.send(JSON.stringify({
                            type: "error",
                            message: roomResult.error || "Room not found",
                            code: "ROOM_NOT_FOUND"
                        }));
                    }
                    socket.roomId = msg.roomId;
                    console.log(`✅ User ${userId} joined room ${msg.roomId}`);
                    return socket.send(JSON.stringify({
                        type: "joined-room",
                        roomId: msg.roomId,
                        room: roomResult.room
                    }));
                }
                // SEND MESSAGE
                if (msg.type === "send-message") {
                    try {
                        // Validation
                        if (!msg.text || !msg.roomId) {
                            return socket.send(JSON.stringify({
                                type: "error",
                                message: "text and roomId are required",
                                code: "MISSING_FIELDS"
                            }));
                        }
                        // Verify user access
                        const accessCheck = await chat_service_1.roomService.verifyUserAccess(userId, msg.roomId);
                        if (!accessCheck.success || !accessCheck.hasAccess) {
                            return socket.send(JSON.stringify({
                                type: "error",
                                message: "You are not a member of this room",
                                code: "NOT_ROOM_MEMBER"
                            }));
                        }
                        // Get room with users and their languages
                        const room = await prisma_1.prisma.chatRoom.findUnique({
                            where: { id: msg.roomId },
                            include: {
                                users: {
                                    select: {
                                        id: true,
                                        language: true,
                                        username: true,
                                    }
                                }
                            }
                        });
                        if (!room) {
                            return socket.send(JSON.stringify({
                                type: "error",
                                message: "Room not found",
                                code: "ROOM_NOT_FOUND"
                            }));
                        }
                        // Get sender's language
                        const sender = room.users.find((u) => u.id === userId);
                        const senderLang = sender?.language || "en";
                        console.log(`📤 Sender: ${sender?.username} (${senderLang})`);
                        // Get all receivers (everyone except sender)
                        const receivers = room.users.filter((u) => u.id !== userId);
                        if (receivers.length === 0) {
                            return socket.send(JSON.stringify({
                                type: "error",
                                message: "No receivers in room",
                                code: "NO_RECEIVERS"
                            }));
                        }
                        console.log(`💬 Processing message for ${receivers.length} receiver(s)`);
                        // Store original message immediately
                        const savedMessage = await prisma_1.prisma.message.create({
                            data: {
                                roomId: msg.roomId,
                                senderId: userId,
                                text: msg.text.trim(), // Store original text
                            },
                            include: {
                                sender: {
                                    select: {
                                        id: true,
                                        username: true,
                                        firstName: true,
                                        lastName: true,
                                    },
                                },
                            },
                        });
                        // Send message back to sender immediately (with original text, no translation)
                        socket.send(JSON.stringify({
                            type: "message-sent",
                            message: {
                                ...savedMessage,
                                text: msg.text.trim(), // Original text
                                translatedText: undefined, // No translation for sender
                                roomId: msg.roomId,
                            },
                            roomId: msg.roomId,
                        }));
                        // Translate in parallel for all receivers INSTANTLY
                        const translationPromises = receivers.map(async (receiver) => {
                            try {
                                const receiverLang = receiver.language || "en";
                                console.log(`📥 Translating for: ${receiver.username} (${receiverLang})`);
                                // ✅ TRANSLATE MESSAGE INSTANTLY IN PARALLEL
                                const translation = await (0, translation_service_1.translateText)(msg.text.trim(), senderLang, receiverLang);
                                if (!translation.success) {
                                    console.warn(`⚠️ Translation failed for ${receiver.username}: ${translation.error}`);
                                }
                                else {
                                    console.log(`✅ Translated: "${msg.text}" → "${translation.translatedText}"`);
                                }
                                // Store i.e. update translated message in DB PARALLELY (with translatedText field)
                                const translatedMessage = await prisma_1.prisma.message.update({
                                    where: { id: savedMessage.id },
                                    data: {
                                        translatedText: translation.success
                                            ? translation.translatedText
                                            : null,
                                    },
                                    include: {
                                        sender: {
                                            select: {
                                                id: true,
                                                username: true,
                                                firstName: true,
                                                lastName: true,
                                            },
                                        },
                                    },
                                });
                                // BROADCAST TO RECEIVER IMMEDIATELY with translated text
                                let sentViaWebSocket = false;
                                wss.clients.forEach((client) => {
                                    const extClient = client;
                                    console.log("📡 Checking client:", {
                                        clientUserId: extClient.userId,
                                        receiverId: receiver.id,
                                        clientRoomId: extClient.roomId,
                                        messageRoomId: msg.roomId,
                                        readyState: extClient.readyState,
                                    });
                                    if (extClient.userId === receiver.id &&
                                        extClient.readyState === ws_1.default.OPEN) {
                                        extClient.send(JSON.stringify({
                                            type: "new-message",
                                            message: {
                                                ...translatedMessage,
                                                text: msg.text.trim(),
                                                translatedText: translation.success
                                                    ? translation.translatedText
                                                    : undefined,
                                                roomId: msg.roomId,
                                            },
                                            translationSuccess: translation.success,
                                            translationError: translation.error,
                                        }));
                                        sentViaWebSocket = true;
                                        console.log(`🚀 Sent translated message to ${receiver.username} (ONLINE)`);
                                    }
                                });
                                if (sentViaWebSocket) {
                                    console.log(`✅ Sent translated message to ${receiver.username} (online)`);
                                }
                                else {
                                    console.log(`📥 Stored translated message for ${receiver.username} (offline)`);
                                }
                                return { success: true, receiverId: receiver.id };
                            }
                            catch (error) {
                                console.error(`❌ Failed for ${receiver.username}:`, error.message);
                                return { success: false, receiverId: receiver.id, error: error.message };
                            }
                        });
                        // Wait for all translations to complete in parallel
                        const results = await Promise.all(translationPromises);
                        const successCount = results.filter(r => r.success).length;
                        const failCount = results.filter(r => !r.success).length;
                        // Update room timestamp after all translations are stored
                        await prisma_1.prisma.chatRoom.update({
                            where: { id: msg.roomId },
                            data: { updatedAt: new Date() },
                        });
                        console.log(`📊 Message delivery: ${successCount} success, ${failCount} failed`);
                        return;
                    }
                    catch (error) {
                        console.error("❌ Send message error:", error);
                        return socket.send(JSON.stringify({
                            type: "error",
                            message: "Failed to send message",
                            code: "SEND_MESSAGE_ERROR",
                            details: error.message,
                        }));
                    }
                }
                if (msg.type === "typing") {
                    if (!msg.roomId)
                        return;
                    wss.clients.forEach((client) => {
                        const extClient = client;
                        if (extClient.roomId === msg.roomId &&
                            extClient.userId !== userId &&
                            extClient.readyState === ws_1.default.OPEN) {
                            extClient.send(JSON.stringify({
                                type: "user-typing",
                                userId: userId,
                                roomId: msg.roomId
                            }));
                        }
                    });
                    return;
                }
                if (msg.type === "stop-typing") {
                    if (!msg.roomId)
                        return;
                    wss.clients.forEach((client) => {
                        const extClient = client;
                        if (extClient.roomId === msg.roomId &&
                            extClient.userId !== userId &&
                            extClient.readyState === ws_1.default.OPEN) {
                            extClient.send(JSON.stringify({
                                type: "user-stop-typing",
                                userId: userId,
                                roomId: msg.roomId
                            }));
                        }
                    });
                    return;
                }
                if (msg.type === "leave-room") {
                    const leftRoomId = socket.roomId;
                    socket.roomId = undefined;
                    console.log(`👋 User ${userId} left room ${leftRoomId}`);
                    return socket.send(JSON.stringify({
                        type: "left-room",
                        roomId: leftRoomId
                    }));
                }
                if (msg.type === "ping") {
                    return socket.send(JSON.stringify({
                        type: "pong",
                        timestamp: Date.now()
                    }));
                }
                console.warn(`Unknown message type: ${msg.type}`);
                return socket.send(JSON.stringify({
                    type: "error",
                    message: `Unknown message type: ${msg.type}`,
                    code: "UNKNOWN_TYPE"
                }));
            }
            catch (error) {
                console.error(" Message processing error:", error);
                socket.send(JSON.stringify({
                    type: "error",
                    message: "Failed to process message",
                    code: "PROCESSING_ERROR",
                    details: error.message
                }));
            }
        });
        // Handle connection close
        socket.on("close", (code, reason) => {
            console.log(`🔌 Disconnected - User: ${socket.userId}, Code: ${code}`);
            // Notify others if user was in a room
            if (socket.roomId) {
                wss.clients.forEach((client) => {
                    const extClient = client;
                    if (extClient.roomId === socket.roomId &&
                        extClient.userId !== socket.userId &&
                        extClient.readyState === ws_1.default.OPEN) {
                        extClient.send(JSON.stringify({
                            type: "user-left",
                            userId: socket.userId,
                            roomId: socket.roomId
                        }));
                    }
                });
            }
        });
        socket.on("error", (error) => {
            console.error("WebSocket error:", error);
        });
    });
    console.log("WebSocket server ready with HuggingFace translation");
}
