"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.createUser = void 0;
const bcrypt_1 = __importDefault(require("bcrypt"));
const prisma_1 = require("../utils/prisma");
const sanitize_html_1 = __importDefault(require("sanitize-html"));
const createUser = async (input) => {
    try {
        const firstName = (0, sanitize_html_1.default)(input.firstName);
        const lastName = (0, sanitize_html_1.default)(input.lastName);
        const email = (0, sanitize_html_1.default)(input.email);
        const language = (0, sanitize_html_1.default)(input.language);
        const hasedPassword = await bcrypt_1.default.hash(input.password, 12);
        const existingUser = await prisma_1.prisma.user.findUnique({
            where: {
                email: email,
            }
        });
        if (existingUser) {
            throw new Error("User with this email already exists");
        }
        const user = await prisma_1.prisma.user.create({
            data: {
                firstName,
                lastName,
                language,
                email,
                password: hasedPassword,
                username: email.split("@")[0],
            },
        });
        const { password, ...safeUser } = user;
        return safeUser;
    }
    catch (error) {
        throw new Error(error.message);
    }
};
exports.createUser = createUser;
