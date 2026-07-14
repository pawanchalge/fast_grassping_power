// ── CogniFlex State Management ────────────────────────────────────────────────
let state = {
    streak: parseInt(localStorage.getItem('cf_streak')) || 1,
    scores: JSON.parse(localStorage.getItem('cf_scores')) || {
        recall: { bestLevel: 0, bestScore: 0, history: [] },
        schulte: { bestTime: 999, avgTime: 0, history: [] },
        stroop: { bestScore: 0, accuracy: 0, history: [] }
    },
    activeGame: null,
    level: 1,
    score: 0,
    timeRemaining: 0,
    timerInterval: null
};

// ── Web Audio Synth ( dynamic sound effects ) ─────────────────────────────────
let audioCtx = null;

function initAudio() {
    if (!audioCtx) {
        try {
            audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        } catch (e) {
            console.warn("Web Audio API is not supported or was blocked:", e);
            audioCtx = null;
        }
    }
}

function playTone(freq, type = 'sine', duration = 0.1, volume = 0.15) {
    if (!audioCtx) return;
    try {
        const osc = audioCtx.createOscillator();
        const gainNode = audioCtx.createGain();
        
        osc.type = type;
        osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
        
        // Dynamic volume curve (fade out to avoid speaker clicks)
        gainNode.gain.setValueAtTime(volume, audioCtx.currentTime);
        gainNode.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + duration);
        
        osc.connect(gainNode);
        gainNode.connect(audioCtx.destination);
        
        osc.start();
        osc.stop(audioCtx.currentTime + duration);
    } catch (e) {
        console.warn("Audio Context blocked or failed:", e);
    }
}

// Play premium sound patterns
const sounds = {
    tileSelect: (index) => playTone(300 + index * 80, 'sine', 0.12, 0.12),
    success: () => {
        playTone(523.25, 'sine', 0.08, 0.15); // C5
        setTimeout(() => playTone(659.25, 'sine', 0.08, 0.15), 80); // E5
        setTimeout(() => playTone(783.99, 'sine', 0.15, 0.15), 160); // G5
    },
    levelUp: () => {
        playTone(587.33, 'triangle', 0.1, 0.2); // D5
        setTimeout(() => playTone(783.99, 'triangle', 0.1, 0.2), 100); // G5
        setTimeout(() => playTone(987.77, 'triangle', 0.25, 0.2), 200); // B5
    },
    error: () => {
        playTone(150, 'sawtooth', 0.25, 0.2);
        setTimeout(() => playTone(120, 'sawtooth', 0.25, 0.2), 80);
    },
    tick: (frequency = 800) => playTone(frequency, 'sine', 0.03, 0.05)
};

// ── App Startup ──────────────────────────────────────────────────────────────
let performanceChartInstance = null;

document.addEventListener('DOMContentLoaded', () => {
    updateDashboardUI();
    renderPerformanceChart();
    updateCognitiveProfile();
    
    // Auto increment streak if last login was yesterday
    const lastLogin = localStorage.getItem('cf_last_login');
    const today = new Date().toDateString();
    if (lastLogin && lastLogin !== today) {
        const diffDays = Math.floor((new Date(today) - new Date(lastLogin)) / (1000 * 60 * 60 * 24));
        if (diffDays === 1) {
            state.streak += 1;
            showToast("Training streak maintained! 🔥 Keep it up.", "success");
        } else if (diffDays > 1) {
            state.streak = 1;
            showToast("Streak reset. Practice daily to build memory! 🧠", "info");
        }
        localStorage.setItem('cf_streak', state.streak);
    }
    localStorage.setItem('cf_last_login', today);
});

