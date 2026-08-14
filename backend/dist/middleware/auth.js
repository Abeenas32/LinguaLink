"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.authenticate = void 0;
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const sendResponse_1 = require("../utils/sendResponse");
const authenticate = async (req, res, next) => {
    try {
        const authHeader = req.headers?.authorization;
        if (!authHeader || !authHeader.startsWith('Bearer ')) {
            (0, sendResponse_1.sendResponse)(res, {
                success: false,
                message: "Access denied, no token provided",
                statusCode: 401
            });
            return;
        }
        const token = authHeader?.split(' ')[1];
        const decoded = jsonwebtoken_1.default.verify(token, process.env.ACCESS_TOKEN_SECRET);
        req.user = decoded;
        next();
    }
    catch (error) {
        (0, sendResponse_1.sendResponse)(res, {
            success: false,
            message: error.message,
            statusCode: 401,
        });
    }
};
exports.authenticate = authenticate;
