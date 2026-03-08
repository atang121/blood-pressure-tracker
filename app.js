// 存储键名（仅用于前端显示缓存；真实会话由服务端 cookie 维护）
const CURRENT_USER_KEY = 'bp_current_user';

// 当前用户（显示用）
let currentUser = null;

// 记录缓存（来自服务端）
let recordsCache = [];

// 准实时轮询
let pollTimer = null;

// 图表实例
let bpChart = null;
let timeDistChart = null;

// 初始化应用
document.addEventListener('DOMContentLoaded', () => {
    checkLogin();
});

// 检查登录状态
async function checkLogin() {
    // 尝试用 cookie 会话向服务端拉取记录，以判断是否已登录
    try {
        const data = await fetchRecords({ limit: 1 });
        if (data?.username) {
            currentUser = { username: data.username };
            localStorage.setItem(CURRENT_USER_KEY, JSON.stringify(currentUser));
            await showMainPage();
            return;
        }
    } catch {
        // ignore
    }
    showLoginPage();
}

// 显示登录页面
function showLoginPage() {
    document.getElementById('loginPage').classList.remove('hidden');
    document.getElementById('mainPage').classList.add('hidden');

    initLoginForm();
}

// 显示主页面
async function showMainPage() {
    document.getElementById('loginPage').classList.add('hidden');
    document.getElementById('mainPage').classList.remove('hidden');

    document.getElementById('currentUsername').textContent = currentUser.username;
    const mobileUsername = document.getElementById('mobileUsername');
    if (mobileUsername) mobileUsername.textContent = currentUser.username;

    initTabs();
    initForm();
    initDateTime();
    initLogout();
    initClearData();

    // 初始化界面（先拉取服务端数据）；图表延迟到切到分析页时再创建
    await refreshRecords();
    renderRecordList();
    renderStats();
    ensureChartsReady();
    updateCharts();
}

// 初始化登录表单（避免重复绑定）
function initLoginForm() {
    const loginForm = document.getElementById('loginForm');
    if (!loginForm) return;
    if (loginForm.dataset.loginInit === '1') return;
    loginForm.dataset.loginInit = '1';

    const forgotForm = document.getElementById('forgotForm');
    const forgotPasswordLink = document.getElementById('forgotPasswordLink');
    const backToLoginLink = document.getElementById('backToLoginLink');

    loginForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const username = document.getElementById('username').value.trim();
        const password = document.getElementById('password').value;
        const email = document.getElementById('email')?.value?.trim() || '';

        if (!username || !password) {
            showToast('请输入用户名和密码');
            return;
        }

        login(username, password, email);
    });

    // 忘记密码按钮
    if (forgotPasswordLink) {
        forgotPasswordLink.addEventListener('click', (e) => {
            e.preventDefault();
            const loginForm = document.getElementById('loginForm');
            const forgotSection = document.getElementById('forgotPasswordSection');
            if (loginForm) loginForm.classList.add('hidden');
            if (forgotSection) forgotSection.classList.remove('hidden');
        });
    }

    // 返回登录按钮
    if (backToLoginLink) {
        backToLoginLink.addEventListener('click', (e) => {
            e.preventDefault();
            const loginForm = document.getElementById('loginForm');
            const forgotSection = document.getElementById('forgotPasswordSection');
            if (forgotSection) forgotSection.classList.add('hidden');
            if (loginForm) loginForm.classList.remove('hidden');
        });
    }

    if (forgotForm) {
        forgotForm.addEventListener('submit', (e) => {
            e.preventDefault();
            const email = document.getElementById('forgotAccount')?.value?.trim() || '';
            if (!email) {
                showToast('请输入邮箱');
                return;
            }
            requestForgotPassword(email);
        });
    }
}

// API 请求封装
async function apiFetch(path, init = {}) {
    const res = await fetch(path, {
        credentials: 'include',
        ...init,
        headers: {
            'Content-Type': 'application/json',
            ...(init.headers || {})
        }
    });
    let data = null;
    try {
        data = await res.json();
    } catch {
        // ignore
    }
    if (!res.ok) {
        const msg = data?.error || data?.message || '请求失败';
        const err = new Error(msg);
        err.status = res.status;
        throw err;
    }
    return data;
}

