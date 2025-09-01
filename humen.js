window.addEventListener('load', () => {

    let audioContext, audioBuffer, audioSourceNode;
    let currentChart = [];
    let history = [];
    let isRecording = false, recordingStartTime = 0, recAnimationId;
    let editCanvas, editCtx, pixelsPerSecond = 100, editPlaybackTime = 0;
    let isPlayingInEdit = false, isDragging = false;
    let dragStartX = 0, dragStartNoteTimes = {};
    let editAnimationId;
    let playerOffset = 4.0;
    const KEY_SYMBOLS = { 'ArrowLeft': '◀', 'ArrowUp': '▲', 'ArrowRight': '▶', 'ArrowDown': '▼', ' ': '★' };
    let previewIsPlaying = false, previewAnimId;
    let viewStartTime = 0;
    let visualOffset = 0.2;
    let selectedNoteIndices = new Set();
    let isSelecting = false;
    let selectionRect = {};

    const bpmInput = document.getElementById('bpm-input');
    const offsetInput = document.getElementById('offset-input');
    const showGridToggle = document.getElementById('show-grid-toggle');
    const showSecondsGridToggle = document.getElementById('show-seconds-grid-toggle');

    const screens = document.querySelectorAll('.mode-screen');
    const noteCountEl = document.getElementById('note-count');
    const timeDisplay = document.getElementById('current-time-display');
    editCanvas = document.getElementById('edit-canvas');
    const offsetSlider = document.getElementById('offset-slider');
    const offsetValueEl = document.getElementById('offset-value');
    const previewCanvas = document.getElementById('preview-canvas');
    const fileImporter = document.getElementById('file-importer');
    const musicImporter = document.getElementById('music-importer');
    const currentMusicFileEl = document.getElementById('current-music-file');
    const visualOffsetSlider = document.getElementById('visual-offset-slider');
    const visualOffsetValueEl = document.getElementById('visual-offset-value');
    const exportVariableNameInput = document.getElementById('export-variable-name');
    const exportTextarea = document.getElementById('export-textarea');

    initialize();
    
    function initialize() {
        document.getElementById('btn-select-music').addEventListener('click', () => musicImporter.click());
        document.getElementById('btn-create').addEventListener('click', startRecording);
        document.getElementById('btn-load').addEventListener('click', () => fileImporter.click());
        document.getElementById('btn-edit').addEventListener('click', showEditMode);
        document.getElementById('btn-preview').addEventListener('click', startPreview);
        document.getElementById('btn-export').addEventListener('click', showExportMode);
        musicImporter.addEventListener('change', loadMusicFromFile);
        fileImporter.addEventListener('change', loadChartFromFile);
        document.getElementById('btn-stop-recording').addEventListener('click', stopRecording);
        document.getElementById('btn-stop-preview').addEventListener('click', stopPreview);
        document.getElementById('btn-back-to-menu-from-edit').addEventListener('click', () => showMode('main-menu'));
        document.getElementById('btn-back-to-menu-from-export').addEventListener('click', () => showMode('main-menu'));
        document.getElementById('btn-edit-play-pause').addEventListener('click', toggleEditPlayback);
        document.getElementById('zoom-slider').addEventListener('input', (e) => {
            pixelsPerSecond = parseInt(e.target.value, 10);
            drawEditCanvas();
        });
         offsetSlider.addEventListener('input', (e) => {
            playerOffset = parseFloat(e.target.value);
            offsetValueEl.textContent = playerOffset.toFixed(2); // .toFixed(1) -> .toFixed(2)
            // ▼▼▼ Player Offset変更時に書き出し内容が更新されない問題を修正 ▼▼▼
            // （以前はここで drawEditCanvas() のみだった）
            // 編集画面でのPlayerレーン表示も更新する
            drawEditCanvas();
        });
        visualOffsetSlider.addEventListener('input', (e) => {
            visualOffset = parseFloat(e.target.value);
            visualOffsetValueEl.textContent = visualOffset.toFixed(2);
            drawEditCanvas();
        });
        editCanvas.addEventListener('mousedown', handleCanvasMouseDown);
        editCanvas.addEventListener('mousemove', handleCanvasMouseMove);
        editCanvas.addEventListener('mouseup', handleCanvasMouseUp);
        editCanvas.addEventListener('mouseleave', handleCanvasMouseUp);
        window.addEventListener('keydown', handleGlobalKeyDown);
        document.getElementById('btn-add-note').addEventListener('click', addNoteAtPlaybackHead);
        document.getElementById('btn-skip-b10').addEventListener('click', () => skipTime(-10));
        document.getElementById('btn-skip-b1').addEventListener('click', () => skipTime(-1));
        document.getElementById('btn-skip-f1').addEventListener('click', () => skipTime(1));
        document.getElementById('btn-skip-f10').addEventListener('click', () => skipTime(10));
        bpmInput.addEventListener('input', drawEditCanvas);
        offsetInput.addEventListener('input', drawEditCanvas);
        showGridToggle.addEventListener('change', drawEditCanvas);
        showSecondsGridToggle.addEventListener('change', drawEditCanvas);
        audioContext = new (window.AudioContext || window.webkitAudioContext)();
    }
    
    function skipTime(seconds) {
        viewStartTime = Math.max(0, viewStartTime + seconds);
        if (audioBuffer && viewStartTime > audioBuffer.duration) {
            viewStartTime = audioBuffer.duration;
        }
        drawEditCanvas();
    }

    function saveHistory() {
        history.push(JSON.parse(JSON.stringify(currentChart)));
        if (history.length > 20) history.shift();
    }
    
    function undo() {
        if (history.length > 0) {
            currentChart = history.pop();
            selectedNoteIndices.clear();
            drawEditCanvas();
        } else {
            console.log("これ以上元に戻せません。");
        }
    }

    function showMode(modeId) {
        screens.forEach(s => s.classList.add('hidden'));
        document.getElementById(modeId).classList.remove('hidden');
        if (modeId === 'main-menu') {
            noteCountEl.textContent = currentChart.length;
            const hasNotes = currentChart.length > 0;
            const hasMusic = !!audioBuffer;
            
            document.getElementById('btn-create').disabled = !hasMusic;
            document.getElementById('btn-edit').disabled = !hasMusic;
            document.getElementById('btn-preview').disabled = !hasNotes || !hasMusic;
            document.getElementById('btn-export').disabled = !hasNotes;
        }
    }

    async function loadMusicFromFile(event) {
        const file = event.target.files[0];
        if (!file) return;
        currentMusicFileEl.textContent = "読み込み中...";
        document.getElementById('btn-create').disabled = true;
        try {
            const arrayBuffer = await file.arrayBuffer();
            if (audioSourceNode) {
                try { audioSourceNode.stop(); } catch(e) {}
            }
            audioBuffer = await audioContext.decodeAudioData(arrayBuffer);
            currentMusicFileEl.textContent = file.name;
            alert(`音楽ファイル「${file.name}」を読み込みました。`);
            showMode('main-menu');
        } catch (e) {
            alert("音楽ファイルの読み込みまたはデコードに失敗しました。\n" + e.message);
            currentMusicFileEl.textContent = "未選択";
            audioBuffer = null;
            showMode('main-menu');
        } finally {
            event.target.value = '';
        }
    }

    function loadChartFromFile(event) {
        const file = event.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (e) => {
            const text = e.target.result;
            try {
                const jsonString = text.substring(text.indexOf('['), text.lastIndexOf(']') + 1);
                if (!jsonString) throw new Error("譜面データが見つかりません。");
                const loadedData = JSON.parse(jsonString);
                if (!Array.isArray(loadedData)) throw new Error("ファイルは配列形式ではありません。");
                currentChart = loadedData.filter(note => note.isTeacherNote === true).map(note => ({ time: note.time, key: note.key }));
                history = [];
                showMode('main-menu');
                alert(`${currentChart.length}件のノーツを読み込みました。`);
            } catch (error) {
                alert("譜面ファイルの読み込みに失敗しました。\n" + error.message);
            }
        };
        reader.readAsText(file);
        event.target.value = '';
    }

    function startRecording() {
        currentChart = [];
        history = [];
        showMode('recording-mode');
        audioSourceNode = audioContext.createBufferSource();
        audioSourceNode.buffer = audioBuffer;
        audioSourceNode.connect(audioContext.destination);
        audioSourceNode.start(0);
        recordingStartTime = performance.now();
        isRecording = true;
        window.addEventListener('keydown', handleRecordingInput);
        function updateDisplay() {
            if (!isRecording) return;
            const elapsedTime = (performance.now() - recordingStartTime) / 1000;
            timeDisplay.textContent = elapsedTime.toFixed(2);
            recAnimationId = requestAnimationFrame(updateDisplay);
        }
        updateDisplay();
    }
    
    function handleRecordingInput(e) {
        if (!isRecording) return;
        if (e.repeat) return;

        const validKeys = ['ArrowLeft', 'ArrowUp', 'ArrowRight', 'ArrowDown', ' '];
        if (validKeys.includes(e.key)) {
            e.preventDefault();
            const time = (performance.now() - recordingStartTime) / 1000;
            currentChart.push({ time: time, key: e.key });
        }
    }
    
    function stopRecording() {
        isRecording = false;
        window.removeEventListener('keydown', handleRecordingInput);
        cancelAnimationFrame(recAnimationId);
        if (audioSourceNode) try { audioSourceNode.stop(); } catch(e) {}
        showMode('main-menu');
    }

     function showEditMode() {
        showMode('edit-mode');
        editCtx = editCanvas.getContext('2d');
        history = [];
        saveHistory();
        playerOffset = 4.0;
        offsetSlider.value = playerOffset;
        offsetValueEl.textContent = playerOffset.toFixed(2); // .toFixed(1) -> .toFixed(2)
        visualOffset = 0.2;
        visualOffsetSlider.value = visualOffset;
        visualOffsetValueEl.textContent = visualOffset.toFixed(2);
        editPlaybackTime = 0;
        viewStartTime = 0;
        selectedNoteIndices.clear();
        drawEditCanvas();
    }

    function drawEditCanvas() {
        if (!editCtx || !audioBuffer) return;
        const canvasWidth = editCanvas.clientWidth;
        const canvasHeight = 300;
        editCanvas.width = canvasWidth;
        editCanvas.height = canvasHeight;
        const viewDuration = canvasWidth / pixelsPerSecond;
        const viewEndTime = viewStartTime + viewDuration;
        editCtx.fillStyle = '#2a2a2a';
        editCtx.fillRect(0, 0, canvasWidth, canvasHeight);
        
        if (showGridToggle.checked) {
            const bpm = parseFloat(bpmInput.value);
            const firstBeatOffset = parseFloat(offsetInput.value);
            if (bpm > 0) {
                const beatDuration = 60 / bpm;
                const measureDuration = beatDuration * 4;
                const firstMeasureNumber = Math.floor((viewStartTime - firstBeatOffset) / measureDuration);
                let currentMeasureTime = firstBeatOffset + firstMeasureNumber * measureDuration;
                const halfBeatDuration = beatDuration / 2;

                while (currentMeasureTime < viewEndTime) {
                    if (currentMeasureTime >= viewStartTime) {
                        const x = (currentMeasureTime - viewStartTime) * pixelsPerSecond;
                        editCtx.strokeStyle = 'rgba(0, 123, 255, 0.6)';
                        editCtx.lineWidth = 1;
                        editCtx.beginPath();
                        editCtx.moveTo(x, 0);
                        editCtx.lineTo(x, canvasHeight);
                        editCtx.stroke();
                    }
                    for (let i = 1; i < 8; i++) {
                        const time = currentMeasureTime + halfBeatDuration * i;
                        if (time >= viewStartTime && time < viewEndTime) {
                            const x = (time - viewStartTime) * pixelsPerSecond;
                            if (i % 2 === 0) {
                                editCtx.strokeStyle = 'rgba(0, 123, 255, 0.3)';
                                editCtx.lineWidth = 0.5;
                                editCtx.setLineDash([]);
                                editCtx.beginPath();
                                editCtx.moveTo(x, 0);
                                editCtx.lineTo(x, canvasHeight);
                                editCtx.stroke();
                            } else {
                                editCtx.strokeStyle = 'rgba(0, 123, 255, 0.2)';
                                editCtx.lineWidth = 0.5;
                                editCtx.setLineDash([4, 4]);
                                editCtx.beginPath();
                                editCtx.moveTo(x, 0);
                                editCtx.lineTo(x, canvasHeight);
                                editCtx.stroke();
                            }
                        }
                    }
                    currentMeasureTime += measureDuration;
                }
                editCtx.setLineDash([]);
            }
        }

        if (showSecondsGridToggle.checked) {
            for (let i = Math.floor(viewStartTime); i <= Math.ceil(viewEndTime); i++) {
                const x = (i - viewStartTime) * pixelsPerSecond;
                if (x > canvasWidth) break;
                editCtx.strokeStyle = (i % 5 === 0) ? '#666' : '#444';
                editCtx.beginPath(); editCtx.moveTo(x, 0); editCtx.lineTo(x, canvasHeight); editCtx.stroke();
                if (i % 5 === 0) {
                    editCtx.fillStyle = '#888';
                    editCtx.fillText(`${i}s`, x + 5, 15);
                }
            }
        }
        
        if (isSelecting) {
            const rectWidth = selectionRect.endX - selectionRect.startX;
            const rectHeight = selectionRect.endY - selectionRect.startY;
            editCtx.fillStyle = 'rgba(0, 123, 255, 0.2)';
            editCtx.fillRect(selectionRect.startX, selectionRect.startY, rectWidth, rectHeight);
            editCtx.strokeStyle = 'rgba(0, 123, 255, 0.8)';
            editCtx.strokeRect(selectionRect.startX, selectionRect.startY, rectWidth, rectHeight);
        }
        
        const teacherLaneY = canvasHeight * 0.3, playerLaneY = canvasHeight * 0.7;
        editCtx.strokeStyle = '#999';
        editCtx.beginPath(); editCtx.moveTo(0, teacherLaneY); editCtx.lineTo(canvasWidth, teacherLaneY); editCtx.moveTo(0, playerLaneY);  editCtx.lineTo(canvasWidth, playerLaneY); editCtx.stroke();
        
        currentChart.forEach((note, index) => {
            const noteHeight = 40, noteWidth = 10;
            const keyText = KEY_SYMBOLS[note.key] || '?';

            if (note.time >= viewStartTime && note.time <= viewEndTime) {
                const teacherNoteX = (note.time - viewStartTime) * pixelsPerSecond;
                editCtx.fillStyle = selectedNoteIndices.has(index) ? '#FFFF00' : '#00f5d4';
                editCtx.fillRect(teacherNoteX - noteWidth / 2, teacherLaneY - noteHeight / 2, noteWidth, noteHeight);
                editCtx.fillStyle = 'white'; 
                editCtx.textAlign = 'center';
                editCtx.font = 'bold 16px sans-serif'; 
                editCtx.fillText(keyText, teacherNoteX, teacherLaneY + 30);
            }
            const playerNoteTime = note.time + playerOffset;
            if (playerNoteTime >= viewStartTime && playerNoteTime <= viewEndTime) {
                const playerNoteX = (playerNoteTime - viewStartTime) * pixelsPerSecond;
                editCtx.fillStyle = '#f39c12';
                editCtx.fillRect(playerNoteX - noteWidth / 2, playerLaneY - noteHeight / 2, noteWidth, noteHeight);
                editCtx.fillStyle = 'white';
                editCtx.font = 'bold 16px sans-serif';
                editCtx.fillText(keyText, playerNoteX, playerLaneY + 30);
            }
        });
        
        updatePlaybackHeadPosition();
    }
    
    function updatePlaybackHeadPosition() {
        if (!editCtx) return;
        const visualPlaybackTime = editPlaybackTime + visualOffset;
        if (visualPlaybackTime >= viewStartTime && visualPlaybackTime <= viewStartTime + (editCanvas.width / pixelsPerSecond)) {
            const visualPlaybackX = (visualPlaybackTime - viewStartTime) * pixelsPerSecond;
            editCtx.strokeStyle = 'red';
            editCtx.lineWidth = 2;
            editCtx.beginPath();
            editCtx.moveTo(visualPlaybackX, 0);
            editCtx.lineTo(visualPlaybackX, editCanvas.height);
            editCtx.stroke();
        }
        document.getElementById('edit-current-time').textContent = editPlaybackTime.toFixed(2);
    }

    function toggleEditPlayback() {
        if (isPlayingInEdit) {
            isPlayingInEdit = false;
            if (audioSourceNode) try { audioSourceNode.stop(); } catch(e) {}
            cancelAnimationFrame(editAnimationId);
        } else {
            isPlayingInEdit = true;
            audioSourceNode = audioContext.createBufferSource();
            audioSourceNode.buffer = audioBuffer;
            audioSourceNode.connect(audioContext.destination);
            audioSourceNode.start(0, editPlaybackTime);
            const startTime = audioContext.currentTime, startPlaybackTime = editPlaybackTime;
            function loop() {
                if (!isPlayingInEdit) return;
                editPlaybackTime = startPlaybackTime + (audioContext.currentTime - startTime);
                if (editPlaybackTime >= audioBuffer.duration) {
                    toggleEditPlayback(); editPlaybackTime = audioBuffer.duration;
                }
                viewStartTime = editPlaybackTime - (editCanvas.clientWidth / pixelsPerSecond) / 4;
                viewStartTime = Math.max(0, viewStartTime);
                drawEditCanvas();
                editAnimationId = requestAnimationFrame(loop);
            }
            loop();
        }
    }

    function handleCanvasMouseDown(e) {
        const rect = editCanvas.getBoundingClientRect();
        const mouseX = e.clientX - rect.left;
        const mouseY = e.clientY - rect.top;
        const clickTimeInView = mouseX / pixelsPerSecond;
        const absoluteClickTime = viewStartTime + clickTimeInView;
        
        editPlaybackTime = Math.max(0, absoluteClickTime - visualOffset);
        
        const teacherLaneY = editCanvas.height * 0.3;
        const isTeacherLaneClick = Math.abs(mouseY - teacherLaneY) < 50;
        
        let clickedNoteIndex = -1;
        if (isTeacherLaneClick) {
            let minDistance = Infinity;
            currentChart.forEach((note, index) => {
                const teacherNoteX = (note.time - viewStartTime) * pixelsPerSecond;
                const distance = Math.abs(mouseX - teacherNoteX);
                if (distance < 10 && distance < minDistance) {
                    minDistance = distance;
                    clickedNoteIndex = index;
                }
            });
        }

        if (e.shiftKey) {
            if (clickedNoteIndex !== -1) {
                if (selectedNoteIndices.has(clickedNoteIndex)) {
                    selectedNoteIndices.delete(clickedNoteIndex);
                } else {
                    selectedNoteIndices.add(clickedNoteIndex);
                }
            }
        } else {
            if (clickedNoteIndex !== -1) {
                if (!selectedNoteIndices.has(clickedNoteIndex)) {
                    selectedNoteIndices.clear();
                    selectedNoteIndices.add(clickedNoteIndex);
                }
                isDragging = true;
                dragStartX = mouseX;
                dragStartNoteTimes = {};
                selectedNoteIndices.forEach(index => {
                    dragStartNoteTimes[index] = currentChart[index].time;
                });

            } else {
                selectedNoteIndices.clear();
                isSelecting = true;
                selectionRect.startX = mouseX;
                selectionRect.startY = mouseY;
                selectionRect.endX = mouseX;
                selectionRect.endY = mouseY;
                if (isPlayingInEdit) { toggleEditPlayback(); toggleEditPlayback(); }
            }
        }
        drawEditCanvas();
    }

    function handleCanvasMouseMove(e) {
        if (isDragging && selectedNoteIndices.size > 0) {
            const rect = editCanvas.getBoundingClientRect();
            const mouseX = e.clientX - rect.left;
            const timeDelta = (mouseX - dragStartX) / pixelsPerSecond;
            
            selectedNoteIndices.forEach(index => {
                const originalTime = dragStartNoteTimes[index];
                currentChart[index].time = Math.max(0, originalTime + timeDelta);
            });
            drawEditCanvas();
        } else if (isSelecting) {
            const rect = editCanvas.getBoundingClientRect();
            selectionRect.endX = e.clientX - rect.left;
            selectionRect.endY = e.clientY - rect.top;
            drawEditCanvas();
        }
    }
    
    function handleCanvasMouseUp(e) {
        if (isDragging && selectedNoteIndices.size > 0) {
            saveHistory();
            const selectedNotes = Array.from(selectedNoteIndices).map(index => currentChart[index]);
            currentChart.sort((a, b) => a.time - b.time);
            selectedNoteIndices.clear();
            selectedNotes.forEach(note => {
                const newIndex = currentChart.findIndex(n => n === note);
                if (newIndex !== -1) {
                    selectedNoteIndices.add(newIndex);
                }
            });
            isDragging = false;
        } else if (isSelecting) {
            const rectMinX = Math.min(selectionRect.startX, selectionRect.endX);
            const rectMaxX = Math.max(selectionRect.startX, selectionRect.endX);
            const rectMinY = Math.min(selectionRect.startY, selectionRect.endY);
            const rectMaxY = Math.max(selectionRect.startY, selectionRect.endY);
            const teacherLaneY = editCanvas.height * 0.3;
            const noteHeight = 40;

            selectedNoteIndices.clear();
            if (rectMaxY >= teacherLaneY - noteHeight / 2 && rectMinY <= teacherLaneY + noteHeight / 2) {
                currentChart.forEach((note, index) => {
                    const noteX = (note.time - viewStartTime) * pixelsPerSecond;
                    if (noteX >= rectMinX && noteX <= rectMaxX) {
                        selectedNoteIndices.add(index);
                    }
                });
            }
            isSelecting = false;
        }

        dragStartNoteTimes = {};
        drawEditCanvas();
    }

    function handleGlobalKeyDown(e) {
        if ((e.metaKey || e.ctrlKey) && e.key === 'z') {
            e.preventDefault();
            undo();
            return;
        }

        if (document.getElementById('edit-mode').classList.contains('hidden')) return;
        
        if ((e.key === 'Delete' || e.key === 'Backspace') && selectedNoteIndices.size > 0) {
            saveHistory();
            const indicesToDelete = Array.from(selectedNoteIndices).sort((a, b) => b - a);
            indicesToDelete.forEach(index => {
                currentChart.splice(index, 1);
            });
            selectedNoteIndices.clear();
            drawEditCanvas();
            return;
        }
        
        if (['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName)) {
            return;
        }

        if (e.repeat) return;

        const validKeys = ['ArrowLeft', 'ArrowUp', 'ArrowRight', 'ArrowDown', ' '];
        if (validKeys.includes(e.key)) {
            e.preventDefault();
            saveHistory();
            const newNote = {
                time: editPlaybackTime,
                key: e.key
            };
            currentChart.push(newNote);
            currentChart.sort((a, b) => a.time - b.time);
            drawEditCanvas();
        }
    }

    function addNoteAtPlaybackHead() {
        saveHistory();
        const noteType = document.getElementById('add-note-type').value;
        const newNote = {
            time: editPlaybackTime,
            key: noteType
        };
        currentChart.push(newNote);
        currentChart.sort((a, b) => a.time - b.time);
        drawEditCanvas();
    }

    function startPreview() {
        if (currentChart.length === 0) return alert("プレビューする譜面がありません。");
        showMode('preview-mode');
        const previewNotes = [];
        currentChart.forEach(note => {
            previewNotes.push({ ...note, isTeacherNote: true });
            previewNotes.push({ time: note.time + playerOffset, key: note.key, isTeacherNote: false });
        });
        previewNotes.sort((a, b) => a.time - b.time);
        const previewCtx = previewCanvas.getContext('2d');
        audioSourceNode = audioContext.createBufferSource();
        audioSourceNode.buffer = audioBuffer;
        audioSourceNode.connect(audioContext.destination);
        audioSourceNode.start(0);
        let previewStartTime = audioContext.currentTime;
        previewIsPlaying = true;
        let nextNote = 0, activeNotes = [];
        function loop() {
            if (!previewIsPlaying) return;
            const currentTime = audioContext.currentTime - previewStartTime;
            while (nextNote < previewNotes.length && previewNotes[nextNote].time <= currentTime + 5) {
                activeNotes.push({ ...previewNotes[nextNote] });
                nextNote++;
            }
            const w = previewCanvas.width, h = previewCanvas.height;
            const judgeX = w * 0.15, teacherY = h * 0.25, playerY = h * 0.45, noteSpeed = w * 0.1, noteSize = h * 0.04;
            previewCtx.clearRect(0, 0, w, h);
            previewCtx.fillStyle = '#4a4a4a';
            previewCtx.fillRect(0, teacherY - h*0.06, w, h*0.12);
            previewCtx.fillRect(0, playerY - h*0.06, w, h*0.12);
            previewCtx.lineWidth = 4; previewCtx.strokeStyle = '#00f5d4';
            previewCtx.strokeRect(judgeX - h*0.05, teacherY - h*0.05, h*0.1, h*0.1);
            previewCtx.strokeStyle = '#f39c12';
            previewCtx.strokeRect(judgeX - h*0.05, playerY - h*0.05, h*0.1, h*0.1);
            activeNotes.forEach(note => {
                const noteX = judgeX + (note.time - currentTime) * noteSpeed;
                const noteY = note.isTeacherNote ? teacherY : playerY;
                previewCtx.fillStyle = note.isTeacherNote ? '#00f5d4' : '#f39c12';
                previewCtx.beginPath(); previewCtx.arc(noteX, noteY, noteSize, 0, Math.PI * 2); previewCtx.fill();
                previewCtx.fillStyle = 'black'; previewCtx.font = `bold ${noteSize * 1.2}px sans-serif`;
                previewCtx.textAlign = 'center'; previewCtx.textBaseline = 'middle';
                previewCtx.fillText(KEY_SYMBOLS[note.key], noteX, noteY);
            });
            activeNotes = activeNotes.filter(n => (judgeX + (n.time - currentTime) * noteSpeed) > -20);
            previewAnimId = requestAnimationFrame(loop);
        }
        loop();
    }
    
    function stopPreview() {
        previewIsPlaying = false;
        cancelAnimationFrame(previewAnimId);
        if (audioSourceNode) try { audioSourceNode.stop(); } catch(e) {}
        showMode('main-menu');
    }

    // ▼▼▼ この関数を修正 ▼▼▼
     function showExportMode() {
        showMode('export-mode');

        // テキストエリアと変数名を更新する内部関数
        function updateExportText() {
            // 1. 変数名入力欄から値を取得
            const variableName = exportVariableNameInput.value || 'manualChart';
            
            const finalChart = [];
            currentChart.sort((a, b) => a.time - b.time);
            
            currentChart.forEach(note => {
                finalChart.push({ time: note.time, key: note.key, isTeacherNote: true });
                finalChart.push({ time: note.time + playerOffset, key: note.key, isTeacherNote: false });
            });
            finalChart.sort((a, b) => a.time - b.time);
            
            const chartJsonString = JSON.stringify(finalChart, null, 2);
            
            // 2. 「const [変数名] = [データ];」という完全な文字列を組み立てる
            const fullText = `const ${variableName} = ${chartJsonString};`;

            // 3. 組み立てた文字列をtextareaに設定
            exportTextarea.value = fullText;
        }
        
        // 4. 変数名が変更されたら、リアルタイムでテキストエリアを更新する
        exportVariableNameInput.addEventListener('input', updateExportText);
        
        // 書き出し画面が表示された瞬間に、最新の譜面データでテキストを生成・表示
        updateExportText();
    }
});