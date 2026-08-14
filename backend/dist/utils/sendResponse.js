"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.sendResponse = void 0;
const sendResponse = (res, data) => {
    const statusCode = data.statusCode || (data.success ? 200 : 400);
    const response = {
        success: data.success,
        message: data.message,
    };
    if (data.data !== undefined) {
        response.data = data.data;
    }
    if (data.count !== undefined) {
        response.count = data.count;
    }
    if (data.error !== undefined) {
        response.error = data.error;
    }
    return res.status(statusCode).json(response);
};
exports.sendResponse = sendResponse;
