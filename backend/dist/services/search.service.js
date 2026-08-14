"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.findUser = void 0;
const prisma_1 = require("../utils/prisma");
const findUser = async (userName) => {
    try {
        if (userName.trim() === "") {
            throw new Error("Please provide the userName");
        }
        const user = await prisma_1.prisma.user.findMany({
            where: {
                username: {
                    contains: userName,
                    mode: "insensitive",
                },
            },
            select: { username: true, id: true },
            take: 4,
        });
        console.log(user);
        return user;
    }
    catch (error) {
        console.log("errr is", error.message);
        throw new Error(error.message);
    }
};
exports.findUser = findUser;