// Update landing dashboard texts
function updateDashboardUI() {
    document.getElementById('streakVal').innerText = `${state.streak} Day${state.streak > 1 ? 's' : ''}`;
    
    // Recall high scores
    document.getElementById('recallHigh').innerText = `Lvl ${state.scores.recall.bestLevel}`;
    document.getElementById('recallScore').innerText = state.scores.recall.bestScore;
    
    // Schulte
    const bestTime = state.scores.schulte.bestTime;
    document.getElementById('schulteHigh').innerText = bestTime === 999 ? '--' : `${bestTime.toFixed(2)}s`;
    const avgSchulte = state.scores.schulte.avgTime || 0;
    document.getElementById('schulteAvg').innerText = avgSchulte === 0 ? '--' : `${avgSchulte.toFixed(2)}s`;
    
    // Stroop
    document.getElementById('stroopHigh').innerText = state.scores.stroop.bestScore;
    document.getElementById('stroopAvg').innerText = `${state.scores.stroop.accuracy || 0}%`;
}

// Compute dynamic Cognitive Ranking
function updateCognitiveProfile() {
    const scores = state.scores;
    let rank = "Novice Trainer";
    let color = "var(--text-secondary)";
    
    const overallScore = (scores.recall.bestScore * 1.5) + 
                         (scores.schulte.bestTime === 999 ? 0 : (60 - scores.schulte.bestTime) * 3) + 
                         (scores.stroop.bestScore * 2);
                         
    if (overallScore > 180) {
        rank = "Elite Sage (Top 1%)";
        color = "var(--neon-purple)";
    } else if (overallScore > 100) {
        rank = "Master Cognate";
        color = "var(--neon-blue)";
    } else if (overallScore > 40) {
        rank = "Advanced Mind";
        color = "var(--neon-green)";
    } else if (overallScore > 10) {
        rank = "Sharp Cognition";
        color = "var(--neon-yellow)";
    }
    
    const rankEl = document.getElementById('rankVal');
    rankEl.innerText = rank;
    rankEl.style.color = color;
}

// Save scores to localStorage and trigger visual refreshes
function saveScores() {
    localStorage.setItem('cf_scores', JSON.stringify(state.scores));
    updateDashboardUI();
    updateCognitiveProfile();
    renderPerformanceChart();
}

// ── Game Launcher ─────────────────────────────────────────────────────────────
function startTraining(mode) {
    initAudio();
    
    // Transition UI
    document.getElementById('splash-screen').classList.remove('active');
    document.getElementById('game-screen').classList.add('active');
    
    state.activeGame = mode;
    state.score = 0;
    state.level = 1;
    
    // Setup UI Info Panel
    const modeTitles = {
        recall: { title: "Pattern Recall", icon: "brain" },
        schulte: { title: "Speed Schulte", icon: "scan-eye" },
        stroop: { title: "Stroop Inhibition", icon: "split" }
    };
    
    const textEl = document.getElementById('gameModeText');
    if (textEl) textEl.innerText = modeTitles[mode].title;
    
    const iconContainer = document.getElementById('gameModeIconContainer');
    if (iconContainer) {
        iconContainer.innerHTML = `<i data-lucide="${modeTitles[mode].icon}"></i>`;
    }
    document.getElementById('currentScore').innerText = "0";
    document.getElementById('currentLevel').innerText = "1";
    document.getElementById('currentTime').innerText = "0.00s";
    
    lucide.createIcons();
    
    // Trigger countdown transition
    triggerCountdown(() => {
        if (mode === 'recall') initRecallGame();
        if (mode === 'schulte') initSchulteGame();
        if (mode === 'stroop') initStroopGame();
    });
}

function triggerCountdown(callback) {
    const overlay = document.getElementById('countdownOverlay');
    const text = document.getElementById('countdownText');
    overlay.style.display = 'flex';
    
    let count = 3;
    text.innerText = count;
    sounds.tick(600);
    
    const int = setInterval(() => {
        count--;
        if (count > 0) {
            text.innerText = count;
            sounds.tick(600);
        } else if (count === 0) {
            text.innerText = "START";
            sounds.tick(1200);
        } else {
            clearInterval(int);
            overlay.style.display = 'none';
            callback();
        }
    }, 800);
}

function exitGame() {
    clearInterval(state.timerInterval);
    document.getElementById('game-screen').classList.remove('active');
    document.getElementById('splash-screen').classList.add('active');
    state.activeGame = null;
}

