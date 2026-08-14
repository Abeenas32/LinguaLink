"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.registerUser = void 0;
const user_serviecs_1 = require("../services/user.serviecs");
const sendResponse_1 = require("../utils/sendResponse");
const jwt_1 = require("../utils/jwt");
const registerUser = async (req, res) => {
    try {
        const user = await (0, user_serviecs_1.createUser)(req.body);
        const token = (0, jwt_1.generateToken)(user.id, user.email);
        res.cookie("access_token", token, {
            httpOnly: true,
            secure: process.env.NODE_ENV === "production",
            sameSite: "lax",
            maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
        });
        return (0, sendResponse_1.sendResponse)(res, {
            success: true,
            message: "User registered successfully",
            data: user,
            statusCode: 200,
        });
    }
    catch (error) {
        return (0, sendResponse_1.sendResponse)(res, {
            success: false,
            message: error.message,
            error: error.message,
            statusCode: 400,
        });
    }
};
exports.registerUser = registerUser;
