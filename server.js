
const express = require("express");
const http = require("http");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const PORT = process.env.PORT || 3000;

app.use(express.static("public"));

const rooms = new Map();

// GENERATE ROOM CODE
function generateRoomCode() {
    let code;

    do {
        code = Math.random().toString(36).substring(2, 8).toUpperCase();
    } while (rooms.has(code));

    return code;
}

// CREATE A NEW ROUND
function createRound() {
    // Generate 225 random grid numbers from 0 to 9
    const numbers = Array.from(
        { length: 225 },
        () => Math.floor(Math.random() * 10)
    );

    // Generate a random target between 1 and 99
    const target = Math.floor(Math.random() * 99) + 1;

    // CREATE A GUARANTEED VALID COMBINATION
    // Break the target into numbers from 1 to 9
    let remaining = target;
    const combination = [];

    while (remaining > 0) {
        const number = Math.floor(
            Math.random() * Math.min(9, remaining)
        ) + 1;

        combination.push(number);
        remaining -= number;
    }

    // Insert the combination into different grid cells
    const availableIndexes = Array.from(
        { length: 225 },
        (_, index) => index
    );

    // Shuffle grid indexes
    for (let i = availableIndexes.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));

        [availableIndexes[i], availableIndexes[j]] =
            [availableIndexes[j], availableIndexes[i]];
    }

    // Place the valid combination in the grid
    combination.forEach((number, index) => {
        numbers[availableIndexes[index]] = number;
    });

    return {
        numbers,
        target,
        timeLeft: 20,
        sums: {},
        roundOver: false
    };
}

// PUBLIC ROOM INFORMATION
function publicState(room) {
    return {
        code: room.code,

        players: room.players.map(player => ({
            id: player.id,
            name: player.name,
            ready: player.ready,
            score: player.score
        })),

        phase: room.phase,
        grid: room.round ? room.round.numbers : [],
        target: room.round ? room.round.target : null,
        timeLeft: room.round ? room.round.timeLeft : 20,
        winner: room.winner || null
    };
}

// SEND ROOM UPDATE
function broadcastRoom(room) {
    io.to(room.code).emit("roomUpdate", publicState(room));
}

// START GAME
function startGame(room) {
    if (room.players.length !== 2) return;
    if (!room.players.every(player => player.ready)) return;
    if (room.phase !== "lobby") return;

    room.phase = "playing";
    room.winner = null;

    startRound(room);
}

// START ROUND
function startRound(room) {
    if (room.timer) {
        clearInterval(room.timer);
        room.timer = null;
    }

    room.round = createRound();

    room.players.forEach(player => {
        room.round.sums[player.id] = 0;
        player.penaltyUntil = 0;
    });

    room.phase = "playing";

    io.to(room.code).emit("gameState", publicState(room));

    // Send each player their own sum
    room.players.forEach(player => {
        io.to(player.id).emit("sumUpdate", 0);
    });

    room.timer = setInterval(() => {
        if (room.phase !== "playing" || !room.round) {
            clearInterval(room.timer);
            room.timer = null;
            return;
        }

        room.round.timeLeft--;

        io.to(room.code).emit(
            "timerUpdate",
            room.round.timeLeft
        );

        if (room.round.timeLeft <= 0) {
            finishRound(room, null, "TIME UP!");
        }
    }, 1000);
}

// FINISH ROUND
function finishRound(room, winnerId, message) {
    if (!room.round || room.round.roundOver) return;

    room.round.roundOver = true;

    if (room.timer) {
        clearInterval(room.timer);
        room.timer = null;
    }

    let winner = null;

    if (winnerId) {
        winner = room.players.find(
            player => player.id === winnerId
        );

        if (winner) {
            winner.score++;
        }
    }

    const gameOver = room.players.some(
        player => player.score >= 10
    );

    if (gameOver) {
        room.phase = "finished";

        const matchWinner = room.players.find(
            player => player.score >= 10
        );

        room.winner = matchWinner ? matchWinner.name : null;
    } else {
        room.phase = "roundOver";
    }

    io.to(room.code).emit("roundResult", {
        message,
        winnerId,
        winner: winner ? winner.name : null,
        gameOver
    });

    io.to(room.code).emit(
        "gameState",
        publicState(room)
    );

    if (!gameOver) {
        room.nextRoundTimer = setTimeout(() => {
            room.nextRoundTimer = null;

            if (rooms.has(room.code) && room.phase === "roundOver") {
                startRound(room);
            }
        }, 1800);
    }
}