// 用户登录/注册（服务端）
async function login(username, password, email = '') {
    try {
        const data = await apiFetch('/api/auth/login', {
            method: 'POST',
            body: JSON.stringify({ username, password, email: email || undefined })
        });
        currentUser = { username: data.username || username };
        localStorage.setItem(CURRENT_USER_KEY, JSON.stringify(currentUser));
        showToast('登录成功！');
        await showMainPage();
    } catch (e) {
        showToast(e?.message || '登录失败');
    }
}

// 请求重置密码
async function requestForgotPassword(email) {
    try {
        const data = await apiFetch('/api/auth/forgot-password', {
            method: 'POST',
            body: JSON.stringify({ email })
        });
        showToast(data?.message || '已发送重置链接，请查收邮件');
        document.getElementById('forgotAccount').value = '';
    } catch (e) {
        showToast(e.message || '发送失败');
    }
}

// 用户退出
function initLogout() {
    const doLogout = async () => {
        try {
            await apiFetch('/api/auth/logout', { method: 'POST', body: JSON.stringify({}) });
        } catch {
            // ignore
        }
        localStorage.removeItem(CURRENT_USER_KEY);
        currentUser = null;
        recordsCache = [];
        stopPolling();
        showToast('已退出登录');
        showLoginPage();
    };
    const logout = document.getElementById('logoutBtn');
    if (logout) logout.addEventListener('click', doLogout);
    const logoutMobile = document.getElementById('logoutBtnMobile');
    if (logoutMobile) logoutMobile.addEventListener('click', doLogout);
}

async function fetchRecords({ limit } = {}) {
    const qs = limit ? `?limit=${encodeURIComponent(limit)}` : '';
    return apiFetch(`/api/records${qs}`, { method: 'GET' });
}

async function refreshRecords({ silent = false } = {}) {
    try {
        const data = await fetchRecords();
        recordsCache = Array.isArray(data.records) ? data.records : [];
        if (data?.username) {
            currentUser = { username: data.username };
            localStorage.setItem(CURRENT_USER_KEY, JSON.stringify(currentUser));
            document.getElementById('currentUsername').textContent = currentUser.username;
            const mobileUsername = document.getElementById('mobileUsername');
            if (mobileUsername) mobileUsername.textContent = currentUser.username;
        }
        return data;
    } catch (e) {
        if (!silent) showToast(e.message || '加载数据失败');
        // 若未登录则回到登录页
        if (e.status === 401) {
            localStorage.removeItem(CURRENT_USER_KEY);
            currentUser = null;
            recordsCache = [];
            stopPolling();
            showLoginPage();
        }
        throw e;
    }
}

function getRecords() {
    return recordsCache;
}

function startPolling() {
    if (pollTimer) return;
    pollTimer = setInterval(() => {
        refreshRecords({ silent: true }).then(() => {
            renderRecordList();
            renderStats();
            updateCharts();
        }).catch(() => {});
    }, 10000);
}

function stopPolling() {
    if (!pollTimer) return;
    clearInterval(pollTimer);
    pollTimer = null;
}

// 初始化标签页

function initTabs() {
    const tabs = document.querySelectorAll('.nav-item[data-tab]');
    const pages = document.querySelectorAll('.content-section');

    tabs.forEach(tab => {
        tab.addEventListener('click', () => {
            // 移除所有active类
            tabs.forEach(t => t.classList.remove('active'));
            pages.forEach(p => p.classList.remove('active'));

            // 添加active类
            tab.classList.add('active');
            const pageId = tab.dataset.tab;
            const targetPage = document.getElementById(pageId);
            if (targetPage) targetPage.classList.add('active');

            // 刷新对应页面
            if (pageId === 'list') {
                startPolling();
                refreshRecords({ silent: true }).then(() => {
                    renderRecordList();
                }).catch(() => {});
            } else if (pageId === 'analysis') {
                startPolling();
                ensureChartsReady();
                refreshRecords({ silent: true }).then(() => {
                    renderStats();
                    updateCharts();
                }).catch(() => {});
            } else {
                stopPolling();
            }
        });
    });
}

