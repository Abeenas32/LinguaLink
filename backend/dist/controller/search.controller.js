"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getUsers = void 0;
const search_service_1 = require("../services/search.service");
const sendResponse_1 = require("../utils/sendResponse");
const getUsers = async (req, res) => {
    try {
        const userName = req.query.q || "";
        if (!userName.trim()) {
            return (0, sendResponse_1.sendResponse)(res, {
                success: false,
                message: "Please provide the userName",
                statusCode: 400,
            });
        }
        const users = await (0, search_service_1.findUser)(userName);
        if (!users || users.length === 0) {
            return (0, sendResponse_1.sendResponse)(res, {
                success: false,
                message: "No users found",
                statusCode: 404,
            });
        }
        return (0, sendResponse_1.sendResponse)(res, {
            success: true,
            message: "Users found",
            data: users,
            statusCode: 200,
        });
    }
    catch (error) {
        console.error(error);
        return (0, sendResponse_1.sendResponse)(res, {
            success: false,
            message: error.message || "Internal server error",
            statusCode: 500,
        });
    }
};
exports.getUsers = getUsers;
