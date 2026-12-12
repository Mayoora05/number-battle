
const socket = io();

let currentRoomCode = "";
let hasPressedReady = false;
let penaltyActive = false;
let penaltyTimeout = null;
let currentGameState = null;

// SCREENS
const menuScreen = document.getElementById("menuScreen");
const lobbyScreen = document.getElementById("lobbyScreen");
const startingScreen = document.getElementById("startingScreen");
const gameScreen = document.getElementById("gameScreen");
const resultScreen = document.getElementById("resultScreen");

// MENU
const playerNameInput = document.getElementById("playerName");
const roomCodeInput = document.getElementById("roomCode");
const createRoomButton = document.getElementById("createRoom");
const joinRoomButton = document.getElementById("joinRoom");
const statusMessage = document.getElementById("statusMessage");

// LOBBY
const displayRoomCode = document.getElementById("displayRoomCode");
const playerOneName = document.getElementById("playerOneName");
const playerTwoName = document.getElementById("playerTwoName");
const playerOneStatus = document.getElementById("playerOneStatus");
const playerTwoStatus = document.getElementById("playerTwoStatus");
const readyButton = document.getElementById("readyButton");
const lobbyMessage = document.getElementById("lobbyMessage");

// GAME
const targetNumber = document.getElementById("targetNumber");
const currentSumDisplay = document.getElementById("currentSum");
const timerDisplay = document.getElementById("timer");
const gameMessage = document.getElementById("gameMessage");
const numberGrid = document.getElementById("numberGrid");

const gamePlayerOneName = document.getElementById("gamePlayerOneName");
const gamePlayerTwoName = document.getElementById("gamePlayerTwoName");
const playerOneScore = document.getElementById("playerOneScore");
const playerTwoScore = document.getElementById("playerTwoScore");

// RESULT
const resultTitle = document.getElementById("resultTitle");
const resultMessage = document.getElementById("resultMessage");
const resultPlayerOneName = document.getElementById("resultPlayerOneName");
const resultPlayerTwoName = document.getElementById("resultPlayerTwoName");
const resultPlayerOneScore = document.getElementById("resultPlayerOneScore");
const resultPlayerTwoScore = document.getElementById("resultPlayerTwoScore");
const playAgainButton = document.getElementById("playAgainButton");
const playAgainMessage = document.getElementById("playAgainMessage");


// SHOW SCREEN
function showScreen(screen) {
    menuScreen.hidden = true;
    lobbyScreen.hidden = true;
    startingScreen.hidden = true;
    gameScreen.hidden = true;
    resultScreen.hidden = true;

    screen.hidden = false;
}


// GET NAME
function getPlayerName() {
    const name = playerNameInput.value.trim();

    if (!name) {
        statusMessage.textContent = "PLEASE ENTER YOUR NAME!";
        return null;
    }

    return name;
}


// CREATE ROOM
createRoomButton.addEventListener("click", () => {
    const name = getPlayerName();
    if (!name) return;

    statusMessage.textContent = "CREATING ROOM...";

    socket.emit("createRoom", name);
});


// JOIN ROOM
joinRoomButton.addEventListener("click", () => {
    const name = getPlayerName();
    if (!name) return;

    const code = roomCodeInput.value.trim().toUpperCase();

    if (!code) {
        statusMessage.textContent = "ENTER ROOM CODE!";
        return;
    }

    statusMessage.textContent = "JOINING ROOM...";

    socket.emit("joinRoom", {
        playerName: name,
        roomCode: code
    });
});


// ROOM CREATED
socket.on("roomCreated", data => {
    currentRoomCode = data.roomCode;

    displayRoomCode.textContent = currentRoomCode;

    showScreen(lobbyScreen);
});


// JOINED ROOM
socket.on("joinedRoom", data => {
    currentRoomCode = data.roomCode;

    displayRoomCode.textContent = currentRoomCode;

    showScreen(lobbyScreen);
});


// ROOM UPDATE
socket.on("roomUpdate", room => {
    if (!room) return;

    currentRoomCode = room.code || currentRoomCode;

    displayRoomCode.textContent = currentRoomCode || "------";

    const players = room.players || [];

    const first = players[0];
    const second = players[1];

    playerOneName.textContent = first ? first.name : "Waiting...";
    playerTwoName.textContent = second ? second.name : "Waiting...";

    playerOneStatus.textContent =
        first && first.ready ? "READY!" : "NOT READY";

    playerTwoStatus.textContent =
        second && second.ready ? "READY!" : "NOT READY";

    if (first && second) {
        lobbyMessage.textContent = "BOTH PLAYERS CONNECTED!";
        readyButton.disabled = hasPressedReady;
    } else {
        lobbyMessage.textContent = "WAITING FOR ANOTHER PLAYER...";
        readyButton.disabled = true;
    }

    if (room.phase === "playing") {
        showScreen(gameScreen);
    }
});


// READY BUTTON
readyButton.addEventListener("click", () => {
    if (!currentRoomCode || hasPressedReady) return;

    hasPressedReady = true;

    readyButton.disabled = true;
    readyButton.textContent = "WAITING...";

    socket.emit("playerReady", {
        roomCode: currentRoomCode
    });

    lobbyMessage.textContent =
        "YOU ARE READY! WAITING FOR YOUR OPPONENT...";
});