// 初始化日期时间选择器
function initDateTime() {
    const now = new Date();
    const datetimeInput = document.getElementById('datetime');
    const localISOTime = new Date(now.getTime() - (now.getTimezoneOffset() * 60000))
        .toISOString()
        .slice(0, 16);
    datetimeInput.value = localISOTime;
}

// 防止表单重复提交
let isSaving = false;

// 初始化表单（避免重复绑定导致多次提交）
function initForm() {
    const form = document.getElementById('recordForm');
    if (form.dataset.formInit === '1') return;
    form.dataset.formInit = '1';

    const medicationSelect = document.getElementById('medication');
    const hoursAfterGroup = document.getElementById('hoursAfterGroup');
    const hoursAfterInput = document.getElementById('hoursAfter');

    // 是否服药选择变化
    medicationSelect.addEventListener('change', () => {
        if (medicationSelect.value === 'yes') {
            hoursAfterGroup.style.display = 'block';
            hoursAfterInput.required = true;
        } else {
            hoursAfterGroup.style.display = 'none';
            hoursAfterInput.required = false;
            hoursAfterInput.value = '';
        }
    });

    // 表单提交（防止重复提交）
    form.addEventListener('submit', (e) => {
        e.preventDefault();
        if (isSaving) return;
        saveRecord();
    });
}

// 保存记录
function saveRecord() {
    if (isSaving) return;
    isSaving = true;
    const submitBtn = document.querySelector('#recordForm button[type="submit"]');
    if (submitBtn) submitBtn.disabled = true;

    try {
        const datetime = document.getElementById('datetime').value;
        const rawS = document.getElementById('systolic').value;
        const rawD = document.getElementById('diastolic').value;
        const rawP = document.getElementById('pulse').value;
        const systolic = parseInt(String(rawS).trim() || '120', 10);
        const diastolic = parseInt(String(rawD).trim() || '80', 10);
        const pulse = parseInt(String(rawP).trim() || '70', 10);
        if (isNaN(systolic) || isNaN(diastolic) || isNaN(pulse) || systolic < 60 || diastolic < 40 || pulse < 40) {
            showToast('请填写完整的收缩压、舒张压和脉搏');
            return;
        }
        const medication = document.getElementById('medication').value;
        const hoursAfter = document.getElementById('hoursAfter').value;
        const notes = document.getElementById('notes').value;

        apiFetch('/api/records', {
            method: 'POST',
            body: JSON.stringify({
                datetime,
                systolic: Number(systolic),
                diastolic: Number(diastolic),
                pulse: Number(pulse),
                medication,
                hoursAfter: medication === 'yes' ? parseFloat(hoursAfter) : null,
                notes: notes || ''
            })
        }).then(async () => {
            showToast('记录保存成功！');
            await refreshRecords({ silent: true });
            renderRecordList();
            renderStats();
            updateCharts();
        }).catch((e) => {
            showToast(e.message || '保存失败');
        });

        document.getElementById('recordForm').reset();
        initDateTime();
        document.getElementById('hoursAfterGroup').style.display = 'none';
    } finally {
        isSaving = false;
        if (submitBtn) submitBtn.disabled = false;
    }
}

