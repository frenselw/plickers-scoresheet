// Plickers 成績統計工具 - 主要應用邏輯

const dropZone = document.getElementById('drop-zone');
const fileInput = document.getElementById('file-input');
const uploadBtn = document.getElementById('upload-btn');
const resultContainer = document.getElementById('result-container');
const fileControls = document.getElementById('file-controls');
const fileCount = document.getElementById('file-count');
const clearBtn = document.getElementById('clear-btn');

let processedData = [];
let aggregatedData = {};
let loadedFiles = new Set(); // Track loaded files to prevent duplicates
let currentTabIndex = 0; // Track current tab index for incremental addition

// Column selection state - each tab maintains its own state
let tabColumnStates = {}; // Object to store column states per tab

// Initialize default column states
function getDefaultColumnStates() {
    return {
        answered: true,
        score: false,
        correct: false
    };
}

// Get column states for a specific tab
function getColumnStates(tabIndex) {
    if (!tabColumnStates[tabIndex]) {
        tabColumnStates[tabIndex] = getDefaultColumnStates();
    }
    return tabColumnStates[tabIndex];
}

function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, char => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
    }[char]));
}

function getFileKey(file) {
    return `${file.name}:${file.size}:${file.lastModified}`;
}

function escapeSpreadsheetFormula(value) {
    if (typeof value !== 'string') return value;
    return /^[\s]*[=+\-@]/.test(value) ? `'${value}` : value;
}

function formatClipboardCell(value) {
    return escapeSpreadsheetFormula(String(value ?? '').replace(/[\t\r\n]+/g, ' '));
}