// RENDER GRID
function renderGrid(numbers) {
    numberGrid.innerHTML = "";

    numbers.forEach((number, index) => {
        const cell = document.createElement("button");

        cell.type = "button";
        cell.className = "number-cell";

        if (number === null) {
            cell.textContent = "";
            cell.disabled = true;
            cell.classList.add("empty-cell");
        } else {
            cell.textContent = number;

            cell.addEventListener("click", () => {
                if (penaltyActive) return;
                if (cell.disabled) return;

                // Prevent repeated clicks before server response
                cell.disabled = true;
                cell.classList.add("selected-cell");

                socket.emit("selectCell", {
                    roomCode: currentRoomCode,
                    index: index
                });
            });
        }

        numberGrid.appendChild(cell);
    });
}


// UPDATE SCORES
function updateScores(players) {
    if (!players || players.length < 2) return;

    gamePlayerOneName.textContent = players[0].name;
    gamePlayerTwoName.textContent = players[1].name;

    playerOneScore.textContent = players[0].score;
    playerTwoScore.textContent = players[1].score;
}


// GAME STATE
socket.on("gameState", state => {
    if (!state) return;

    currentGameState = state;

    updateScores(state.players);

    if (state.phase === "playing") {
        showScreen(gameScreen);

        targetNumber.textContent = state.target;
        timerDisplay.textContent = state.timeLeft;

        renderGrid(state.grid);

        currentSumDisplay.textContent = "0";

        penaltyActive = false;

        if (penaltyTimeout) {
            clearTimeout(penaltyTimeout);
            penaltyTimeout = null;
        }

        timerDisplay.classList.remove("timer-danger");

        gameMessage.textContent = "SELECT NUMBERS TO REACH THE TARGET!";
    }

    if (state.phase === "finished") {
        showFinalResult(state);
    }
});


// UPDATE PERSONAL SUM
socket.on("sumUpdate", sum => {
    currentSumDisplay.textContent = sum;
});


// UPDATE TIMER
socket.on("timerUpdate", time => {
    timerDisplay.textContent = time;

    if (time <= 3) {
        timerDisplay.classList.add("timer-danger");
    } else {
        timerDisplay.classList.remove("timer-danger");
    }
});


// REMOVE CELL FOR BOTH PLAYERS
socket.on("cellRemoved", data => {
    const index = typeof data === "number" ? data : data.index;

    const cell = numberGrid.children[index];

    if (cell) {
        cell.textContent = "";
        cell.disabled = true;
        cell.classList.add("empty-cell");
        cell.classList.remove("selected-cell");
    }
});


// SELECTION MESSAGE
socket.on("selectionMessage", message => {
    gameMessage.textContent =
        typeof message === "string"
            ? message
            : message.message || "KEEP PLAYING!";
});


// PENALTY
socket.on("penaltyStarted", () => {
    penaltyActive = true;

    gameMessage.textContent =
        "TOO MUCH! SUM RESET! WAIT 2 SECONDS!";

    if (penaltyTimeout) {
        clearTimeout(penaltyTimeout);
    }

    penaltyTimeout = setTimeout(() => {
        penaltyActive = false;
        penaltyTimeout = null;

        if (currentGameState && currentGameState.phase === "playing") {
            gameMessage.textContent = "KEEP PLAYING!";
        }
    }, 2000);
});


// ROUND RESULT
socket.on("roundResult", result => {
    if (!result) return;

    if (result.gameOver) {
        resultTitle.textContent = "GAME OVER!";
    } else {
        resultTitle.textContent = "ROUND OVER!";
    }

    resultMessage.textContent = result.message || "WELL PLAYED!";

    if (currentGameState) {
        updateResultScores(currentGameState.players);
    }

    if (result.gameOver) {
        showScreen(resultScreen);

        playAgainButton.hidden = false;
        playAgainButton.disabled = false;

        playAgainMessage.textContent = "THE BATTLE IS FINISHED!";
    } else {
        gameMessage.textContent = result.message || "ROUND OVER!";
    }
});


// UPDATE RESULT SCORES
function updateResultScores(players) {
    if (!players || players.length < 2) return;

    resultPlayerOneName.textContent = players[0].name;
    resultPlayerTwoName.textContent = players[1].name;

    resultPlayerOneScore.textContent = players[0].score;
       resultPlayerTwoScore.textContent = players[1].score;
}


// FINAL RESULT
function showFinalResult(state) {
    showScreen(resultScreen);

    resultTitle.textContent = "GAME OVER!";

    resultMessage.textContent =
        (state.winner || "PLAYER") + " WINS THE BATTLE!";

    updateResultScores(state.players);

    playAgainButton.hidden = false;
    playAgainButton.disabled = false;

    playAgainMessage.textContent = "GREAT GAME!";
}


// PLAY AGAIN
playAgainButton.addEventListener("click", () => {
    if (!currentRoomCode) return;

    playAgainButton.disabled = true;

    playAgainMessage.textContent =
        "STARTING A NEW GAME...";

    socket.emit("playAgain", {
        roomCode: currentRoomCode
    });
});


// OPPONENT REQUESTED PLAY AGAIN
socket.on("playAgainRequested", () => {
    playAgainMessage.textContent =
        "YOUR OPPONENT WANTS TO PLAY AGAIN!";
});


// ROOM ERROR
socket.on("roomError", message => {
    const error = typeof message === "string"
        ? message
        : message.message || "ROOM ERROR!";

    statusMessage.textContent = error;
    lobbyMessage.textContent = error;
});


// CONNECTION ERROR
socket.on("connect_error", () => {
    statusMessage.textContent =
        "SERVER CONNECTION FAILED. PLEASE TRY AGAIN.";
});


// CONNECTION SUCCESS
socket.on("connect", () => {
    console.log("Connected to Number Battle:", socket.id);
});