// 渲染记录列表
function renderRecordList() {
    const listContainer = document.getElementById('recordList');
    const filter = document.getElementById('filter').value;
    const records = getRecords();

    if (records.length === 0) {
        listContainer.innerHTML = `
            <div class="empty-state">
                <div class="empty-state-icon">📊</div>
                <div class="empty-state-text">还没有记录，开始测量您的血压吧！</div>
            </div>
        `;
        return;
    }

    let filteredRecords = [...records];

    // 应用过滤器
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    switch (filter) {
        case 'today':
            filteredRecords = records.filter(r => new Date(r.datetime) >= today);
            break;
        case 'week':
            const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
            filteredRecords = records.filter(r => new Date(r.datetime) >= weekAgo);
            break;
        case 'month':
            const monthAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
            filteredRecords = records.filter(r => new Date(r.datetime) >= monthAgo);
            break;
        case 'medicated':
            filteredRecords = records.filter(r => r.medication === 'yes');
            break;
    }

    if (filteredRecords.length === 0) {
        listContainer.innerHTML = `
            <div class="empty-state">
                <div class="empty-state-icon">📋</div>
                <div class="empty-state-text">没有找到符合条件的记录</div>
            </div>
        `;
        return;
    }

    listContainer.innerHTML = filteredRecords.map(record => {
        const date = new Date(record.datetime);
        const dateStr = date.toLocaleDateString('zh-CN', {
            year: 'numeric',
            month: '2-digit',
            day: '2-digit'
        });
        const timeStr = date.toLocaleTimeString('zh-CN', {
            hour: '2-digit',
            minute: '2-digit'
        });
        const status = getBPStatus(record.systolic, record.diastolic);

        return `
            <div class="record-item">
                <div class="record-header">
                    <div>
                        <span class="record-date">${dateStr}</span>
                        <span class="record-time">${timeStr}</span>
                        <span class="bp-status status-${status.class}">${status.text}</span>
                    </div>
                </div>
                <div class="record-values">
                    <div class="value-item">
                        <div class="value-label">收缩压</div>
                        <div class="value-value">${record.systolic != null && record.systolic !== '' ? record.systolic : '-'}</div>
                        <div class="value-unit">mmHg</div>
                    </div>
                    <div class="value-item">
                        <div class="value-label">舒张压</div>
                        <div class="value-value">${record.diastolic != null && record.diastolic !== '' ? record.diastolic : '-'}</div>
                        <div class="value-unit">mmHg</div>
                    </div>
                    <div class="value-item">
                        <div class="value-label">脉搏</div>
                        <div class="value-value">${record.pulse != null && record.pulse !== '' ? record.pulse : '-'}</div>
                        <div class="value-unit">次/分</div>
                    </div>
                </div>
                <div class="record-meta">
                    ${record.medication === 'yes'
                        ? `<span class="medication-tag">已服药</span><span>${record.hoursAfter != null && record.hoursAfter !== '' && !isNaN(Number(record.hoursAfter)) ? record.hoursAfter + '小时后' : ''}</span>`
                        : `<span>未服药</span>`}
                    ${record.notes ? `<span>📝 ${record.notes}</span>` : ''}
                </div>
                <div class="record-actions">
                    <button class="btn-delete" onclick="deleteRecord(${record.id})">删除</button>
                </div>
            </div>
        `;
    }).join('');
}

// 获取血压状态
function getBPStatus(systolic, diastolic) {
    const s = Number(systolic);
    const d = Number(diastolic);
    if (isNaN(s) || isNaN(d)) return { class: 'elevated', text: '数据异常' };
    if (s < 90 || d < 60) return { class: 'high', text: '偏低' };
    if (s < 120 && d < 80) return { class: 'normal', text: '正常' };
    if (s < 140 && d < 90) return { class: 'elevated', text: '偏高' };
    return { class: 'high', text: '高血压' };
}

// 删除记录
window.deleteRecord = function(id) {
    if (confirm('确定要删除这条记录吗？')) {
        apiFetch(`/api/records/${encodeURIComponent(id)}`, { method: 'DELETE' })
            .then(async () => {
                await refreshRecords({ silent: true });
                renderRecordList();
                renderStats();
                updateCharts();
                showToast('记录已删除');
            })
            .catch((e) => showToast(e.message || '删除失败'));
    }
}

