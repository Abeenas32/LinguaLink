"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const chat_service_1 = require("../services/chat.service");
const message_service_1 = require("../services/message.service");
const sendResponse_1 = require("../utils/sendResponse");
const auth_middleware_1 = require("../middleware/auth.middleware");
const chatRouter = (0, express_1.Router)();
// Protect all chat routes with authentication
chatRouter.use(auth_middleware_1.verifyToken);
// POST /chat/rooms
// Create a new chat room
// Body: { userIds: string[] }
chatRouter.get("/users/:userId/rooms", async (req, res) => {
    const userId = req.params.userId;
    ;
    try {
        const rooms = await chat_service_1.roomService.getUserRooms(userId);
        return (0, sendResponse_1.sendResponse)(res, {
            success: true,
            message: "Rooms fetched successfully",
            data: rooms,
            statusCode: 200
        });
    }
    catch (error) {
        console.error("Error fetching rooms:", error);
        return (0, sendResponse_1.sendResponse)(res, {
            success: false,
            message: "Failed to fetch rooms",
            statusCode: 500,
            error: error.message
        });
    }
});
chatRouter.post("/rooms", async (req, res) => {
    try {
        const { userIds } = req.body;
        const currentUserId = req.user?.userId;
        if (!userIds || !Array.isArray(userIds)) {
            return (0, sendResponse_1.sendResponse)(res, {
                success: false,
                message: "userIds array is required",
                statusCode: 400
            });
        }
        if (userIds.length === 0) {
            return (0, sendResponse_1.sendResponse)(res, {
                success: false,
                message: "At least one user ID is required",
                statusCode: 400
            });
        }
        // Add current user to the room if not already included
        const allUserIds = [...new Set([currentUserId, ...userIds])];
        const result = await chat_service_1.roomService.createRoom(allUserIds);
        console.log("Created room result:", result?.room);
        if (!result?.success || !result?.room) {
            return (0, sendResponse_1.sendResponse)(res, {
                success: false,
                message: "Failed to create room",
                statusCode: 400
            });
        }
        return (0, sendResponse_1.sendResponse)(res, {
            success: result?.success || false,
            message: result?.success
                ? "Room created successfully"
                : (result?.error || "Failed to create room"),
            data: result?.room,
            statusCode: result?.success ? 201 : 400
        });
    }
    catch (error) {
        console.error("Error creating room:", error);
        return (0, sendResponse_1.sendResponse)(res, {
            success: false,
            message: "Failed to create room",
            statusCode: 500,
            error: error.message
        });
    }
});
//   GET /chat/rooms
//  Get all rooms for the current user
chatRouter.get("/rooms", async (req, res) => {
    try {
        const currentUserId = req.user?.userId;
        if (!currentUserId) {
            return (0, sendResponse_1.sendResponse)(res, {
                success: false,
                message: "User not authenticated",
                statusCode: 401
            });
        }
        const result = await chat_service_1.roomService.getUserRooms(currentUserId);
        return (0, sendResponse_1.sendResponse)(res, {
            success: result.success,
            message: result.success
                ? "Rooms fetched successfully"
                : (result.error || "Failed to fetch rooms"),
            data: result.rooms,
            statusCode: result.success ? 200 : 400
        });
    }
    catch (error) {
        console.error("Error getting rooms:", error);
        return (0, sendResponse_1.sendResponse)(res, {
            success: false,
            message: "Failed to get rooms",
            statusCode: 500,
            error: error.message
        });
    }
});
// GET /chat/rooms/:roomId
// Get room details by ID
chatRouter.get("/rooms/:roomId", async (req, res) => {
    try {
        const { roomId } = req.params;
        const currentUserId = req.user?.userId;
        const result = await chat_service_1.roomService.getRoom(roomId);
        if (!result.success) {
            return (0, sendResponse_1.sendResponse)(res, {
                success: false,
                message: result.error || "Room not found",
                statusCode: 404
            });
        }
        // Verify user has access to this room
        const hasAccess = result.room?.users.some((user) => user.id === currentUserId);
        if (!hasAccess) {
            return (0, sendResponse_1.sendResponse)(res, {
                success: false,
                message: "You don't have access to this room",
                statusCode: 403
            });
        }
        return (0, sendResponse_1.sendResponse)(res, {
            success: true,
            message: "Room found",
            data: result.room,
            statusCode: 200
        });
    }
    catch (error) {
        console.error("Error getting room:", error);
        return (0, sendResponse_1.sendResponse)(res, {
            success: false,
            message: "Failed to get room",
            statusCode: 500,
            error: error.message
        });
    }
});
// GET /chat/rooms/:roomId/messages
// Get messages for a room
chatRouter.get("/rooms/:roomId/messages", async (req, res) => {
    try {
        const { roomId } = req.params;
        const currentUserId = req.user?.userId;
        // Verify user has access to this room
        const accessCheck = await chat_service_1.roomService.verifyUserAccess(currentUserId, roomId);
        if (!accessCheck.success || !accessCheck.hasAccess) {
            return (0, sendResponse_1.sendResponse)(res, {
                success: false,
                message: "You don't have access to this room",
                statusCode: 403
            });
        }
        //  Fetch messages - translations already stored!
        const result = await message_service_1.MessageService.getMessage(roomId, currentUserId);
        if (!result.success) {
            return (0, sendResponse_1.sendResponse)(res, {
                success: false,
                message: result.message || "Failed to fetch messages",
                statusCode: 200
            });
        }
        if (!result.data) {
            return (0, sendResponse_1.sendResponse)(res, {
                success: false,
                message: "no message found",
                data: [],
                statusCode: 200
            });
        }
        const finalMessage = result.data.map((msg) => {
            const isSender = msg.senderId === currentUserId;
            return {
                id: msg.id,
                senderId: msg.senderId,
                createdAt: msg.createdAt,
                text: isSender ? msg.text : (msg.translatedText || msg.text),
            };
        });
        return (0, sendResponse_1.sendResponse)(res, {
            success: true,
            message: "Messages fetched successfully",
            data: finalMessage,
            statusCode: 200
        });
    }
    catch (error) {
        console.error("Error getting messages:", error);
        return (0, sendResponse_1.sendResponse)(res, {
            success: false,
            message: "Failed to get messages",
            statusCode: 500,
            error: error.message
        });
    }
});
//   POST /chat/rooms/:roomId/messages
//  Send a message to a room (HTTP alternative to WebSocket)
//   Body: { text: string }
chatRouter.post("/rooms/:roomId/messages", async (req, res) => {
    try {
        const { roomId } = req.params;
        const { text } = req.body;
        const currentUserId = req.user?.userId;
        if (!text || typeof text !== "string") {
            return (0, sendResponse_1.sendResponse)(res, {
                success: false,
                message: "text is required and must be a string",
                statusCode: 400
            });
        }
        if (text.trim().length === 0) {
            return (0, sendResponse_1.sendResponse)(res, {
                success: false,
                message: "Message text cannot be empty",
                statusCode: 400
            });
        }
        // Verify user has access to this room
        const accessCheck = await chat_service_1.roomService.verifyUserAccess(currentUserId, roomId);
        if (!accessCheck.success || !accessCheck.hasAccess) {
            return (0, sendResponse_1.sendResponse)(res, {
                success: false,
                message: "You don't have access to this room",
                statusCode: 403
            });
        }
        const result = await message_service_1.MessageService.createMessage(roomId, currentUserId, text);
        return (0, sendResponse_1.sendResponse)(res, {
            success: Boolean(result.success),
            message: result.message || "Failed to send message",
            data: result.data,
            statusCode: result.success ? 201 : 400
        });
    }
    catch (error) {
        console.error("Error sending message:", error);
        return (0, sendResponse_1.sendResponse)(res, {
            success: false,
            message: "Failed to send message",
            statusCode: 500,
            error: error.message
        });
    }
});
exports.default = chatRouter;
