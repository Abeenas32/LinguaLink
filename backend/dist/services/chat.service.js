"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.roomService = void 0;
const prisma_1 = require("../utils/prisma");
exports.roomService = {
    async createRoom(userIds) {
        try {
            // Sort and normalize user IDs for comparison
            const normalizedUserIds = [...new Set(userIds)].sort();
            // Find all rooms that contain all the requested users
            const candidateRooms = await prisma_1.prisma.chatRoom.findMany({
                where: {
                    AND: normalizedUserIds.map((id) => ({ users: { some: { id } } })),
                },
                include: { users: true, messages: true },
            });
            // Check if any room has exactly the same set of users
            for (const room of candidateRooms) {
                const roomUserIds = room.users.map((u) => u.id).sort();
                // Check if room has exactly the same users (same count and same IDs)
                if (roomUserIds.length === normalizedUserIds.length &&
                    roomUserIds.every((id, index) => id === normalizedUserIds[index])) {
                    console.log("Room already exists with same users", room.id);
                    return { success: true, room };
                }
            }
            // No existing room found, create a new one
            const newRoom = await prisma_1.prisma.chatRoom.create({
                data: {
                    users: {
                        connect: normalizedUserIds.map(id => ({ id })),
                    },
                },
                include: { users: true, messages: true },
            });
            console.log("Created new room", newRoom.id);
            return { success: true, room: newRoom };
        }
        catch (error) {
            console.error("Error creating room:", error);
            return { success: false, error: error.message };
        }
    },
    async getRoom(roomId) {
        try {
            const room = await prisma_1.prisma.chatRoom.findUnique({
                where: { id: roomId },
                include: { users: true, messages: true },
            });
            if (!room) {
                return { success: false, error: "Room not found" };
            }
            return { success: true, room };
        }
        catch (error) {
            console.error("Error in getRoom:", error);
            return { success: false, error: error.message };
        }
    },
    async verifyUserAccess(userId, roomId) {
        try {
            console.log("🔍 Verifying access:");
            console.log("userId:", userId);
            console.log("roomId:", roomId);
            const room = await prisma_1.prisma.chatRoom.findFirst({
                where: {
                    id: roomId,
                    users: {
                        some: { id: userId },
                    },
                },
            });
            console.log("Found room:", room);
            return { success: true, hasAccess: !!room };
        }
        catch (error) {
            console.error("❌ Error in verifyUserAccess:", error);
            return {
                success: false,
                error: error.message,
                hasAccess: false,
            };
        }
    },
    async getUserRooms(userId) {
        try {
            const rooms = await prisma_1.prisma.chatRoom.findMany({
                where: {
                    users: {
                        some: { id: userId },
                    },
                },
                include: {
                    users: {
                        select: {
                            id: true,
                            username: true,
                            firstName: true,
                            lastName: true,
                        },
                    },
                    messages: {
                        orderBy: { createdAt: "desc" },
                        take: 1,
                    },
                },
                orderBy: { updatedAt: "desc" },
            });
            return { success: true, rooms };
        }
        catch (error) {
            console.error("Errror in getting user rooms", error.messages);
            return { success: false, error: error.message };
        }
    },
};