// 渲染统计信息
function renderStats() {
    const records = getRecords();
    const totalRecords = records.length;

    document.getElementById('totalRecords').textContent = totalRecords;

    if (totalRecords === 0) {
        document.getElementById('avgSystolic').textContent = '-';
        document.getElementById('avgDiastolic').textContent = '-';
        document.getElementById('avgPulse').textContent = '-';
        document.getElementById('healthAdvice').innerHTML = `
            <div class="advice-item">还没有足够的数据进行分析，请先记录您的血压数据。</div>
        `;
        return;
    }

    // 计算平均值（过滤无效值）
    const validRecords = records.filter(r =>
        r.systolic != null && r.diastolic != null && r.pulse != null &&
        !isNaN(Number(r.systolic)) && !isNaN(Number(r.diastolic)) && !isNaN(Number(r.pulse))
    );
    const n = validRecords.length;
    const avgSystolic = n > 0 ? Math.round(validRecords.reduce((s, r) => s + Number(r.systolic), 0) / n) : '-';
    const avgDiastolic = n > 0 ? Math.round(validRecords.reduce((s, r) => s + Number(r.diastolic), 0) / n) : '-';
    const avgPulse = n > 0 ? Math.round(validRecords.reduce((s, r) => s + Number(r.pulse), 0) / n) : '-';

    document.getElementById('avgSystolic').textContent = avgSystolic;
    document.getElementById('avgDiastolic').textContent = avgDiastolic;
    document.getElementById('avgPulse').textContent = avgPulse;

    // 生成健康建议
    generateHealthAdvice(avgSystolic, avgDiastolic, avgPulse, records);
}

// 生成健康建议
function generateHealthAdvice(avgSystolic, avgDiastolic, avgPulse, records) {
    const advice = [];

    if (avgSystolic >= 140 || avgDiastolic >= 90) {
        advice.push('<strong>血压偏高：</strong>建议咨询医生，可能需要调整生活方式或药物治疗。');
    } else if (avgSystolic >= 120 || avgDiastolic >= 80) {
        advice.push('<strong>血压偏高：</strong>建议注意饮食，减少盐分摄入，适量运动，保持规律作息。');
    } else if (avgSystolic < 90 || avgDiastolic < 60) {
        advice.push('<strong>血压偏低：</strong>注意是否有头晕、乏力等症状，如有不适请及时就医。');
    } else {
        advice.push('<strong>血压正常：</strong>继续保持健康的生活方式！');
    }

    if (avgPulse > 100) {
        advice.push('<strong>脉搏偏快：</strong>注意休息，避免过度兴奋或紧张，适当运动有助调节心率。');
    } else if (avgPulse < 60) {
        advice.push('<strong>脉搏偏慢：</strong>如果经常锻炼属于正常现象，如伴有不适请咨询医生。');
    }

    // 服药率统计
    const medicatedCount = records.filter(r => r.medication === 'yes').length;
    const medicationRate = Math.round((medicatedCount / records.length) * 100);
    advice.push(`<strong>服药记录：</strong>最近${medicationRate}%的测量记录中有服药记录。`);

    document.getElementById('healthAdvice').innerHTML = advice
        .map(a => `<div class="advice-item">${a}</div>`)
        .join('');
}

// 确保图表就绪（仅当分析页可见时创建，避免 hidden canvas 导致 Chart.js 报错）
function ensureChartsReady() {
    const analysisSection = document.getElementById('analysis');
    if (!analysisSection || !analysisSection.classList.contains('active')) return;
    if (bpChart && timeDistChart) return;
    initCharts();
}

