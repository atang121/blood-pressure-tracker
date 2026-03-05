// 存储键名
const USERS_KEY = 'bp_users';
const CURRENT_USER_KEY = 'bp_current_user';
const RECORDS_PREFIX = 'bp_records_';

// 当前用户
let currentUser = null;

// 图表实例
let bpChart = null;
let timeDistChart = null;

// 初始化应用
document.addEventListener('DOMContentLoaded', () => {
    checkLogin();
});

// 检查登录状态
function checkLogin() {
    const savedUser = localStorage.getItem(CURRENT_USER_KEY);
    if (savedUser) {
        currentUser = JSON.parse(savedUser);
        showMainPage();
    } else {
        showLoginPage();
    }
}

// 显示登录页面
function showLoginPage() {
    document.getElementById('loginPage').classList.remove('hidden');
    document.getElementById('mainPage').classList.add('hidden');

    initLoginForm();
}

// 显示主页面
function showMainPage() {
    document.getElementById('loginPage').classList.add('hidden');
    document.getElementById('mainPage').classList.remove('hidden');

    document.getElementById('currentUsername').textContent = currentUser.username;
    const mobileUsername = document.getElementById('mobileUsername');
    if (mobileUsername) mobileUsername.textContent = currentUser.username;

    initTabs();
    initForm();
    initDateTime();
    initLogout();

    // 初始化界面
    renderRecordList();
    renderStats();
    initCharts();
    updateCharts();
}

// 初始化登录表单
function initLoginForm() {
    const loginForm = document.getElementById('loginForm');

    loginForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const username = document.getElementById('username').value.trim();
        const password = document.getElementById('password').value;

        if (!username || !password) {
            showToast('请输入用户名和密码');
            return;
        }

        login(username, password);
    });
}

// 用户登录/注册
function login(username, password) {
    const usersStr = localStorage.getItem(USERS_KEY);
    const users = usersStr ? JSON.parse(usersStr) : {};

    if (users[username]) {
        // 已有用户，验证密码
        if (users[username] === password) {
            currentUser = { username };
            localStorage.setItem(CURRENT_USER_KEY, JSON.stringify(currentUser));
            showToast('登录成功！');
            showMainPage();
        } else {
            showToast('密码错误');
        }
    } else {
        // 新用户，自动注册
        users[username] = password;
        localStorage.setItem(USERS_KEY, JSON.stringify(users));
        currentUser = { username };
        localStorage.setItem(CURRENT_USER_KEY, JSON.stringify(currentUser));
        showToast('注册成功！');
        showMainPage();
    }
}

// 用户退出
function initLogout() {
    const doLogout = () => {
        localStorage.removeItem(CURRENT_USER_KEY);
        currentUser = null;
        showToast('已退出登录');
        showLoginPage();
    };
    const logoutBtn = document.getElementById('logoutBtn');
    if (logoutBtn) logoutBtn.addEventListener('click', doLogout);
    const logoutBtnMobile = document.getElementById('logoutBtnMobile');
    if (logoutBtnMobile) logoutBtnMobile.addEventListener('click', doLogout);
}

// 获取当前用户的记录存储键
function getStorageKey() {
    return RECORDS_PREFIX + currentUser.username;
}

// 获取当前用户的记录
function getRecords() {
    if (!currentUser) return [];
    const data = localStorage.getItem(getStorageKey());
    return data ? JSON.parse(data) : [];
}

// 保存当前用户的记录
function saveRecords(records) {
    localStorage.setItem(getStorageKey(), JSON.stringify(records));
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
                renderRecordList();
            } else if (pageId === 'analysis') {
                renderStats();
                updateCharts();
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

// 初始化表单
function initForm() {
    const form = document.getElementById('recordForm');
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

    // 表单提交
    form.addEventListener('submit', (e) => {
        e.preventDefault();
        saveRecord();
    });
}

// 保存记录
function saveRecord() {
    const datetime = document.getElementById('datetime').value;
    const systolic = parseInt(document.getElementById('systolic').value);
    const diastolic = parseInt(document.getElementById('diastolic').value);
    const pulse = parseInt(document.getElementById('pulse').value);
    const medication = document.getElementById('medication').value;
    const hoursAfter = document.getElementById('hoursAfter').value;
    const notes = document.getElementById('notes').value;

    const record = {
        id: Date.now(),
        datetime,
        systolic,
        diastolic,
        pulse,
        medication,
        hoursAfter: medication === 'yes' ? parseFloat(hoursAfter) : null,
        notes
    };

    const records = getRecords();
    records.unshift(record);
    saveRecords(records);

    showToast('记录保存成功！');

    // 重置表单
    document.getElementById('recordForm').reset();
    initDateTime();
    document.getElementById('hoursAfterGroup').style.display = 'none';

    // 刷新列表和统计
    renderRecordList();
    renderStats();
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
                        <div class="value-value">${record.systolic}</div>
                        <div class="value-unit">mmHg</div>
                    </div>
                    <div class="value-item">
                        <div class="value-label">舒张压</div>
                        <div class="value-value">${record.diastolic}</div>
                        <div class="value-unit">mmHg</div>
                    </div>
                    <div class="value-item">
                        <div class="value-label">脉搏</div>
                        <div class="value-value">${record.pulse}</div>
                        <div class="value-unit">次/分</div>
                    </div>
                </div>
                <div class="record-meta">
                    ${record.medication === 'yes' ? `<span class="medication-tag">已服药</span><span>${record.hoursAfter}小时后</span>` : `<span>未服药</span>`}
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
    if (systolic < 90 || diastolic < 60) {
        return { class: 'high', text: '偏低' };
    } else if (systolic < 120 && diastolic < 80) {
        return { class: 'normal', text: '正常' };
    } else if (systolic < 140 && diastolic < 90) {
        return { class: 'elevated', text: '偏高' };
    } else {
        return { class: 'high', text: '高血压' };
    }
}

// 删除记录
window.deleteRecord = function(id) {
    if (confirm('确定要删除这条记录吗？')) {
        const records = getRecords();
        const filteredRecords = records.filter(r => r.id !== id);
        saveRecords(filteredRecords);
        renderRecordList();
        renderStats();
        updateCharts();
        showToast('记录已删除');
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

    // 计算平均值
    const avgSystolic = Math.round(
        records.reduce((sum, r) => sum + r.systolic, 0) / totalRecords
    );
    const avgDiastolic = Math.round(
        records.reduce((sum, r) => sum + r.diastolic, 0) / totalRecords
    );
    const avgPulse = Math.round(
        records.reduce((sum, r) => sum + r.pulse, 0) / totalRecords
    );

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

// 初始化图表
function initCharts() {
    const bpCtx = document.getElementById('bpChart').getContext('2d');
    const timeDistCtx = document.getElementById('timeDistChart').getContext('2d');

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
}

// 更新图表
function updateCharts() {
    const records = getRecords();

    if (records.length === 0) {
        bpChart.data.labels = [];
        bpChart.data.datasets[0].data = [];
        bpChart.data.datasets[1].data = [];
        timeDistChart.data.datasets[0].data = [0, 0, 0, 0];
        bpChart.update();
        timeDistChart.update();
        return;
    }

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

// 筛选变化事件
document.getElementById('filter').addEventListener('change', renderRecordList);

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