// Progress timer UI updating
function setTimerRing(percentage) {
    const circle = document.getElementById('timerCircle');
    if (!circle) return;
    const circumference = 440; // 70 * 2 * PI
    circle.style.strokeDasharray = `${circumference} ${circumference}`;
    const offset = circumference - (percentage / 100) * circumference;
    circle.style.strokeDashoffset = offset;
}

// ── Game Mode A: Pattern Recall ──────────────────────────────────────────────
let recallSequence = [];
let userSequence = [];
let recallRows = 4;
let recallCols = 4;
let tileClickable = false;

function initRecallGame() {
    document.getElementById('gameInstruction').innerText = "Memorize the flashing pattern";
    document.getElementById('timeRow').querySelector('span').innerText = "Remaining Lives";
    document.getElementById('currentTime').innerText = "❤❤❤"; // 3 lives represented visually
    
    state.level = 1;
    state.score = 0;
    state.lives = 3;
    
    loadRecallLevel();
}

function loadRecallLevel() {
    document.getElementById('currentLevel').innerText = state.level;
    document.getElementById('currentScore').innerText = state.score;
    
    const playground = document.getElementById('game-playground');
    playground.innerHTML = `
        <div class="recall-grid" style="grid-template-columns: repeat(${recallRows}, 80px)">
            ${Array.from({ length: recallRows * recallCols }).map((_, i) => `
                <div class="recall-tile" data-index="${i}" onclick="handleRecallClick(this)"></div>
            `).join('')}
        </div>
    `;
    
    // Generate sequence (level + 2 items)
    recallSequence = [];
    userSequence = [];
    tileClickable = false;
    
    const totalTiles = recallRows * recallCols;
    const seqLength = state.level + 2;
    for (let i = 0; i < seqLength; i++) {
        // Avoid duplicate consecutive tiles to maintain pattern flow
        let nextIndex = Math.floor(Math.random() * totalTiles);
        while (recallSequence.length > 0 && nextIndex === recallSequence[recallSequence.length - 1]) {
            nextIndex = Math.floor(Math.random() * totalTiles);
        }
        recallSequence.push(nextIndex);
    }
    
    // Flash sequence with timing gap
    setTimeout(() => flashSequence(), 800);
}

function flashSequence() {
    let index = 0;
    const interval = setInterval(() => {
        if (state.activeGame !== 'recall') {
            clearInterval(interval);
            return;
        }
        
        const tileIndex = recallSequence[index];
        const tile = document.querySelector(`.recall-tile[data-index="${tileIndex}"]`);
        
        // Active flash
        tile.classList.add('active-flash');
        sounds.tileSelect(index);
        
        setTimeout(() => {
            tile.classList.remove('active-flash');
        }, 400);
        
        index++;
        if (index >= recallSequence.length) {
            clearInterval(interval);
            tileClickable = true;
            document.getElementById('gameInstruction').innerText = "Recreate the pattern!";
        }
    }, 700);
}

function handleRecallClick(element) {
    if (!tileClickable || state.activeGame !== 'recall') return;
    
    const clickedIndex = parseInt(element.getAttribute('data-index'));
    const correctIndex = recallSequence[userSequence.length];
    
    userSequence.push(clickedIndex);
    
    if (clickedIndex === correctIndex) {
        // Success hit
        element.classList.add('success-hit');
        sounds.tileSelect(userSequence.length);
        setTimeout(() => element.classList.remove('success-hit'), 300);
        
        // Finished sequence successfully
        if (userSequence.length === recallSequence.length) {
            tileClickable = false;
            state.score += state.level * 10;
            state.level++;
            sounds.success();
            showToast(`Pattern complete! Level ${state.level} loading...`, 'success');
            setTimeout(() => loadRecallLevel(), 1200);
        }
    } else {
        // Error hit
        tileClickable = false;
        element.classList.add('error-hit');
        sounds.error();
        
        // Shake grid visually
        const grid = document.querySelector('.recall-grid');
        grid.classList.add('shake-error');
        setTimeout(() => grid.classList.remove('shake-error'), 400);
        
        setTimeout(() => element.classList.remove('error-hit'), 300);
        
        state.lives--;
        const heartDisplay = "❤".repeat(Math.max(state.lives, 0)) + "🖤".repeat(3 - Math.max(state.lives, 0));
        document.getElementById('currentTime').innerText = heartDisplay;
        
        if (state.lives > 0) {
            showToast("Wrong tile! Get ready to watch pattern again.", "error");
            userSequence = [];
            // Re-flash the same sequence as a retry helper
            setTimeout(() => flashSequence(), 1000);
        } else {
            // Game Over
            endGameRecall();
        }
    }
}