// SOCKET CONNECTION
io.on("connection", socket => {

    console.log("Player connected:", socket.id);

    // CREATE ROOM
    socket.on("createRoom", playerName => {
        const name = String(playerName || "").trim().slice(0, 15);

        if (!name) {
            socket.emit("roomError", "PLEASE ENTER YOUR NAME!");
            return;
        }

        const code = generateRoomCode();

        const room = {
            code,
            players: [{
                id: socket.id,
                name,
                ready: false,
                score: 0,
                penaltyUntil: 0
            }],
            phase: "lobby",
            round: null,
            timer: null,
            nextRoundTimer: null,
            winner: null
        };

        rooms.set(code, room);

        socket.join(code);
        socket.data.roomCode = code;

        socket.emit("roomCreated", {
            roomCode: code
        });

        broadcastRoom(room);

        console.log("Room created:", code);
    });

    // JOIN ROOM
    socket.on("joinRoom", data => {
        if (!data) return;

        const name = String(data.playerName || "").trim().slice(0, 15);
        const code = String(data.roomCode || "").trim().toUpperCase();

        if (!name) {
            socket.emit("roomError", "PLEASE ENTER YOUR NAME!");
            return;
        }

        const room = rooms.get(code);

        if (!room) {
            socket.emit("roomError", "ROOM NOT FOUND!");
            return;
        }

        if (room.players.length >= 2 || room.phase !== "lobby") {
            socket.emit("roomError", "ROOM IS NOT AVAILABLE!");
            return;
        }

        room.players.push({
            id: socket.id,
            name,
            ready: false,
            score: 0,
            penaltyUntil: 0
        });

        socket.join(code);
        socket.data.roomCode = code;

        socket.emit("joinedRoom", {
            roomCode: code
        });

        broadcastRoom(room);

        console.log(name, "joined room:", code);
    });

    // READY BUTTON
    socket.on("playerReady", data => {
        const code = typeof data === "string"
            ? data
            : data && data.roomCode;

        const room = rooms.get(String(code || "").toUpperCase());

        if (!room || room.phase !== "lobby") return;

        const player = room.players.find(
            player => player.id === socket.id
        );

        if (!player) return;

        player.ready = true;

        broadcastRoom(room);

        if (
            room.players.length === 2 &&
            room.players.every(player => player.ready)
        ) {
            startGame(room);
        }
    });

    // SELECT A NUMBER
    socket.on("selectCell", data => {
        if (!data) return;

        const code = String(data.roomCode || "").toUpperCase();
        const index = data.index;

        const room = rooms.get(code);

        if (!room || room.phase !== "playing" || !room.round) return;

        if (
            !Number.isInteger(index) ||
            index < 0 ||
            index >= 225
        ) {
            return;
        }

        const player = room.players.find(
            player => player.id === socket.id
        );

        if (!player) return;

        // CHECK PENALTY
        if (Date.now() < player.penaltyUntil) {
            socket.emit("selectionMessage", "WAIT! YOUR PENALTY IS ACTIVE!");
            return;
        }

        const number = room.round.numbers[index];

        // CHECK IF CELL IS ALREADY USED
        if (number === null || number === undefined) return;

        // REMOVE CELL FOR BOTH PLAYERS
        room.round.numbers[index] = null;

        io.to(room.code).emit("cellRemoved", {
            index
        });

        // ADD TO PLAYER'S RUNNING SUM
        room.round.sums[player.id] =
            (room.round.sums[player.id] || 0) + number;

        const currentSum = room.round.sums[player.id];

        // SEND CURRENT SUM ONLY TO THAT PLAYER
        socket.emit("sumUpdate", currentSum);

        console.log(
            player.name,
            "selected",
            number,
            "Current sum:",
            currentSum
        );

        // EXACT MATCH: PLAYER WINS
        if (currentSum === room.round.target) {
            finishRound(
                room,
                player.id,
                player.name + " REACHED THE TARGET!"
            );

            return;
        }

        // SUM EXCEEDS TARGET: PENALTY
        if (currentSum > room.round.target) {
            room.round.sums[player.id] = 0;
            player.penaltyUntil = Date.now() + 2000;

            socket.emit("sumUpdate", 0);

            socket.emit(
                "selectionMessage",
                "TOO MUCH! SUM RESET! WAIT 2 SECONDS!"
            );

            socket.emit("penaltyStarted");

            return;
        }

        // STILL BELOW TARGET
        socket.emit(
            "selectionMessage",
            "KEEP GOING! YOUR SUM IS " + currentSum
        );
    });

    // PLAY AGAIN
    socket.on("playAgain", () => {
        const room = rooms.get(socket.data.roomCode);

        if (!room || room.phase !== "finished") return;
        if (room.players.length !== 2) return;

        if (room.nextRoundTimer) {
            clearTimeout(room.nextRoundTimer);
            room.nextRoundTimer = null;
        }

        room.players.forEach(player => {
            player.score = 0;
            player.ready = false;
            player.penaltyUntil = 0;
        });

        room.phase = "lobby";
        room.round = null;
        room.winner = null;

        io.to(room.code).emit("playAgainRequested");

        broadcastRoom(room);
    });

    // DISCONNECT
    socket.on("disconnect", () => {
        console.log("Player disconnected:", socket.id);

        const code = socket.data.roomCode;
        if (!code) return;

        const room = rooms.get(code);
        if (!room) return;

        room.players = room.players.filter(
            player => player.id !== socket.id
        );

        if (room.timer) {
            clearInterval(room.timer);
            room.timer = null;
        }

        if (room.nextRoundTimer) {
            clearTimeout(room.nextRoundTimer);
            room.nextRoundTimer = null;
        }

        if (room.players.length === 0) {
            rooms.delete(code);
            return;
        }

        room.phase = "lobby";
        room.round = null;
        room.winner = null;

        room.players.forEach(player => {
            player.ready = false;
            player.score = 0;
            player.penaltyUntil = 0;
        });

        io.to(code).emit(
            "roomError",
            "YOUR OPPONENT DISCONNECTED!"
        );

        broadcastRoom(room);
    });
});

// START SERVER
server.listen(PORT, () => {
    console.log(`Number Battle running on port ${PORT}`);
});