function safeFileName(value) {
    return String(value || 'Plickers')
        .replace(/[\x00-\x1f\x7f-\x9f<>:"/\\|?*\u202a-\u202e]/g, '_')
        .slice(0, 120);
}

// 初始化事件監聽器
function initializeEventListeners() {
    uploadBtn.addEventListener('click', () => fileInput.click());
    dropZone.addEventListener('click', (e) => {
        if (e.target.id === 'upload-btn') return;
        fileInput.click();
    });
    
    fileInput.addEventListener('change', (e) => {
        if (e.target.files.length > 0) addFilesIncrementally(e.target.files);
    });
    
    dropZone.addEventListener('dragover', (e) => {
        e.preventDefault();
        dropZone.classList.add('dragover');
    });
    
    dropZone.addEventListener('dragleave', (e) => {
        e.preventDefault();
        dropZone.classList.remove('dragover');
    });
    
    dropZone.addEventListener('drop', (e) => {
        e.preventDefault();
        dropZone.classList.remove('dragover');
        if (e.dataTransfer.files.length > 0) addFilesIncrementally(e.dataTransfer.files);
    });
    
    // 清除按鈕事件
    clearBtn.addEventListener('click', clearAllFiles);
    
    // 使用事件委託處理標籤切換 - 這樣可以處理動態添加的標籤
    resultContainer.addEventListener('click', (e) => {
        if (e.target.classList.contains('tab-btn')) {
            const tabIndex = e.target.dataset.tabIndex;
            
            // 更新標籤按鈕狀態
            document.querySelectorAll('.tab-btn').forEach(btn => {
                btn.classList.remove('active');
            });
            e.target.classList.add('active');
            
            // 更新標籤內容顯示
            document.querySelectorAll('.tab-panel').forEach(panel => {
                panel.classList.remove('active');
            });
            const targetPanel = document.querySelector(`.tab-panel[data-tab-index="${tabIndex}"]`);
            if (targetPanel) {
                targetPanel.classList.add('active');
            }
        }
    });
}

// 初始化結果容器（第一次載入時）
function initializeResultContainer() {
    if (resultContainer.children.length === 0) {
        const tabNav = document.createElement('div');
        tabNav.className = 'tabs-nav';

        const tabContent = document.createElement('div');
        tabContent.className = 'tabs-content';

        resultContainer.append(tabNav, tabContent);
        
        // 創建綜合統計標籤
        createSummaryTab(tabNav, tabContent);
    }
}

// 增量添加檔案
async function addFilesIncrementally(files) {
    initializeResultContainer();
    
    const tabNav = resultContainer.querySelector('.tabs-nav');
    const tabContent = resultContainer.querySelector('.tabs-content');
    
    let newFilesAdded = false;
    
    // 處理每個檔案
    for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const fileKey = getFileKey(file);
        
        // 檢查是否已載入過此檔案
        if (loadedFiles.has(fileKey)) {
            displayMessage(`檔案 "${file.name}" 已經載入過，跳過重複檔案`, document.body, 'warning');
            continue;
        }
        
        loadedFiles.add(fileKey);
        newFilesAdded = true;
        currentTabIndex++;
        
        const tabButton = document.createElement('button');
        tabButton.className = 'tab-btn';
        tabButton.textContent = file.name;
        tabButton.dataset.tabIndex = currentTabIndex;
        
        if (file.name.length > 15) {
            tabButton.classList.add('long-filename');
        }

        const tabPanel = document.createElement('div');
        tabPanel.className = 'tab-panel';
        tabPanel.dataset.tabIndex = currentTabIndex;

        tabNav.appendChild(tabButton);
        tabContent.appendChild(tabPanel);

        try {
            const jsonData = await processSingleFile(file);
            processedData[currentTabIndex] = jsonData;
            displayFileResult(jsonData, tabPanel, currentTabIndex, file.name);
            
            // 更新綜合統計
            updateAggregatedData(jsonData);
            
            // 顯示成功訊息
            displayMessage(`檔案 "${file.name}" 載入成功`, document.body, 'success');
        } catch (error) {
            processedData[currentTabIndex] = null;
            displayMessage(error.message, tabPanel, 'error');
            tabButton.classList.add('error-tab');
            loadedFiles.delete(fileKey); // 移除失敗的檔案記錄
        }
    }
    
    if (newFilesAdded) {
        // 更新綜合統計
        displayAggregatedResults();
        
        // 更新檔案控制區域
        updateFileControls();
        
        // 切換到綜合統計標籤
        switchToTab('0');
    }
}

// 更新檔案控制區域
function updateFileControls() {
    const fileCountValue = loadedFiles.size;
    fileCount.textContent = `已載入 ${fileCountValue} 個檔案`;
    fileControls.style.display = fileCountValue > 0 ? 'block' : 'none';
}

// 清除所有檔案
function clearAllFiles() {
    if (loadedFiles.size === 0) return;
    
    // 確認對話框
    if (!confirm('確定要清除所有已載入的檔案嗎？這將移除所有處理結果。')) {
        return;
    }
    
    // 重置所有資料
    processedData = [];
    aggregatedData = {};
    loadedFiles.clear();
    currentTabIndex = 0;
    
    // 清空結果容器
    resultContainer.innerHTML = '';
    
    // 隱藏檔案控制區域
    fileControls.style.display = 'none';
    
    // 顯示清除成功訊息
    displayMessage('所有檔案已清除', document.body, 'success');
}

// 切換到指定標籤
function switchToTab(tabIndex) {
    const tabButtons = document.querySelectorAll('.tab-btn');
    const tabPanels = document.querySelectorAll('.tab-panel');
    
    tabButtons.forEach(btn => {
        btn.classList.remove('active');
        if (btn.dataset.tabIndex === tabIndex) {
            btn.classList.add('active');
        }
    });
    
    tabPanels.forEach(panel => {
        panel.classList.remove('active');
        if (panel.dataset.tabIndex === tabIndex) {
            panel.classList.add('active');
        }
    });
}

// 處理上傳的檔案（保留原有功能以備不時之需）
async function handleFiles(files) {
    // 清除現有資料
    clearAllFiles();
    
    // 初始化容器
    initializeResultContainer();
    
    // 使用增量添加功能
    await addFilesIncrementally(files);
}

// 創建綜合統計標籤
function createSummaryTab(tabNav, tabContent) {
    const summaryTabButton = document.createElement('button');
    summaryTabButton.className = 'tab-btn active';
    summaryTabButton.textContent = '綜合統計';
    summaryTabButton.dataset.tabIndex = '0';
    
    const summaryTabPanel = document.createElement('div');
    summaryTabPanel.className = 'tab-panel active';
    summaryTabPanel.dataset.tabIndex = '0';
    
    tabNav.appendChild(summaryTabButton);
    tabContent.appendChild(summaryTabPanel);
}

// 處理單個檔案
function processSingleFile(file) {
    return new Promise((resolve, reject) => {
        Papa.parse(file, {
            encoding: 'UTF-8',
            complete: function(results) {
                try {
                    const data = results.data;
                    if (data.length < 7) {
                        throw new Error(`檔案 "${file.name}" 格式不正確，資料行數不足`);
                    }
                    
                    const processedRows = [];
                    
                    // 跳過前6行，處理學生資料
                    for (let i = 6; i < data.length; i++) {
                        const row = data[i];
                        if (!row || row.length < 6) continue;
                        
                        const cardNumber = row[0] ? row[0].trim() : '';
                        const firstName = row[1] ? row[1].trim() : '';
                        const score = row[3] ? row[3].trim() : '';
                        const correct = row[4] ? row[4].trim() : '';
                        const answered = row[5] ? row[5].trim() : '';
                        
                        // 檢查是否為Guest用戶
                        if (!cardNumber || !firstName || firstName.includes('Guest')) {
                            continue;
                        }
                        
                        // 提取各欄位資料
                        const answeredCount = parseInt(answered) || 0;
                        const correctCount = parseInt(correct) || 0;
                        const scoreValue = score.replace('%', ''); // 移除百分比符號
                        
                        processedRows.push({
                            cardNumber: cardNumber,
                            firstName: firstName,
                            answered: answeredCount,
                            correct: correctCount,
                            score: scoreValue,
                            fileName: file.name
                        });
                    }
                    
                    if (processedRows.length === 0) {
                        throw new Error(`檔案 "${file.name}" 中找不到有效的學生資料`);
                    }
                    
                    // 按卡號排序
                    processedRows.sort((a, b) => {
                        const cardA = parseInt(a.cardNumber) || 0;
                        const cardB = parseInt(b.cardNumber) || 0;
                        return cardA - cardB;
                    });
                    
                    resolve(processedRows);
                } catch (error) {
                    reject(error);
                }
            },
            error: function(error) {
                reject(new Error(`讀取檔案 "${file.name}" 時發生錯誤: ${error.message}`));
            }
        });
    });
}

// 更新綜合統計資料
function updateAggregatedData(fileData) {
    fileData.forEach(student => {
        const key = `${student.cardNumber}_${student.firstName}`;
        
        if (!aggregatedData[key]) {
            aggregatedData[key] = {
                cardNumber: student.cardNumber,
                firstName: student.firstName,
                totalAnswered: 0,
                totalCorrect: 0,
                totalScore: 0,
                scoreCount: 0,
                fileCount: 0,
                files: []
            };
        }
        
        aggregatedData[key].totalAnswered += student.answered;
        aggregatedData[key].totalCorrect += student.correct;
        
        // 處理分數聚合（計算平均分）
        if (student.score && !isNaN(student.score)) {
            aggregatedData[key].totalScore += parseFloat(student.score);
            aggregatedData[key].scoreCount += 1;
        }
        
        aggregatedData[key].fileCount += 1;
        if (!aggregatedData[key].files.includes(student.fileName)) {
            aggregatedData[key].files.push(student.fileName);
        }
    });
}

// 顯示檔案處理結果
function displayFileResult(data, panelElement, tabIndex, fileName) {
    const stats = calculateFileStats(data);
    
    panelElement.innerHTML = `
        <div class="stats-container">
            <div class="stat-card">
                <h3>檔案名稱</h3>
                <p class="value" style="font-size: 1em;">${escapeHtml(fileName)}</p>
            </div>
            <div class="stat-card">
                <h3>學生人數</h3>
                <p class="value">${stats.studentCount}</p>
            </div>
            <div class="stat-card">
                <h3>總答題次數</h3>
                <p class="value">${stats.totalAnswered}</p>
            </div>
            <div class="stat-card">
                <h3>平均答題次數</h3>
                <p class="value">${stats.averageAnswered.toFixed(1)}</p>
            </div>
        </div>
        
        <div class="column-controls" data-tab="${tabIndex}">
            <span>顯示欄位：</span>
            <label><input type="checkbox" data-column="answered" checked> 答題次數</label>
            <label><input type="checkbox" data-column="score"> 分數</label>
            <label><input type="checkbox" data-column="correct"> 正確數</label>
        </div>
        
        <div class="action-buttons-container">
            <span>排序方式：</span>
            <button class="action-btn sort-btn sort-active" data-sort-by="cardNumber" data-tab="${tabIndex}">按卡號</button>
            <button class="action-btn sort-btn" data-sort-by="firstName" data-tab="${tabIndex}">按姓名</button>
            <button class="action-btn sort-btn" data-sort-by="answered" data-tab="${tabIndex}">按答題次數</button>
            <button class="action-btn sort-btn" data-sort-by="score" data-tab="${tabIndex}" style="display: none;">按分數</button>
            <button class="action-btn sort-btn" data-sort-by="correct" data-tab="${tabIndex}" style="display: none;">按正確數</button>
            <span style="flex-grow: 1;"></span>
            <button class="action-btn copy-btn" data-tab="${tabIndex}">複製資料</button>
            <button class="action-btn primary export-btn" data-tab="${tabIndex}">導出 Excel</button>
        </div>
        
        <table class="result-table">
            <thead>
                <tr id="table-header-${tabIndex}">
                    <!-- 動態生成標題行 -->
                </tr>
            </thead>
            <tbody id="table-body-${tabIndex}">
            </tbody>
        </table>
    `;
    
    updateTableBody(panelElement, data);
    setupFileActionButtons(panelElement, tabIndex, data, fileName);
}

// 顯示綜合統計結果
function displayAggregatedResults() {
    const summaryPanel = document.querySelector('.tab-panel[data-tab-index="0"]');
    if (!summaryPanel) return;
    
    const aggregatedArray = Object.values(aggregatedData);
    const stats = calculateAggregatedStats(aggregatedArray);
    
    summaryPanel.innerHTML = `
        <div class="stats-container">
            <div class="stat-card">
                <h3>總學生人數</h3>
                <p class="value">${stats.totalStudents}</p>
            </div>
            <div class="stat-card">
                <h3>處理檔案數</h3>
                <p class="value">${stats.fileCount}</p>
            </div>
            <div class="stat-card">
                <h3>總答題次數</h3>
                <p class="value">${stats.totalAnswered}</p>
            </div>
            <div class="stat-card">
                <h3>平均答題次數</h3>
                <p class="value">${stats.averageAnswered.toFixed(1)}</p>
            </div>
        </div>
        
        <div class="column-controls" data-tab="0">
            <span>顯示欄位：</span>
            <label><input type="checkbox" data-column="answered" checked> 總答題次數</label>
            <label><input type="checkbox" data-column="score"> 平均分數</label>
            <label><input type="checkbox" data-column="correct"> 總正確數</label>
        </div>
        
        <div class="action-buttons-container">
            <span>排序方式：</span>
            <button class="action-btn sort-btn sort-active" data-sort-by="cardNumber" data-tab="0">按卡號</button>
            <button class="action-btn sort-btn" data-sort-by="firstName" data-tab="0">按姓名</button>
            <button class="action-btn sort-btn" data-sort-by="totalAnswered" data-tab="0">按總答題次數</button>
            <button class="action-btn sort-btn" data-sort-by="averageScore" data-tab="0" style="display: none;">按平均分數</button>
            <button class="action-btn sort-btn" data-sort-by="totalCorrect" data-tab="0" style="display: none;">按總正確數</button>
            <span style="flex-grow: 1;"></span>
            <button class="action-btn copy-btn" data-tab="0">複製資料</button>
            <button class="action-btn primary export-btn" data-tab="0">導出 Excel</button>
        </div>
        
        <table class="result-table">
            <thead>
                <tr id="table-header-0">
                    <!-- 動態生成標題行 -->
                </tr>
            </thead>
            <tbody id="table-body-0">
            </tbody>
        </table>
    `;
    
    updateAggregatedTableBody(summaryPanel, aggregatedArray);
    setupAggregatedActionButtons(summaryPanel, aggregatedArray);
}

// 計算檔案統計資料
function calculateFileStats(data) {
    const studentCount = data.length;
    const totalAnswered = data.reduce((sum, student) => sum + student.answered, 0);
    const averageAnswered = studentCount > 0 ? totalAnswered / studentCount : 0;
    
    return { studentCount, totalAnswered, averageAnswered };
}

// 計算綜合統計資料
function calculateAggregatedStats(data) {
    const totalStudents = data.length;
    const fileCount = new Set(data.flatMap(student => student.files)).size;
    const totalAnswered = data.reduce((sum, student) => sum + student.totalAnswered, 0);
    const averageAnswered = totalStudents > 0 ? totalAnswered / totalStudents : 0;
    
    return { totalStudents, fileCount, totalAnswered, averageAnswered };
}


// 統一更新排序按鈕顯示函數
function updateSortButtonsVisibility(panelElement, tabIndex) {
    const sortButtons = panelElement.querySelectorAll('.sort-btn');
    const columnStates = getColumnStates(tabIndex);
    
    sortButtons.forEach(btn => {
        const sortBy = btn.dataset.sortBy;
        
        // 處理綜合統計的特殊情況
        if (tabIndex === '0') {
            // 綜合統計標籤的特殊處理
            if (sortBy === 'totalAnswered') {
                btn.style.display = columnStates.answered ? 'inline-block' : 'none';
            } else if (sortBy === 'averageScore' || sortBy === 'totalCorrect') {
                const baseColumn = sortBy.replace('average', '').replace('total', '').toLowerCase();
                btn.style.display = columnStates[baseColumn] ? 'inline-block' : 'none';
            }
        } else {
            // 個別檔案標籤的處理
            if (sortBy === 'answered' || sortBy === 'score' || sortBy === 'correct') {
                btn.style.display = columnStates[sortBy] ? 'inline-block' : 'none';
            }
        }
    });
}

// 生成表格標題行
function generateTableHeaders(tabIndex) {
    const columnStates = getColumnStates(tabIndex);
    const headers = ['卡號', '姓名'];
    
    if (tabIndex === '0') {
        // 綜合統計標籤
        if (columnStates.answered) headers.push('總答題次數');
        if (columnStates.score) headers.push('平均分數');
        if (columnStates.correct) headers.push('總正確數');
        headers.push('出現檔案數'); // 始終顯示此欄位
    } else {
        // 個別檔案標籤
        if (columnStates.answered) headers.push('答題次數');
        if (columnStates.score) headers.push('分數');
        if (columnStates.correct) headers.push('正確數');
    }
    
    const headerRow = document.getElementById(`table-header-${tabIndex}`);
    if (headerRow) {
        headerRow.innerHTML = headers.map(header => `<th>${header}</th>`).join('');
    }
}

// 生成表格行內容
function generateTableRow(student, tabIndex) {
    const columnStates = getColumnStates(tabIndex);
    const cells = [student.cardNumber, student.firstName];
    
    if (tabIndex === '0') {
        // 綜合統計標籤
        if (columnStates.answered) cells.push(student.totalAnswered);
        if (columnStates.score) {
            const avgScore = student.scoreCount > 0 ? 
                (student.totalScore / student.scoreCount).toFixed(1) : '-';
            cells.push(avgScore);
        }
        if (columnStates.correct) cells.push(student.totalCorrect);
        cells.push(student.fileCount); // 始終顯示此欄位
    } else {
        // 個別檔案標籤
        if (columnStates.answered) cells.push(student.answered);
        if (columnStates.score) cells.push(student.score);
        if (columnStates.correct) cells.push(student.correct);
    }
    
    return cells.map(cell => `<td>${escapeHtml(cell)}</td>`).join('');
}

// 更新表格內容
function updateTableBody(panelElement, data) {
    const tabIndex = panelElement.querySelector('.column-controls').dataset.tab;
    const tbody = document.getElementById(`table-body-${tabIndex}`);
    
    if (!tbody) return;

    // 生成標題行
    generateTableHeaders(tabIndex);
    
    // 生成表格內容
    tbody.innerHTML = '';

    data.forEach(student => {
        const tr = document.createElement('tr');
        tr.innerHTML = generateTableRow(student, tabIndex);
        tbody.appendChild(tr);
    });
    
    // 更新排序按鈕顯示
    updateSortButtonsVisibility(panelElement, tabIndex);
}

// 更新綜合統計表格內容
function updateAggregatedTableBody(panelElement, data) {
    const tbody = document.getElementById('table-body-0');
    if (!tbody) return;

    // 生成標題行
    generateTableHeaders('0');
    
    // 生成表格內容
    tbody.innerHTML = '';

    data.forEach(student => {
        const tr = document.createElement('tr');
        tr.innerHTML = generateTableRow(student, '0');
        tbody.appendChild(tr);
    });
    
    // 更新排序按鈕顯示
    updateSortButtonsVisibility(panelElement, '0');
}

// 設置檔案操作按鈕
function setupFileActionButtons(panelElement, tabIndex, data, fileName) {
    const sortButtons = panelElement.querySelectorAll('.sort-btn');
    const copyBtn = panelElement.querySelector('.copy-btn');
    const exportBtn = panelElement.querySelector('.export-btn');
    const columnCheckboxes = panelElement.querySelectorAll('.column-controls input[type="checkbox"]');
    
    // 設置初始欄位狀態
    const columnStates = getColumnStates(tabIndex);
    columnCheckboxes.forEach(checkbox => {
        const column = checkbox.dataset.column;
        checkbox.checked = columnStates[column];
    });
    
    // 欄位選擇事件
    columnCheckboxes.forEach(checkbox => {
        checkbox.addEventListener('change', (e) => {
            const column = e.target.dataset.column;
            const columnStates = getColumnStates(tabIndex);
            columnStates[column] = e.target.checked;
            
            // 更新表格顯示
            updateTableBody(panelElement, data);
        });
    });
    
    // 排序按鈕事件
    sortButtons.forEach(btn => {
        btn.addEventListener('click', (e) => {
            if (e.target.classList.contains('sort-active')) return;
            
            const sortBy = e.target.dataset.sortBy;
            
            // 更新排序狀態
            panelElement.querySelectorAll('.sort-btn').forEach(b => b.classList.remove('sort-active'));
            e.target.classList.add('sort-active');
            
            // 執行排序
            const sortedData = [...data].sort((a, b) => {
                switch (sortBy) {
                    case 'cardNumber':
                        return parseInt(a.cardNumber) - parseInt(b.cardNumber);
                    case 'firstName':
                        return a.firstName.localeCompare(b.firstName, 'zh-Hant');
                    case 'answered':
                        return b.answered - a.answered;
                    case 'score':
                        return parseFloat(b.score) - parseFloat(a.score);
                    case 'correct':
                        return b.correct - a.correct;
                    default:
                        return 0;
                }
            });
            
            // 存儲排序後的數據供複製功能使用
            panelElement.sortedData = sortedData;
            updateTableBody(panelElement, sortedData);
        });
    });
    
    // 複製按鈕事件
    if (copyBtn) {
        copyBtn.addEventListener('click', () => {
            const columnStates = getColumnStates(tabIndex);
            // 使用存儲的排序數據，如果沒有則使用原始數據
            const currentData = panelElement.sortedData || data;
            
            // 根據選擇的欄位生成標題行
            const headers = ['卡號', '姓名'];
            if (columnStates.answered) headers.push('答題次數');
            if (columnStates.score) headers.push('分數');
            if (columnStates.correct) headers.push('正確數');
            
            const header = headers.join('\t');
            const dataRows = currentData.map(student => {
                const cells = [student.cardNumber, student.firstName];
                if (columnStates.answered) cells.push(student.answered);
                if (columnStates.score) cells.push(student.score);
                if (columnStates.correct) cells.push(student.correct);
                return cells.map(formatClipboardCell).join('\t');
            }).join('\n');
            
            const text = `${header}\n${dataRows}`;
            copyToClipboard(text, copyBtn);
        });
    }
    
    // 導出按鈕事件
    if (exportBtn) {
        exportBtn.addEventListener('click', () => {
            // 使用存儲的排序數據，如果沒有則使用原始數據
            const currentData = panelElement.sortedData || data;
            exportToExcel(currentData, `${fileName}_統計結果`, tabIndex);
        });
    }
}

// 設置綜合統計操作按鈕
function setupAggregatedActionButtons(panelElement, data) {
    const sortButtons = panelElement.querySelectorAll('.sort-btn');
    const copyBtn = panelElement.querySelector('.copy-btn');
    const exportBtn = panelElement.querySelector('.export-btn');
    const columnCheckboxes = panelElement.querySelectorAll('.column-controls input[type="checkbox"]');
    
    // 設置初始欄位狀態
    const columnStates = getColumnStates('0');
    columnCheckboxes.forEach(checkbox => {
        const column = checkbox.dataset.column;
        checkbox.checked = columnStates[column];
    });
    
    // 欄位選擇事件
    columnCheckboxes.forEach(checkbox => {
        checkbox.addEventListener('change', (e) => {
            const column = e.target.dataset.column;
            const columnStates = getColumnStates('0');
            columnStates[column] = e.target.checked;
            
            // 更新表格顯示
            updateAggregatedTableBody(panelElement, data);
        });
    });
    
    // 排序按鈕事件
    sortButtons.forEach(btn => {
        btn.addEventListener('click', (e) => {
            if (e.target.classList.contains('sort-active')) return;
            
            const sortBy = e.target.dataset.sortBy;
            
            // 更新排序狀態
            panelElement.querySelectorAll('.sort-btn').forEach(b => b.classList.remove('sort-active'));
            e.target.classList.add('sort-active');
            
            // 執行排序
            const sortedData = [...data].sort((a, b) => {
                switch (sortBy) {
                    case 'cardNumber':
                        return parseInt(a.cardNumber) - parseInt(b.cardNumber);
                    case 'firstName':
                        return a.firstName.localeCompare(b.firstName, 'zh-Hant');
                    case 'totalAnswered':
                        return b.totalAnswered - a.totalAnswered;
                    case 'averageScore':
                        const avgA = a.scoreCount > 0 ? a.totalScore / a.scoreCount : 0;
                        const avgB = b.scoreCount > 0 ? b.totalScore / b.scoreCount : 0;
                        return avgB - avgA;
                    case 'totalCorrect':
                        return b.totalCorrect - a.totalCorrect;
                    default:
                        return 0;
                }
            });
            
            // 存儲排序後的數據供複製功能使用
            panelElement.sortedData = sortedData;
            updateAggregatedTableBody(panelElement, sortedData);
        });
    });
    
    // 複製按鈕事件
    if (copyBtn) {
        copyBtn.addEventListener('click', () => {
            const columnStates = getColumnStates('0');
            // 使用存儲的排序數據，如果沒有則使用原始數據
            const currentData = panelElement.sortedData || data;
            
            // 根據選擇的欄位生成標題行
            const headers = ['卡號', '姓名'];
            if (columnStates.answered) headers.push('總答題次數');
            if (columnStates.score) headers.push('平均分數');
            if (columnStates.correct) headers.push('總正確數');
            headers.push('出現檔案數'); // 始終包含此欄位
            
            const header = headers.join('\t');
            const dataRows = currentData.map(student => {
                const cells = [student.cardNumber, student.firstName];
                if (columnStates.answered) cells.push(student.totalAnswered);
                if (columnStates.score) {
                    const avgScore = student.scoreCount > 0 ? 
                        (student.totalScore / student.scoreCount).toFixed(1) : '-';
                    cells.push(avgScore);
                }
                if (columnStates.correct) cells.push(student.totalCorrect);
                cells.push(student.fileCount);
                return cells.map(formatClipboardCell).join('\t');
            }).join('\n');
            
            const text = `${header}\n${dataRows}`;
            copyToClipboard(text, copyBtn);
        });
    }
    
    // 導出按鈕事件
    if (exportBtn) {
        exportBtn.addEventListener('click', () => {
            // 使用存儲的排序數據，如果沒有則使用原始數據
            const currentData = panelElement.sortedData || data;
            exportAggregatedToExcel(currentData);
        });
    }
}

// 複製到剪貼簿
function copyToClipboard(text, buttonElement) {
    const textArea = document.createElement('textarea');
    textArea.value = text;
    textArea.style.position = 'fixed';
    textArea.style.top = '-9999px';
    document.body.appendChild(textArea);
    textArea.select();
    
    try {
        document.execCommand('copy');
        const originalText = buttonElement.textContent;
        buttonElement.textContent = '已複製！';
        buttonElement.classList.add('copied');
        setTimeout(() => {
            buttonElement.textContent = originalText;
            buttonElement.classList.remove('copied');
        }, 2000);
    } catch (err) {
        console.error('複製失敗:', err);
        buttonElement.textContent = '複製失敗';
    } finally {
        document.body.removeChild(textArea);
    }
}

// 導出綜合統計到Excel
function exportAggregatedToExcel(data) {
    try {
        const columnStates = getColumnStates('0');
        // 準備Excel資料
        const wsData = [];
        
        // 根據選擇的欄位動態生成標題行
        const headers = ['卡號', '姓名'];
        if (columnStates.answered) headers.push('總答題次數');
        if (columnStates.score) headers.push('平均分數');
        if (columnStates.correct) headers.push('總正確數');
        headers.push('出現檔案數'); // 始終包含此欄位
        
        wsData.push(headers);
        
        // 添加資料行
        data.forEach(student => {
            const row = [student.cardNumber, student.firstName];
            if (columnStates.answered) row.push(student.totalAnswered);
            if (columnStates.score) {
                const avgScore = student.scoreCount > 0 ? 
                    (student.totalScore / student.scoreCount).toFixed(1) : '-';
                row.push(avgScore);
            }
            if (columnStates.correct) row.push(student.totalCorrect);
            row.push(student.fileCount);
            wsData.push(row.map(escapeSpreadsheetFormula));
        });
        
        // 創建工作簿
        const wb = XLSX.utils.book_new();
        const ws = XLSX.utils.aoa_to_sheet(wsData);
        
        // 設置列寬
        const colWidths = [
            { wch: 10 }, // 卡號
            { wch: 15 }, // 姓名
            { wch: 12 }, // 總答題次數
            { wch: 12 }, // 平均分數
            { wch: 12 }, // 總正確數
            { wch: 12 }  // 出現檔案數
        ];
        ws['!cols'] = colWidths.slice(0, wsData[0].length);
        
        XLSX.utils.book_append_sheet(wb, ws, '綜合統計');
        
        // 下載檔案
        const timestamp = new Date().toISOString().slice(0, 19).replace(/[:-]/g, '');
        const exportFileName = `Plickers_綜合統計結果_${timestamp}.xlsx`;
        XLSX.writeFile(wb, exportFileName);
        
        displayMessage(`Excel 檔案已成功導出: ${exportFileName}`, document.body, 'success');
        
    } catch (error) {
        displayMessage(`導出 Excel 時發生錯誤: ${error.message}`, document.body, 'error');
    }
}

// 導出到Excel
function exportToExcel(data, fileName, tabIndex) {
    try {
        const columnStates = getColumnStates(tabIndex);
        // 準備Excel資料
        const wsData = [];
        
        // 根據選擇的欄位動態生成標題行
        const headers = ['卡號', '姓名'];
        if (columnStates.answered) headers.push('答題次數');
        if (columnStates.score) headers.push('分數');
        if (columnStates.correct) headers.push('正確數');
        
        wsData.push(headers);
        
        data.forEach(student => {
            const row = [student.cardNumber, student.firstName];
            if (columnStates.answered) row.push(student.answered);
            if (columnStates.score) row.push(student.score);
            if (columnStates.correct) row.push(student.correct);
            wsData.push(row.map(escapeSpreadsheetFormula));
        });
        
        // 創建工作簿
        const wb = XLSX.utils.book_new();
        const ws = XLSX.utils.aoa_to_sheet(wsData);
        
        // 設置列寬
        const colWidths = [
            { wch: 10 }, // 卡號
            { wch: 15 }, // 姓名
            { wch: 12 }, // 答題次數
            { wch: 12 }, // 分數
            { wch: 12 }  // 正確數
        ];
        ws['!cols'] = colWidths.slice(0, wsData[0].length);
        
        XLSX.utils.book_append_sheet(wb, ws, '統計結果');
        
        // 下載檔案
        const timestamp = new Date().toISOString().slice(0, 19).replace(/[:-]/g, '');
        const exportFileName = `${safeFileName(fileName)}_${timestamp}.xlsx`;
        XLSX.writeFile(wb, exportFileName);
        
        displayMessage(`Excel 檔案已成功導出: ${exportFileName}`, document.body, 'success');
        
    } catch (error) {
        displayMessage(`導出 Excel 時發生錯誤: ${error.message}`, document.body, 'error');
    }
}

// 顯示訊息
function displayMessage(message, containerElement, type = 'error') {
    const messageDiv = document.createElement('div');
    messageDiv.className = `message ${type}`;
    messageDiv.textContent = message;
    
    if (containerElement === document.body) {
        messageDiv.style.position = 'fixed';
        messageDiv.style.top = '20px';
        messageDiv.style.right = '20px';
        messageDiv.style.zIndex = '9999';
        messageDiv.style.maxWidth = '400px';
    }
    
    containerElement.appendChild(messageDiv);
    
    // 自動移除訊息
    setTimeout(() => {
        if (messageDiv.parentNode) {
            messageDiv.parentNode.removeChild(messageDiv);
        }
    }, 5000);
}


// Tutorial System - Simplified single page
const tutorialContent = {
    title: "使用教學",
    content: `
        <h4>🎯 快速上手指南</h4>
        <p><strong>Plickers 成績統計工具</strong>幫助您快速分析多個 CSV 檔案的學生成績。</p>
        
        <div class="tutorial-highlight">
            <strong>📁 上傳檔案</strong><br>
            • 拖拽 CSV 檔案到上傳區域<br>
            • 或點擊「選擇檔案」按鈕<br>
            • 支援多個檔案同時上傳
        </div>
        
        <div class="tutorial-highlight">
            <strong>📊 欄位選擇</strong><br>
            • <strong>答題次數：</strong>學生回答問題的總次數<br>
            • <strong>分數：</strong>學生的答題分數（百分比）<br>
            • <strong>正確數：</strong>學生答對的題目數量<br>
            • 勾選即可即時更新表格顯示
        </div>
        
        <div class="tutorial-highlight">
            <strong>🔄 排序與分析</strong><br>
            • 按卡號、姓名或成績排序<br>
            • 綜合統計查看所有檔案匯總<br>
            • 個別檔案查看詳細數據
        </div>
        
        <div class="tutorial-highlight">
            <strong>📋 匯出結果</strong><br>
            • 複製到剪貼簿直接貼到 Excel<br>
            • 導出 Excel 檔案含時間戳記<br>
            • 只會匯出您選擇的欄位
        </div>
        
        <p style="margin-top: 20px;"><strong>💡 提示：</strong>系統會自動跳過重複檔案，支援中文姓名排序。</p>
    `
};

let currentTutorialStep = 0;
let tutorialActive = false;

// Tutorial functions
function initializeTutorial() {
    const helpBtn = document.getElementById('help-btn');
    const tutorialOverlay = document.getElementById('tutorial-overlay');
    const tutorialClose = document.getElementById('tutorial-close');

    // Help button click
    helpBtn.addEventListener('click', startTutorial);

    // Close button click
    tutorialClose.addEventListener('click', closeTutorial);

    // Close on overlay click
    tutorialOverlay.addEventListener('click', (e) => {
        if (e.target === tutorialOverlay) {
            closeTutorial();
        }
    });

    // Keyboard navigation
    document.addEventListener('keydown', (e) => {
        if (!tutorialActive) return;
        
        if (e.key === 'Escape') {
            closeTutorial();
        }
    });

    // Removed automatic tutorial display for first-time users
    // Tutorial will only show when user explicitly clicks the help button
}

function startTutorial() {
    currentTutorialStep = 0;
    tutorialActive = true;
    const tutorialOverlay = document.getElementById('tutorial-overlay');
    tutorialOverlay.classList.add('active');
    renderTutorialStep();
}

function closeTutorial() {
    tutorialActive = false;
    const tutorialOverlay = document.getElementById('tutorial-overlay');
    tutorialOverlay.classList.remove('active');
    removeHighlight();
    
    // Mark tutorial as completed
    localStorage.setItem('plickers-tutorial-completed', 'true');
}

function renderTutorialStep() {
    const content = document.getElementById('tutorial-content');

    // Update content
    content.innerHTML = `
        <div class="tutorial-step active">
            ${tutorialContent.content}
        </div>
    `;
}

function applyHighlight(selector) {
    const element = document.querySelector(selector);
    if (element) {
        element.classList.add('ui-highlight');
        element.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
}

function removeHighlight() {
    const highlighted = document.querySelectorAll('.ui-highlight');
    highlighted.forEach(element => {
        element.classList.remove('ui-highlight');
    });
}

// 初始化應用
document.addEventListener('DOMContentLoaded', () => {
    initializeEventListeners();
    initializeTutorial();
});