function endGameRecall() {
    clearInterval(state.timerInterval);
    sounds.error();
    
    // Save state scores
    let isNewHigh = false;
    if (state.score > state.scores.recall.bestScore) {
        state.scores.recall.bestScore = state.score;
        state.scores.recall.bestLevel = state.level;
        isNewHigh = true;
    }
    state.scores.recall.history.push({ score: state.score, date: new Date().toLocaleDateString() });
    saveScores();
    
    renderGameOverScreen(isNewHigh, [
        { label: "Final Score", value: state.score },
        { label: "Max Level Reached", value: state.level },
        { label: "Best Score", value: state.scores.recall.bestScore }
    ]);
}

// ── Game Mode B: Speed Schulte ───────────────────────────────────────────────
let schulteGridSize = 3; // Start 3x3 (1-9), grows to 4x4 (1-16) then 5x5 (1-25)
let nextExpectedNumber = 1;
let schulteStartTime = 0;
let schulteTimer = null;

function initSchulteGame() {
    document.getElementById('gameInstruction').innerText = "Click numbers in order: 1 to 9";
    document.getElementById('timeRow').querySelector('span').innerText = "Time Elapsed";
    
    state.level = 1;
    schulteGridSize = 3;
    nextExpectedNumber = 1;
    
    loadSchulteLevel();
}

function loadSchulteLevel() {
    nextExpectedNumber = 1;
    document.getElementById('currentLevel').innerText = state.level;
    document.getElementById('gameInstruction').innerText = `Click numbers in order: 1 to ${schulteGridSize * schulteGridSize}`;
    
    // Build array and shuffle
    const count = schulteGridSize * schulteGridSize;
    let numbers = Array.from({ length: count }, (_, i) => i + 1);
    numbers.sort(() => Math.random() - 0.5);
    
    const playground = document.getElementById('game-playground');
    playground.innerHTML = `
        <div class="schulte-grid" style="grid-template-columns: repeat(${schulteGridSize}, 75px); grid-template-rows: repeat(${schulteGridSize}, 75px)">
            ${numbers.map(num => `
                <div class="schulte-tile" onclick="handleSchulteClick(this, ${num})">${num}</div>
            `).join('')}
        </div>
    `;
    
    // Start timing
    schulteStartTime = performance.now();
    if (schulteTimer) clearInterval(schulteTimer);
    
    schulteTimer = setInterval(() => {
        if (state.activeGame !== 'schulte') {
            clearInterval(schulteTimer);
            return;
        }
        const elapsed = (performance.now() - schulteStartTime) / 1000;
        document.getElementById('currentTime').innerText = `${elapsed.toFixed(2)}s`;
        
        // Progress ring tracks descending from a benchmark time (e.g. 20s for 3x3)
        const benchmark = schulteGridSize === 3 ? 15 : schulteGridSize === 4 ? 30 : 60;
        const progress = Math.max(0, 100 - (elapsed / benchmark) * 100);
        setTimerRing(progress);
        document.getElementById('timerNumber').innerText = Math.max(0, Math.ceil(benchmark - elapsed));
    }, 50);
}