// 初始化图表（先销毁旧实例，避免 Canvas is already in use）
function initCharts() {
    try {
        if (bpChart) {
            bpChart.destroy();
            bpChart = null;
        }
        if (timeDistChart) {
            timeDistChart.destroy();
            timeDistChart = null;
        }
        const bpCanvas = document.getElementById('bpChart');
        const timeCanvas = document.getElementById('timeDistChart');
        if (!bpCanvas || !timeCanvas) return;
        const bpCtx = bpCanvas.getContext('2d');
        const timeDistCtx = timeCanvas.getContext('2d');

        bpChart = new Chart(bpCtx, {
        type: 'line',
        data: {
            labels: [],
            datasets: [
                {
                    label: '收缩压',
                    data: [],
                    borderColor: '#ef4444',
                    backgroundColor: 'rgba(239, 68, 68, 0.1)',
                    tension: 0.3,
                    fill: true
                },
                {
                    label: '舒张压',
                    data: [],
                    borderColor: '#2563eb',
                    backgroundColor: 'rgba(37, 99, 235, 0.1)',
                    tension: 0.3,
                    fill: true
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: true,
            plugins: {
                legend: {
                    display: true,
                    position: 'top'
                }
            },
            scales: {
                y: {
                    beginAtZero: false,
                    min: 50,
                    max: 180
                }
            }
        }
    });

    timeDistChart = new Chart(timeDistCtx, {
        type: 'doughnut',
        data: {
            labels: ['早晨(6-12)', '中午(12-18)', '晚上(18-24)', '夜间(0-6)'],
            datasets: [{
                data: [0, 0, 0, 0],
                backgroundColor: [
                    '#f59e0b',
                    '#10b981',
                    '#3b82f6',
                    '#6366f1'
                ]
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: true,
            plugins: {
                legend: {
                    display: true,
                    position: 'bottom'
                }
            }
        }
    });
    } catch (err) {
        bpChart = null;
        timeDistChart = null;
    }
}

// 更新图表
function updateCharts() {
    if (!bpChart || !timeDistChart) return;
    const records = getRecords();
    const bpWrapper = document.getElementById('bpChart')?.closest('.chart-wrapper');
    const timeWrapper = document.getElementById('timeDistChart')?.closest('.chart-wrapper');

    if (records.length === 0) {
        bpChart.data.labels = [];
        bpChart.data.datasets[0].data = [];
        bpChart.data.datasets[1].data = [];
        timeDistChart.data.datasets[0].data = [0, 0, 0, 0];
        bpChart.update();
        timeDistChart.update();
        bpWrapper?.classList.add('has-no-data');
        timeWrapper?.classList.add('has-no-data');
        return;
    }

    bpWrapper?.classList.remove('has-no-data');
    timeWrapper?.classList.remove('has-no-data');

    // 最近30天的记录
    const sortedRecords = [...records]
        .sort((a, b) => new Date(a.datetime) - new Date(b.datetime))
        .slice(-30);

    // 更新血压趋势图
    const labels = sortedRecords.map(r => {
        const date = new Date(r.datetime);
        return `${date.getMonth() + 1}/${date.getDate()}`;
    });

    bpChart.data.labels = labels;
    bpChart.data.datasets[0].data = sortedRecords.map(r => r.systolic);
    bpChart.data.datasets[1].data = sortedRecords.map(r => r.diastolic);
    bpChart.update();

    // 更新时段分布图
    const timeDistribution = [0, 0, 0, 0]; // 早晨、中午、晚上、夜间

    sortedRecords.forEach(record => {
        const hour = new Date(record.datetime).getHours();
        if (hour >= 6 && hour < 12) {
            timeDistribution[0]++;
        } else if (hour >= 12 && hour < 18) {
            timeDistribution[1]++;
        } else if (hour >= 18 && hour < 24) {
            timeDistribution[2]++;
        } else {
            timeDistribution[3]++;
        }
        });

    timeDistChart.data.datasets[0].data = timeDistribution;
    timeDistChart.update();
}

// 导出数据
document.getElementById('exportBtn').addEventListener('click', () => {
    const records = getRecords();

    if (records.length === 0) {
        showToast('没有数据可导出');
        return;
    }

    // 创建CSV内容
    const csvContent = [
        ['日期', '时间', '收缩压(mmHg)', '舒张压(mmHg)', '脉搏(次/分)', '是否服药', '服药后小时数', '备注'].join(','),
        ...records.map(r => [
            new Date(r.datetime).toLocaleDateString('zh-CN'),
            new Date(r.datetime).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }),
            r.systolic,
            r.diastolic,
            r.pulse,
            r.medication === 'yes' ? '是' : '否',
            r.hoursAfter || '',
            r.notes || ''
        ].join(','))
    ].join('\n');

    // 创建并下载文件
    const blob = new Blob(['\ufeff' + csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.setAttribute('href', url);
    link.setAttribute('download', `血压记录_${currentUser.username}_${new Date().toLocaleDateString('zh-CN')}.csv`);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    showToast('数据导出成功！');
});

// 备份数据（JSON，用于跨设备同步）
function exportBackup() {
    const records = getRecords();
    const backup = { records, exportTime: new Date().toISOString(), username: currentUser.username };
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `血压备份_${currentUser.username}_${new Date().toLocaleDateString('zh-CN')}.json`;
    link.click();
    URL.revokeObjectURL(link.href);
    showToast('备份已导出');
}

// 从备份导入并合并记录
function importBackup(file) {
    const reader = new FileReader();
    reader.onload = (e) => {
        try {
            const backup = JSON.parse(e.target.result);
            const records = backup.records || [];
            if (!Array.isArray(records) || records.length === 0) {
                showToast('备份文件中没有有效记录');
                return;
            }
            // 逐条写入服务端（保留 id 用于去重）
            let added = 0;
            let done = 0;
            const total = records.length;

            const runOne = async (r) => {
                const payload = {
                    id: r.id,
                    datetime: r.datetime,
                    systolic: r.systolic,
                    diastolic: r.diastolic,
                    pulse: r.pulse,
                    medication: r.medication,
                    hoursAfter: r.hoursAfter ?? r.hours_after ?? null,
                    notes: r.notes ?? ''
                };
                const res = await apiFetch('/api/records', { method: 'POST', body: JSON.stringify(payload) });
                if (!res.skipped) added++;
            };

            (async () => {
                for (const r of records) {
                    try {
                        await runOne(r);
                    } catch {
                        // ignore a single bad record
                    } finally {
                        done++;
                    }
                }
                await refreshRecords({ silent: true });
                renderRecordList();
                renderStats();
                updateCharts();
                showToast(`已导入 ${added} 条记录`);
            })();
        } catch (err) {
            showToast('导入失败，请选择正确的备份文件');
        }
    };
    reader.readAsText(file);
}

document.getElementById('backupBtn').addEventListener('click', () => {
    if (getRecords().length === 0) {
        showToast('没有数据可备份');
        return;
    }
    exportBackup();
});

document.getElementById('importBtn').addEventListener('click', () => {
    document.getElementById('importFile').click();
});
document.getElementById('importFile').addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (file) {
        importBackup(file);
        e.target.value = '';
    }
});

// 筛选变化事件
document.getElementById('filter').addEventListener('change', renderRecordList);

// 数据清除
function initClearData() {
    const clearFrom = document.getElementById('clearFrom');
    const clearTo = document.getElementById('clearTo');
    const clearByRangeBtn = document.getElementById('clearByRangeBtn');
    const clearAllBtn = document.getElementById('clearAllBtn');

    clearByRangeBtn?.addEventListener('click', async () => {
        const from = clearFrom?.value?.trim();
        const to = clearTo?.value?.trim();
        if (!from || !to) {
            showToast('请选择起始和结束日期');
            return;
        }
        if (new Date(from) > new Date(to)) {
            showToast('起始日期不能晚于结束日期');
            return;
        }
        if (!confirm(`确定要清除 ${from} 至 ${to} 期间的全部记录吗？此操作不可恢复。`)) return;

        try {
            const qs = new URLSearchParams({ from, to });
            const data = await apiFetch(`/api/records?${qs}`, { method: 'DELETE' });
            showToast(`已清除 ${data.deleted ?? 0} 条记录`);
            await refreshRecords({ silent: true });
            renderRecordList();
            renderStats();
            updateCharts();
        } catch (e) {
            showToast(e.message || '清除失败');
        }
    });

    clearAllBtn?.addEventListener('click', async () => {
        if (!confirm('确定要清除全部记录吗？此操作不可恢复。')) return;

        try {
            const data = await apiFetch('/api/records?all=1', { method: 'DELETE' });
            showToast(`已清除 ${data.deleted ?? 0} 条记录`);
            await refreshRecords({ silent: true });
            renderRecordList();
            renderStats();
            updateCharts();
        } catch (e) {
            showToast(e.message || '清除失败');
        }
    });
}

// 显示提示消息
function showToast(message) {
    const existingToast = document.querySelector('.toast');
    if (existingToast) {
        existingToast.remove();
    }

    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.textContent = message;
    document.body.appendChild(toast);

    setTimeout(() => {
        toast.remove();
    }, 3000);
}
