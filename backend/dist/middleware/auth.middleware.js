"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.optionalAuth = exports.verifyToken = void 0;
const sendResponse_1 = require("../utils/sendResponse");
const jwt_1 = require("../utils/jwt");
// Middleware to verify JWT token from Authorization header or cookies
const verifyToken = (req, res, next) => {
    try {
        // Get token from Authorization header (Bearer token) or cookies
        const authHeader = req.headers.authorization;
        const token = authHeader?.startsWith("Bearer ")
            ? authHeader.substring(7)
            : req.cookies?.accessToken;
        if (!token) {
            return (0, sendResponse_1.sendResponse)(res, {
                success: false,
                message: "Access token is required. Please login first.",
                statusCode: 401
            });
        }
        // Verify token using your existing utility function
        const decoded = (0, jwt_1.verifyToken)(token);
        if (!decoded || !decoded.userId) {
            return (0, sendResponse_1.sendResponse)(res, {
                success: false,
                message: "Invalid or expired token. Please login again.",
                statusCode: 401
            });
        }
        // Attach user info to request object
        req.user = {
            userId: decoded.userId,
            email: decoded.email,
            iat: decoded.iat,
            exp: decoded.exp
        };
        // Continue to next middleware/route handler
        next();
    }
    catch (error) {
        console.error("Token verification error:", error);
        return (0, sendResponse_1.sendResponse)(res, {
            success: false,
            message: "Authentication failed",
            statusCode: 401,
            error: process.env.NODE_ENV === "development" ? error.message : undefined
        });
    }
};
exports.verifyToken = verifyToken;
//  Optional auth middleware - doesn't fail if token is missing
//   Useful for routes that can work with or without authentication
const optionalAuth = (req, res, next) => {
    try {
        const authHeader = req.headers.authorization;
        const token = authHeader?.startsWith("Bearer ")
            ? authHeader.substring(7)
            : req.cookies?.accessToken;
        if (token) {
            const decoded = (0, jwt_1.verifyToken)(token);
            if (decoded && decoded.userId) {
                req.user = {
                    userId: decoded.userId,
                    email: decoded.email,
                    iat: decoded.iat,
                    exp: decoded.exp
                };
            }
        }
        next();
    }
    catch (error) {
        // Continue even if there's an error
        next();
    }
};
exports.optionalAuth = optionalAuth;