function handleSchulteClick(element, value) {
    if (state.activeGame !== 'schulte') return;
    
    if (value === nextExpectedNumber) {
        element.classList.add('correct');
        sounds.tileSelect(nextExpectedNumber);
        nextExpectedNumber++;
        
        const targetCount = schulteGridSize * schulteGridSize;
        if (nextExpectedNumber > targetCount) {
            // Level cleared!
            clearInterval(schulteTimer);
            sounds.success();
            
            const elapsed = (performance.now() - schulteStartTime) / 1000;
            showToast(`Cleared grid in ${elapsed.toFixed(2)}s!`, "success");
            
            if (state.level < 3) {
                state.level++;
                schulteGridSize++; // 3x3 -> 4x4 -> 5x5
                setTimeout(() => loadSchulteLevel(), 1200);
            } else {
                endGameSchulte();
            }
        }
    } else {
        // Wrong number clicked
        element.classList.add('wrong');
        sounds.error();
        setTimeout(() => element.classList.remove('wrong'), 200);
    }
}

function endGameSchulte() {
    clearInterval(schulteTimer);
    const elapsed = (performance.now() - schulteStartTime) / 1000;
    
    let isNewHigh = false;
    if (elapsed < state.scores.schulte.bestTime) {
        state.scores.schulte.bestTime = elapsed;
        isNewHigh = true;
    }
    
    // Recalculate average time
    const history = state.scores.schulte.history;
    history.push({ time: elapsed, date: new Date().toLocaleDateString() });
    const totalTime = history.reduce((sum, h) => sum + h.time, 0);
    state.scores.schulte.avgTime = totalTime / history.length;
    
    saveScores();
    
    renderGameOverScreen(isNewHigh, [
        { label: "Level 3 Time", value: `${elapsed.toFixed(2)}s` },
        { label: "Personal Best Time", value: `${state.scores.schulte.bestTime.toFixed(2)}s` },
        { label: "Lifetime Runs", value: history.length }
    ]);
}

// ── Game Mode C: Stroop Inhibition ──────────────────────────────────────────
const stroopColors = ['RED', 'BLUE', 'GREEN', 'YELLOW', 'PURPLE', 'PINK'];
const stroopHex = {
    'RED': '#ff007f',      // Pink/red
    'BLUE': '#00f2fe',     // Cyan
    'GREEN': '#00f2a1',    // Emerald
    'YELLOW': '#f1c40f',   // Yellow
    'PURPLE': '#9b51e0',   // Violet
    'PINK': '#e84393'      // Hot Pink
};
let currentWordColor = '';
let currentWordText = '';
let stroopCorrectAnswers = 0;
let stroopTotalAnswers = 0;

function initStroopGame() {
    document.getElementById('gameInstruction').innerText = "Match the font color, not the written word!";
    document.getElementById('timeRow').querySelector('span').innerText = "Time Remaining";
    
    state.level = 1;
    state.score = 0;
    stroopCorrectAnswers = 0;
    stroopTotalAnswers = 0;
    
    // Set 30 second timer
    state.timeRemaining = 30;
    document.getElementById('currentTime').innerText = "30.0s";
    
    const playground = document.getElementById('game-playground');
    playground.innerHTML = `
        <div class="stroop-arena">
            <div class="stroop-display-card">
                <span class="stroop-word" id="stroopWordText">RED</span>
            </div>
            <div class="stroop-buttons-grid" id="stroopButtonGrid">
                <!-- Colors injected dynamically -->
            </div>
        </div>
    `;
    
    startStroopTimer();
    loadStroopRound();
}

function startStroopTimer() {
    if (state.timerInterval) clearInterval(state.timerInterval);
    
    const startTime = performance.now();
    const duration = 30 * 1000; // 30 seconds
    
    state.timerInterval = setInterval(() => {
        if (state.activeGame !== 'stroop') {
            clearInterval(state.timerInterval);
            return;
        }
        
        const elapsed = performance.now() - startTime;
        const remaining = Math.max(0, (duration - elapsed) / 1000);
        document.getElementById('currentTime').innerText = `${remaining.toFixed(1)}s`;
        
        const progress = (remaining / 30) * 100;
        setTimerRing(progress);
        document.getElementById('timerNumber').innerText = Math.ceil(remaining);
        
        // Heartbeat tick sound for the last 5 seconds
        if (remaining <= 5 && Math.floor(remaining * 2) % 2 === 0) {
            sounds.tick(1000);
        }
        
        if (remaining <= 0) {
            clearInterval(state.timerInterval);
            endGameStroop();
        }
    }, 50);
}

