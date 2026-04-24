const express = require("express")
const http = require("http")
const { Server } = require("socket.io")
const cors = require("cors")
require("dotenv").config();
// const connectDB = require("./db")
// connectDB()
const app = express();

app.use(cors());
app.use(express.json());

app.get("/", (req, res) => {
    res.status(200).json({
        message: "Server is running 🚀"
    });
});

const server = http.createServer(app);

const io = new Server(server, {
    cors: {
        origin: "https://multic.netlify.app",
        methods: ["GET", "POST"],
        credentials: true
    }
});

const defaultNames = [
    "PixelNinja", "CodeWizard", "SneakyKnight", "SilentPanda", "TurboTaco",
    "GhostPlayer", "ShadowTiger", "FunkyFrog", "ZapMaster", "CyberFalcon",
    "LaserLlama", "QuantumKoala", "RocketRaven", "EchoPenguin", "MysticMole"
];

function getUniqueDefaultName(room = {}, usedNames = []) {
    const taken = [room.creatorName, room.joinerName, ...usedNames].filter(Boolean);
    const available = defaultNames.filter(name => !taken.includes(name));
    return available[Math.floor(Math.random() * available.length)] || "Player";
}

io.use((socket, next) => {
    const req = socket.request;
    const rawIP = req.headers["x-forwarded-for"] || req.socket.remoteAddress;
    const ip = rawIP === '::1' ? '127.0.0.1' : rawIP;
    next();
});
const rooms = {};
io.on("connection", (socket) => {
    const ip = socket.request.userIp;
    console.log("connection from ip:", ip)
    console.log(`User Connected : ${socket.id}`)

    socket.on("create-room", ({ roomCode, symbol, userName, creatorGL }) => {
        if (!roomCode) {
            socket.emit("invalid-room", "Invalid Room Code!");
            return
        }

        if (!rooms[roomCode]) {
            const assignedName = userName?.trim() || getUniqueDefaultName();
            rooms[roomCode] = {
                roomCode: roomCode,
                players: [socket.id],
                createdAt: Date.now,
                board: Array(9).fill(""),
                turn: "X",
                creator: {
                    Ip: ip,
                    GL: creatorGL,
                    Symbol: symbol,
                    Name: assignedName,
                    SocID: socket.id,
                    Wins: 0, Loose: 0,
                },
                joiner: {
                    Ip: "",
                    GL: {},
                    Symbol: "",
                    Name: "",
                    SocID: "",
                    Wins: 0, Loose: 0,
                },
            };

            socket.join(roomCode);
            setupGameHandlers(socket, roomCode);
            socket.emit("room-created", rooms[roomCode])
        } else {
            socket.emit("room-error", "Room already exists")
        }
    });

    socket.on("join-room", ({ roomCode, oppUserName, joinerGL }) => {
        const room = rooms[roomCode]
        if (!room) {
            socket.emit("room-not-found");
            return;
        }
        if (room.players.includes(socket.id)) {
            socket.emit("room-joined", room)
            return;
        }
        if (room.players.length >= 2) {
            socket.emit("room-full")
            return;
        }
        const assignOppName = oppUserName?.trim() || getUniqueDefaultName();
        room.players.push(socket.id)
        room.joiner.IP = ip
        room.joiner.GL = joinerGL
        room.joiner.Symbol = room.creator.symbol === "X" ? "O" : "X"
        room.joiner.Name = assignOppName
        room.joiner.SocID = socket.id
        room.joiner.wins = 0
        room.joiner.loose = 0

        socket.join(roomCode);
        setupGameHandlers(socket, roomCode)
        io.to(roomCode).emit("room-joined", room)
    })

    socket.on("request-state", (roomCode) => {
        if (rooms[roomCode]) {
            socket.emit("room-update", rooms[roomCode]);
        } else {
            socket.emit("room-not-found");
        }
    });

    socket.on("play-again", (roomCode) => {
        const room = rooms[roomCode];
        if (!room) return;
        const lastWinner = room.winner
        room.board = Array(9).fill("");
        room.winner = null
        room.turn = lastWinner === "X" || lastWinner === "O" ? lastWinner : "X"
        io.to(roomCode).emit("room-update", room)
    })

    const winningCombos = [
        [0, 1, 2], [0, 3, 6],
        [0, 4, 8], [1, 4, 7],
        [2, 4, 6], [2, 5, 8],
        [3, 4, 5], [6, 7, 8]
    ]
    const checkWinner = (board) => {
        for (const [a, b, c] of winningCombos) {
            if (board[a] && board[a] === board[b] && board[a] === board[c]) {
                return board[a]
            }
        }
        return null
    }
    const isBoardFull = (board) => board.every(cell => cell !== "")

    function setupGameHandlers(socket, roomCode) {
        socket.on("make-move", ({ index }) => {
            const room = rooms[roomCode];

            if (!room || room.winner || room.board[index]) return;

            const playerIndex = room.players.indexOf(socket.id);
            const creatorSymbol = room.creatorSymbol || "X";
            const currentSymbol = playerIndex === 0 ? creatorSymbol : (creatorSymbol === "X" ? "O" : "X");

            if (room.turn !== currentSymbol) return;

            room.board[index] = currentSymbol;
            room.turn = currentSymbol === "X" ? "O" : "X"
            io.to(roomCode).emit("room-update", room)

            const winner = checkWinner(room.board);
            if (winner) {
                room.winner = winner
                console.log("winner", winner)
                console.log("room", room)
                const winnerName = winner === room?.creator?.Symbol ? room?.creator?.Name : room?.joiner?.Name
                setTimeout(() => {
                    io.to(roomCode).emit("game-over", { winner, winnerName })
                }, 300)
            } else if (isBoardFull(room.board)) {
                setTimeout(() => {
                    io.to(roomCode).emit("game-over", { winner: "draw" })
                }, 300)
            }
        });

        socket.on("disconnect", () => {
            const room = rooms[roomCode];
            if (room) {
                room.players = room.players.filter(id => id !== socket.id);
                if (room.players.length === 0) {
                    delete rooms[roomCode];
                } else {
                    io.to(roomCode).emit("opponent-left");
                }
            }
        });
    }
})

server.listen(5000, () => {
    console.log("Server listening on port 5000");
});