function loadStroopRound() {
    // Generate text and colored font
    const textIndex = Math.floor(Math.random() * stroopColors.length);
    let colorIndex = Math.floor(Math.random() * stroopColors.length);
    
    // 75% probability of mismatch to trigger cognitive interference
    if (Math.random() < 0.75) {
        while (colorIndex === textIndex) {
            colorIndex = Math.floor(Math.random() * stroopColors.length);
        }
    }
    
    currentWordText = stroopColors[textIndex];
    currentWordColor = stroopColors[colorIndex];
    
    const wordEl = document.getElementById('stroopWordText');
    wordEl.innerText = currentWordText;
    wordEl.style.color = stroopHex[currentWordColor];
    
    // Generate 4 randomized options (must include the correct font color)
    let options = [currentWordColor];
    while (options.length < 4) {
        const randomColor = stroopColors[Math.floor(Math.random() * stroopColors.length)];
        if (!options.includes(randomColor)) {
            options.push(randomColor);
        }
    }
    options.sort(() => Math.random() - 0.5);
    
    const grid = document.getElementById('stroopButtonGrid');
    grid.innerHTML = options.map(opt => `
        <button class="stroop-btn" onclick="handleStroopAnswer('${opt}', this)">${opt}</button>
    `).join('');
}

function handleStroopAnswer(selectedColor, btnElement) {
    if (state.activeGame !== 'stroop') return;
    
    stroopTotalAnswers++;
    
    if (selectedColor === currentWordColor) {
        stroopCorrectAnswers++;
        state.score += 10;
        sounds.tileSelect(5);
        document.getElementById('currentScore').innerText = state.score;
        
        // Success indicator
        btnElement.style.borderColor = 'var(--neon-green)';
        btnElement.style.boxShadow = '0 0 15px rgba(0,242,161,0.2)';
    } else {
        sounds.error();
        btnElement.style.borderColor = 'var(--neon-pink)';
        btnElement.style.boxShadow = '0 0 15px rgba(255,0,127,0.2)';
        
        // Shake display card
        const card = document.querySelector('.stroop-display-card');
        card.classList.add('shake-error');
        setTimeout(() => card.classList.remove('shake-error'), 400);
    }
    
    // Delay load to show border feedback
    setTimeout(() => {
        if (state.activeGame === 'stroop') {
            loadStroopRound();
        }
    }, 150);
}

function endGameStroop() {
    clearInterval(state.timerInterval);
    sounds.levelUp();
    
    const accuracy = stroopTotalAnswers > 0 ? Math.round((stroopCorrectAnswers / stroopTotalAnswers) * 100) : 0;
    
    let isNewHigh = false;
    if (state.score > state.scores.stroop.bestScore) {
        state.scores.stroop.bestScore = state.score;
        state.scores.stroop.accuracy = accuracy;
        isNewHigh = true;
    }
    
    state.scores.stroop.history.push({ score: state.score, accuracy, date: new Date().toLocaleDateString() });
    saveScores();
    
    renderGameOverScreen(isNewHigh, [
        { label: "Answers Correct", value: `${stroopCorrectAnswers} / ${stroopTotalAnswers}` },
        { label: "Calculated Accuracy", value: `${accuracy}%` },
        { label: "Points Earned", value: state.score }
    ]);
}

// ── Game Over Board ──────────────────────────────────────────────────────────
function renderGameOverScreen(isHighscore, statsArray) {
    const arena = document.getElementById('arena');
    document.getElementById('gameInstruction').innerText = "Training Session Finished";
    
    arena.innerHTML = `
        <div class="game-over-panel">
            <h2>${isHighscore ? '🏆 NEW RECORD!' : 'SESSION COMPLETE'}</h2>
            <p style="color: var(--text-secondary); margin-bottom: 1rem;">
                ${isHighscore ? 'Excellent neural adaptability! You established a new personal cognitive record.' : 'Consistent training creates strong synapses. Try again to push your bounds.'}
            </p>
            
            <div class="game-over-stats">
                ${statsArray.map(stat => `
                    <div class="game-over-stat-row">
                        <span>${stat.label}</span>
                        <strong>${stat.value}</strong>
                    </div>
                `).join('')}
            </div>
            
            <div style="display: flex; gap: 15px; justify-content: center;">
                <button class="btn btn-primary" onclick="startTraining('${state.activeGame}')">
                    <i data-lucide="play"></i> Restart
                </button>
                <button class="btn btn-secondary" onclick="exitGame()">
                    <i data-lucide="home"></i> Dashboard
                </button>
            </div>
        </div>
    `;
    lucide.createIcons();
}

// ── Toast Alert Helper ────────────────────────────────────────────────────────
function showToast(message, type = 'info') {
    const container = document.getElementById('toastContainer');
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    
    const iconNames = {
        success: 'award',
        error: 'alert-triangle',
        info: 'info'
    };
    
    toast.innerHTML = `
        <i data-lucide="${iconNames[type]}"></i>
        <span>${message}</span>
    `;
    
    container.appendChild(toast);
    lucide.createIcons();
    
    setTimeout(() => {
        toast.style.opacity = '0';
        toast.style.transform = 'translateY(20px)';
        setTimeout(() => toast.remove(), 300);
    }, 3500);
}

// ── Analytics Chart.js Rendering ─────────────────────────────────────────────
function renderPerformanceChart() {
    if (typeof Chart === 'undefined') {
        console.warn("Chart.js not loaded. Skipping profile chart rendering.");
        return;
    }
    const canvas = document.getElementById('performanceChart');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    
    // Extract recent training weights
    const scores = state.scores;
    
    // Normalize levels to fit nicely on a 0-100 radar chart
    const memoryWeight = Math.min((scores.recall.bestScore / 300) * 100, 100);
    const speedWeight = scores.schulte.bestTime === 999 ? 0 : Math.min((15 / scores.schulte.bestTime) * 100, 100);
    const attentionWeight = scores.stroop.accuracy || 0;
    const processingWeight = Math.min((scores.stroop.bestScore / 250) * 100, 100);
    const focusWeight = Math.max(0, Math.min(state.streak * 10, 100)); // Training loyalty / Focus streak
    
    const radarData = [memoryWeight, speedWeight, attentionWeight, processingWeight, focusWeight];
    
    if (performanceChartInstance) {
        performanceChartInstance.destroy();
    }
    
    // High-end styling overrides for the Chart context
    Chart.defaults.font.family = "'Space Grotesk', sans-serif";
    Chart.defaults.color = '#8b9bb4';
    
    performanceChartInstance = new Chart(ctx, {
        type: 'radar',
        data: {
            labels: ['Working Memory', 'Visual Speed', 'Attention', 'Processing', 'Training Focus'],
            datasets: [{
                label: 'Cognitive Threshold',
                data: radarData,
                backgroundColor: 'rgba(0, 242, 254, 0.1)',
                borderColor: '#00f2fe',
                borderWidth: 2,
                pointBackgroundColor: '#9b51e0',
                pointBorderColor: '#fff',
                pointHoverBackgroundColor: '#fff',
                pointHoverBorderColor: '#00f2fe'
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { display: false }
            },
            scales: {
                r: {
                    grid: { color: 'rgba(255, 255, 255, 0.05)' },
                    angleLines: { color: 'rgba(255, 255, 255, 0.05)' },
                    pointLabels: {
                        font: { size: 10, weight: 'bold' },
                        color: '#8b9bb4'
                    },
                    ticks: { display: false },
                    suggestedMin: 0,
                    suggestedMax: 100
                }
            }
        }
    });
}
