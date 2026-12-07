        function workflowApp() {
    return {
        loginError: '',
                isLoggedIn: false,
                selectedLoginUserId: 2,
                loginPass: '',
                loginErrorMessage: '',
                currentRole: 'verifier',
                currentUser: { id: 2, name: 'คุณเป๊ปซี่ (Area Manager)', role: 'verifier', companyScope: 'COMP_01', branchIds: ['101', '102', '103'], permissions: { inspect: true, editAction: false, verify: true, export: true } },
                activeTab: 'dashboard',
                lockoutDurationMinutes: 15,
                currentTimestamp: Date.now(),
handleLogout() {
                    this.logout();
                },

               sortItemsByCategory(items, categoryOrder = []) {
                    if (!Array.isArray(items)) return [];
                    const orderMap = new Map(
                        (Array.isArray(categoryOrder) ? categoryOrder : []).map((cat, idx) => [String(cat || '').trim(), idx])
                    );
                    return items
                        .map((item, originalIndex) => ({ item, originalIndex }))
                        .sort((a, b) => {
                            const catA = String(a.item?.category || a.item?.categoryName || 'ไม่ระบุหมวด').trim();
                            const catB = String(b.item?.category || b.item?.categoryName || 'ไม่ระบุหมวด').trim();
                            const rankA = orderMap.has(catA) ? orderMap.get(catA) : Number.MAX_SAFE_INTEGER;
                            const rankB = orderMap.has(catB) ? orderMap.get(catB) : Number.MAX_SAFE_INTEGER;
                            if (rankA !== rankB) return rankA - rankB;
                            const catCompare = catA.localeCompare(catB, 'th');
                            if (catCompare !== 0 && rankA === Number.MAX_SAFE_INTEGER) return catCompare;
                            return a.originalIndex - b.originalIndex;
                        })
                        .map(({ item }) => item);
                },

_chartInitTimer: null,
    _defectChartInstance: null,
    _passFailChartInstance: null,

    initCharts() {
        clearTimeout(this._chartInitTimer);
        this._chartInitTimer = null;

        if (typeof Chart === 'undefined' || this.activeTab !== 'dashboard') {
            return;
        }

        const defectCanvas = document.getElementById('defectCategoryChart') || document.getElementById('defectChart');
        const passFailCanvas = document.getElementById('passFailChart');
        const rawIssues = typeof this.getFilteredIssues === 'function'
            ? this.getFilteredIssues()
            : (Array.isArray(this.issueList) ? this.issueList : []);
        const issues = rawIssues.filter(item => {
            if (this.dashBranchFilter && this.dashBranchFilter !== 'ALL' && String(item?.storeCode || '').trim() !== String(this.dashBranchFilter).trim()) return false;
            if (this.matchesPeriodFilter && !this.matchesPeriodFilter(item?.createdTime || item?.dueDate || item?.targetDate)) return false;
            return true;
        });

        const audits = Array.isArray(this.auditList) ? this.auditList : [];
        const scopedAudits = audits.filter(a => {
            if (!a) return false;
            if (this.selectedCompanyScope && this.selectedCompanyScope !== 'ALL' && String(a.companyId || '') !== String(this.selectedCompanyScope)) {
                return false;
            }
            if (this.dashBranchFilter && this.dashBranchFilter !== 'ALL' && String(a.storeCode || '').trim() !== String(this.dashBranchFilter).trim()) {
                return false;
            }
            if (this.matchesPeriodFilter && !this.matchesPeriodFilter(a.submittedAt || a.createdTime || a.dueDate)) {
                return false;
            }
            return true;
        });

        const categoryStats = {};
        const ensureCat = (rawName) => {
            const name = String(rawName || 'หมวดหมู่ทั่วไป').trim() || 'หมวดหมู่ทั่วไป';
            if (!categoryStats[name]) {
                categoryStats[name] = { pass: 0, fail: 0, total: 0 };
            }
            return categoryStats[name];
        };

        // นับ Pass / Fail จากรายการข้อตรวจที่บันทึกไว้ในใบประเมินก่อน (ไม่บวกซ้ำกับ issueList ของใบเดียวกัน)
        let hasRecordedItems = false;
        const auditsWithItems = new Set();
        scopedAudits.forEach(audit => {
            const items = Array.isArray(audit.items) ? audit.items : [];
            if (items.length > 0) {
                hasRecordedItems = true;
                auditsWithItems.add(String(audit.id));
                items.forEach(it => {
                    if (!it) return;
                    const st = String(it.passStatus || it.status || '').toUpperCase();
                    if (st === 'NA' || st === 'N/A' || it.isNA) return;
                    const stat = ensureCat(it.category);
                    if (st === 'FAIL' || it.isFail) {
                        stat.fail += 1;
                    } else {
                        stat.pass += 1;
                    }
                    stat.total += 1;
                });
            }
        });

        // นับเฉพาะ issues ที่ใบประเมินต้นทางยังไม่มีรายการ items (กันนับ F เบิ้ล 2 เท่า)
        issues.forEach(item => {
            if (!item || auditsWithItems.has(String(item.auditId))) return;
            const stat = ensureCat(item.category);
            stat.fail += 1;
            stat.total += 1;
        });

        const hasRealData = Object.keys(categoryStats).length > 0;
        const labels = hasRealData
            ? Object.keys(categoryStats)
            : ['ไม่มีข้อมูลในขอบเขต/ช่วงเวลานี้'];

        const failValues = hasRealData
            ? labels.map(cat => categoryStats[cat].fail)
            : [0];

        const passValues = hasRealData
            ? labels.map(cat => hasRecordedItems ? categoryStats[cat].pass : 0)
            : [0];

        const hasAnyFail = failValues.some(v => v > 0);
        const donutLabels = hasAnyFail ? labels : ['ไม่มีข้อบกพร่อง (0 รายการ)'];
        const donutData = hasAnyFail ? failValues : [1];

        if (defectCanvas && defectCanvas.offsetParent !== null) {
            const existing1 = Chart.getChart(defectCanvas);
            if (existing1) { try { existing1.stop(); existing1.destroy(); } catch (e) {} }
            if (this._defectChartInstance) {
                try { this._defectChartInstance.stop(); this._defectChartInstance.destroy(); } catch (e) {}
                this._defectChartInstance = null;
            }
            const ctx1 = defectCanvas.getContext('2d');
            if (ctx1) {
                this._defectChartInstance = new Chart(ctx1, {
                    type: 'doughnut',
                    data: {
                        labels: donutLabels,
                        datasets: [{
                            data: donutData,
                            backgroundColor: hasAnyFail ? donutLabels.map((_, idx) => {
                                const palette = [
                                    '#2563eb', // น้ำเงินสด
                                    '#ea580c', // ส้มเข้ม
                                    '#db2777', // ชมพูเข้ม
                                    '#0d9488', // เขียวน้ำทะเล
                                    '#7c3aed', // ม่วงเข้ม
                                    '#ca8a04', // เหลืองมัสตาร์ดเข้ม
                                    '#0891b2', // ฟ้าอมเขียว (Cyan)
                                    '#e11d48', // แดงกุหลาบ
                                    '#4f46e5', // ครามเข้ม
                                    '#65a30d', // เขียวมะนาวเข้ม
                                    '#c026d3', // บานเย็นเข้ม
                                    '#475569'  // เทาเข้ม
                                ];
                                return palette[idx % palette.length];
                            }) : ['#10b981'],
                            borderWidth: 2,
                            borderColor: '#ffffff',
                            hoverOffset: 6
                        }]
                    },

                    options: {
                        responsive: true,
                        maintainAspectRatio: false,
                        cutout: '65%',
                        onClick: (evt, elems, chart) => {
                            if (!elems || !elems.length) return;
                            const lbl = chart?.data?.labels?.[elems[0].index];
                            if (lbl && !String(lbl).includes('ไม่มีข้อบกพร่อง') && typeof this.drillDownToIssues === 'function') this.drillDownToIssues(lbl);
                        },
                        animation: { duration: 200 },
                        plugins: {
                            legend: {
                                position: 'bottom',
                                labels: {
                                    boxWidth: 10,
                                    boxHeight: 10,
                                    usePointStyle: true,
                                    padding: 6,
                                    color: (this.themeMode === 'dark' ? '#e2e8f0' : '#334155'),
                                    font: { family: 'Prompt, sans-serif', size: 11 },
                                    generateLabels: (chart) => {
                                        const data = chart.data;
                                        if (!data.labels || !data.datasets.length) return [];
                                        const ds = data.datasets[0];
                                        return data.labels.map((rawLabel, i) => {
                                            const text = String(rawLabel || '');
                                            const shortText = text.length > 36 ? text.slice(0, 36) + '…' : text;
                                            return {
                                                text: shortText,
                                                fillStyle: Array.isArray(ds.backgroundColor) ? ds.backgroundColor[i] : ds.backgroundColor,
                                                strokeStyle: ds.borderColor || '#ffffff',
                                                fontColor: (this.themeMode === 'dark' ? '#f1f5f9' : '#334155'),
                                                lineWidth: ds.borderWidth || 1,
                                                pointStyle: 'circle',
                                                hidden: false,
                                                index: i
                                            };
                                        });
                                    }
                                }
                            },
                            tooltip: {
                                callbacks: {
                                    title: (items) => items?.[0]?.label || '',
                                    label: (ctx) => {
                                        if (!hasAnyFail) return ' ไม่พบข้อบกพร่อง (0 รายการ)';
                                        const realCount = Array.isArray(failValues) ? (failValues[ctx.dataIndex] ?? 0) : 0;
                                        return ` พบข้อบกพร่อง: ${realCount} รายการ`;
                                    }
                                }
                            }
                        }
                    }
                });
            }
        }

        if (passFailCanvas && passFailCanvas.offsetParent !== null) {
            const existing2 = Chart.getChart(passFailCanvas);
            if (existing2) { try { existing2.stop(); existing2.destroy(); } catch (e) {} }
            if (this._passFailChartInstance) {
                try { this._passFailChartInstance.stop(); this._passFailChartInstance.destroy(); } catch (e) {}
                this._passFailChartInstance = null;
            }

window._passFailFilterMode = window._passFailFilterMode || 'all';
window._passFailRawData = window._passFailRawData || { labels: [], passValues: [], failValues: [] };

const barValueLabelPlugin = {
    id: 'barValueLabelPlugin',
    afterDatasetsDraw(chart) {
        if (chart.canvas.id !== 'passFailChart') return;
        const { ctx, data } = chart;
        if (!ctx || !chart.ctx) return;
        const raw = window._passFailRawData || {};
        ctx.save();
        ctx.font = "600 10px 'Prompt', sans-serif";
        ctx.textBaseline = 'middle';

        const meta0 = chart.getDatasetMeta(0);
        const meta1 = chart.getDatasetMeta(1);
        const count = (data.labels || []).length;

        for (let i = 0; i < count; i++) {
            const pVal = Number((raw.passValues && raw.passValues[i]) ?? 0);
            const fVal = Number((raw.failValues && raw.failValues[i]) ?? 0);
            const bar1 = meta1 && meta1.data && meta1.data[i];
            const bar0 = meta0 && meta0.data && meta0.data[i];
            const anchorBar = (meta1 && meta1.data && bar1 && fVal > 0) ? bar1 : bar0;
            if (!anchorBar) continue;

            const xPos = anchorBar.x + 6;
            const yPos = anchorBar.y;
            ctx.fillStyle = (typeof document !== 'undefined' && document.body && document.body.classList.contains('uwp-theme-dark')) ? '#e2e8f0' : '#475569';
            ctx.fillText(window._passFailFilterMode === 'defect' ? `F:${fVal}` : `P:${pVal} / F:${fVal}`, xPos, yPos);
        }
        ctx.restore();
    }
};

function updatePassFailSummary(passArr, failArr) {
    const totalPass = (passArr || []).reduce((a, b) => a + Number(b || 0), 0);
    const totalFail = (failArr || []).reduce((a, b) => a + Number(b || 0), 0);
    const totalAll = totalPass + totalFail;
    const rate = totalAll > 0 ? Math.round((totalPass / totalAll) * 100) : 0;

    const elPass = document.getElementById('pfTotalPass');
    const elFail = document.getElementById('pfTotalFail');
    const elRate = document.getElementById('pfPassRate');
    if (elPass) elPass.textContent = totalPass;
    if (elFail) elFail.textContent = totalFail;
    if (elRate) elRate.textContent = `${rate}%`;
}

window.setPassFailFilter = function(mode) {
    window._passFailFilterMode = mode;
    const group = document.getElementById('passFailFilterGroup');
    if (group) {
        group.querySelectorAll('button[data-filter]').forEach(btn => {
            const active = btn.getAttribute('data-filter') === mode;
            btn.className = active
                ? 'px-2.5 py-1 rounded-md bg-white text-slate-800 shadow-sm transition'
                : 'px-2.5 py-1 rounded-md text-slate-600 hover:text-slate-800 transition';
        });
    }
    const rootEl = document.querySelector('[x-data]');
    if (rootEl && window.Alpine && typeof Alpine.$data === 'function') {
        const appData = Alpine.$data(rootEl);
        if (appData && typeof appData.initCharts === 'function') {
            appData.initCharts();
            return;
        }
    }
    if (typeof initCharts === 'function') {
        initCharts();
    }
};

            const ctx2 = passFailCanvas.getContext('2d');
            if (ctx2) {
                const fullLabels = labels || [];
const fullPass = passValues || [];
const fullFail = failValues || [];

const filteredIndices = fullLabels
    .map((_, idx) => idx)
    .filter(idx => window._passFailFilterMode === 'defect' ? Number(fullFail[idx] || 0) > 0 : true);

const activeLabels = filteredIndices.map(i => fullLabels[i]);
const activePass = filteredIndices.map(i => Number(fullPass[i] || 0));
const activeFail = filteredIndices.map(i => Number(fullFail[i] || 0));

window._passFailRawData = {
    labels: activeLabels,
    passValues: activePass,
    failValues: activeFail
};
updatePassFailSummary(activePass, activeFail);

if (this._passFailChartInstance) {
    try { this._passFailChartInstance.stop(); this._passFailChartInstance.destroy(); } catch (e) {}
    this._passFailChartInstance = null;
}

this._passFailChartInstance = new Chart(ctx2, {
    type: 'bar',
    plugins: [barValueLabelPlugin],
    data: {
        labels: activeLabels,
        datasets: window._passFailFilterMode === 'defect'
            ? [
                {
                    label: 'พบข้อบกพร่อง (Defect Only)',
                    data: activeFail,
                    backgroundColor: '#f43f5e',
                    borderRadius: 4,
                    barPercentage: 0.6,
                    barThickness: 14
                }
            ]
            : [
                {
                    label: 'ผ่านเกณฑ์ (Pass)',
                    data: activePass,
                    backgroundColor: '#10b981',
                    borderRadius: 4,
                    barPercentage: 0.6,
                    barThickness: 12
                },
                {
                    label: 'พบข้อบกพร่อง (Defect)',
                    data: activeFail,
                    backgroundColor: '#f43f5e',
                    borderRadius: 4,
                    barPercentage: 0.6,
                    barThickness: 12
                }
            ]
    },
    options: {
        indexAxis: 'y',
        responsive: true,
        maintainAspectRatio: false,
        onClick: (evt, elems, chart) => {
            if (!elems || !elems.length) return;
            const lbl = chart?.data?.labels?.[elems[0].index];
            if (lbl && !String(lbl).includes('ไม่มีข้อมูล') && typeof this.drillDownToIssues === 'function') this.drillDownToIssues(lbl);
        },
        animation: { duration: 200 },
        layout: {
            padding: { right: 56 }
        },
        plugins: {
            legend: {
                position: 'top',
                labels: { color: (this.themeMode === 'dark' ? '#e2e8f0' : '#334155'), usePointStyle: true, padding: 14, font: { family: 'Prompt, sans-serif', size: 11 } }
            }
        },
        scales: {
            x: {
                stacked: true,
                beginAtZero: true,
                grid: { color: (this.themeMode === 'dark' ? 'rgba(148,163,184,0.18)' : 'rgba(15,23,42,0.08)') },
                ticks: { color: (this.themeMode === 'dark' ? '#cbd5e1' : '#475569'), stepSize: 1, precision: 0, font: { family: 'Prompt, sans-serif', size: 11 } }
            },
            y: {
                stacked: true,
                position: 'left',
                grid: { display: false },
                border: { display: true, color: (this.themeMode === 'dark' ? 'rgba(148,163,184,0.25)' : 'rgba(15,23,42,0.15)') },
                ticks: {
                    color: (this.themeMode === 'dark' ? '#e2e8f0' : '#334155'),
                    autoSkip: false,
                    crossAlign: 'far',
                    padding: 10,
                    font: { family: 'Prompt, sans-serif', size: 11 },
                    callback: function(value) {
                        const rawLabel = this.getLabelForValue ? this.getLabelForValue(value) : value;
                        const text = String(rawLabel || '');
                        return text.length > 22 ? text.slice(0, 22) + '…' : text;
                    }
                }
            }
        }
    }
                });
            }
        }
    },

submitInspectionAssessment() {
                    if (this.isSubmitting) return;

                    if (!this.selectedStoreCode) {
                        this.addToast('กรุณาเลือกสาขาก่อนส่งผลประเมิน', 'warning');
                        return;
                    }

                    const items = typeof this.getInspectionItems === 'function' ? this.getInspectionItems() : [];
                    if (!items.length) {
                        this.addToast('ไม่พบรายการหัวข้อสำหรับประเมิน', 'warning');
                        return;
                    }

                    const results = this.inspectionResults || {};
                    const remarks = this.inspectionRemarks || {};
                    const photos = this.inspectorPhotos || {};

                    for (let i = 0; i < items.length; i++) {
                        const item = items[i];
                        const itemId = item.id ?? item.code ?? i;
                        const res = results[itemId];
        const numScore = this.numericScores ? this.numericScores[itemId] : undefined;
        const hasNumericScore = numScore !== undefined && numScore !== '' && !isNaN(Number(numScore));
        const status = typeof res === 'object' && res !== null ? (res.status || res.result || '') : res;
        const isAnswered = Boolean(status) || hasNumericScore;
        const isRequired = Boolean(item.isRequired ?? item.required);

        if (isRequired && !isAnswered) {
                            this.addToast(`ข้อที่ #${i + 1} (${item.title || 'หัวข้อบังคับ'}) ยังไม่ได้เลือกผลการประเมิน`, 'warning');
                            return;
                        }

                        const isScoreBelowPass = hasNumericScore && Number(numScore) < (typeof this.getItemPassThreshold === 'function' ? this.getItemPassThreshold(item) : Number(item.passScore ?? item.passingScore ?? Math.ceil((Number(item.fullScore) || 10) * 0.5)));
        const isFail = String(status).toLowerCase() === 'fail' || status === 'ไม่ผ่าน' || status === 'ไม่ผ่าน (Fail)' || isScoreBelowPass || (typeof this.isInspectionItemFailed === 'function' && this.isInspectionItemFailed(item));
                        if (isFail) {
                            const remarkText = String(
                                remarks[itemId] || (typeof res === 'object' && res !== null ? (res.remark || res.note || '') : '')
                            ).trim();
                            if (!remarkText) {
                                this.addToast(`ข้อที่ #${i + 1} ไม่ผ่านเกณฑ์ กรุณากรอกหมายเหตุหลัก (Inspector Remark)`, 'warning');
                                return;
                            }

                            const requirePhoto = Boolean(item.requirePhoto ?? item.requireBeforePhoto ?? true);
                            const hasPhoto = Boolean(photos[itemId]);
                            if (requirePhoto && !hasPhoto) {
                                this.addToast(`ข้อที่ #${i + 1} ไม่ผ่านเกณฑ์ กรุณาแนบรูปถ่ายหลักฐานหน้างาน (Before Photo)`, 'warning');
                                return;
                            }
                        }
                    }

                    this.isSubmitting = true;
try {
    const targetTpl = typeof this.getInspectionTargetTemplate === 'function' ? this.getInspectionTargetTemplate() : {};
    const branchObj = Array.isArray(this.locationList) ? this.locationList.find(b => String(b.id || b.code || b.storeCode) === String(this.selectedStoreCode)) : null;
    const companyId = branchObj?.companyId || targetTpl?.companyId || (this.selectedCompanyScope !== 'ALL' ? this.selectedCompanyScope : 'COMP_01');
    const now = new Date();
    const pad = n => String(n).padStart(2, '0');
    const createdTime = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}`;
    const newAuditId = Date.now();

    let createdDefectsCount = 0;
    const currentItems = typeof this.getInspectionItems === 'function' ? this.getInspectionItems() : [];

    currentItems.forEach((item, idx) => {
        const itemId = item.id ?? item.code ?? idx;
        const res = this.inspectionResults ? this.inspectionResults[itemId] : undefined;
        const status = typeof res === 'object' && res !== null ? (res.status || res.result || '') : res;
        const numScore = this.numericScores ? this.numericScores[itemId] : undefined;
        const hasNumericScore = numScore !== undefined && numScore !== '' && !isNaN(Number(numScore));
        const isScoreBelowPass = hasNumericScore && Number(numScore) < (typeof this.getItemPassThreshold === 'function' ? this.getItemPassThreshold(item) : Number(item.passScore ?? item.passingScore ?? Math.ceil((Number(item.fullScore) || 10) * 0.5)));
        const isFail = String(status).toLowerCase() === 'fail' || status === 'ไม่ผ่าน' || status === 'ไม่ผ่าน (Fail)' || isScoreBelowPass || (typeof this.isInspectionItemFailed === 'function' && this.isInspectionItemFailed(item));

        if (isFail) {
            createdDefectsCount++;
            const rawSeverity = (this.inspectionSeverities && this.inspectionSeverities[itemId]) || item.severity || 'MEDIUM';
            const _sevUp = String(rawSeverity).toUpperCase();
            const severity = _sevUp.includes('CRITICAL') ? 'CRITICAL' : (_sevUp.includes('HIGH') ? 'HIGH' : (_sevUp.includes('LOW') ? 'LOW' : 'MEDIUM'));
            const slaHours = severity === 'CRITICAL' ? 8 : (severity === 'HIGH' ? 24 : (severity === 'LOW' ? 168 : 72));
            const dueObj = new Date(now.getTime() + slaHours * 3600000);
            const dueDate = `${dueObj.getFullYear()}-${pad(dueObj.getMonth() + 1)}-${pad(dueObj.getDate())} ${pad(dueObj.getHours())}:${pad(dueObj.getMinutes())}`;

            const rawRemark = this.inspectionRemarks ? this.inspectionRemarks[itemId] : '';
            const inspectorRemark = typeof rawRemark === 'object' && rawRemark !== null ? (rawRemark.main || rawRemark.remark || '') : String(rawRemark || '');
            const subRemark = (this.inspectionSubRemarks && this.inspectionSubRemarks[itemId]) || (typeof rawRemark === 'object' && rawRemark !== null ? (rawRemark.sub || '') : '');
            const rawPhotos = this.inspectorPhotos ? this.inspectorPhotos[itemId] : [];
            const beforePhotos = Array.isArray(rawPhotos) ? [...rawPhotos] : (rawPhotos ? [rawPhotos] : []);

const matchedBranch = (Array.isArray(this.locationList) ? this.locationList : [])
    .find(l => String(l.id || l.storeCode || '').trim() === String(this.selectedStoreCode || '').trim());

const rawManagerName = matchedBranch?.managerName
    || matchedBranch?.manager
    || matchedBranch?.branchManager
    || matchedBranch?.storeManager
    || '';

const managerUserId = matchedBranch?.managerUserId || matchedBranch?.ownerId || null;
const matchedManagerUser = managerUserId && Array.isArray(this.userList)
    ? this.userList.find(u => String(u.id) === String(managerUserId))
    : null;

const resolvedManagerLabel = String(rawManagerName || matchedManagerUser?.name || '').trim();
const defaultOwnerName = resolvedManagerLabel
    ? `${resolvedManagerLabel} (ผจก.สาขา)`
    : null;

            this.issueList.unshift({
                id: Date.now() + idx + 1,
                auditId: newAuditId,
                companyId: companyId,
                storeCode: String(this.selectedStoreCode || '101'),
                category: item.category || targetTpl?.category || 'ทั่วไป',
                title: item.title || `หัวข้อตรวจ #${idx + 1}`,
                severity: severity,
                slaHours: slaHours,
                createdTime: createdTime,
                targetDate: dueDate,
                dueDate: dueDate,
                assignedById: this.currentUser?.id || 3,
                assignedByRole: String(this.currentRole || 'INSPECTOR').toUpperCase(),
               actionOwnerId: matchedBranch?.managerUserId || null,
                actionOwnerName: defaultOwnerName,
                inspectorRemark: inspectorRemark,
                subRemark: subRemark,
                beforePhotos: beforePhotos,
                afterPhotos: [],
                rootCause: '',
                actionPlan: '',
                verificationComment: '',
                status: 'Open Defect',
                rejectCount: 0,
                rejectionHistory: []
            });
        }
    });

    if (typeof this.saveState === 'function') this.saveState();

                    const targetTplForItems = typeof this.getInspectionTargetTemplate === 'function'
                        ? this.getInspectionTargetTemplate()
                        : { evaluationType: 'Checklist' };
                    const evalType = String(targetTplForItems?.evaluationType || 'Checklist');
                    const evaluatedItems = currentItems.map((item, idx) => {
                        const itemId = item.id ?? item.code ?? idx;
                        const rawRes = this.inspectionResults ? this.inspectionResults[itemId] : undefined;
                        const statusStr = String(typeof rawRes === 'object' && rawRes !== null ? (rawRes.status || rawRes.result || '') : (rawRes || '')).toLowerCase();
                        const isNA = statusStr === 'na' || statusStr === 'n/a';
                        const fullScore = Number(item.fullScore ?? item.maxScore ?? 10);
                        const rawNum = this.numericScores ? this.numericScores[itemId] : undefined;
                        const hasNum = rawNum !== undefined && rawNum !== '' && !isNaN(Number(rawNum));
                        const isFail = !isNA && (
                            ['fail', 'failed', 'ไม่ผ่าน', 'ไม่ผ่าน (fail)'].includes(statusStr) ||
                            (typeof this.isInspectionItemFailed === 'function' && this.isInspectionItemFailed(item))
                        );
                        const isPass = !isNA && !isFail;

                        let earnedScore = 0;
                        if (!isNA) {
                            if (evalType === 'Scorecard') {
                                earnedScore = hasNum ? Math.max(0, Math.min(Number(rawNum), fullScore)) : 0;
                            } else if (evalType === 'Hybrid') {
                                if (isFail) earnedScore = hasNum ? Math.max(0, Math.min(Number(rawNum), fullScore)) : 0;
                                else earnedScore = hasNum ? Math.max(0, Math.min(Number(rawNum), fullScore)) : fullScore;
                            } else {
                                earnedScore = isPass ? fullScore : 0;
                            }
                        }

                        const isScored = !isNA && item.countedInScore !== false && item.isScored !== false && fullScore > 0;
                        const isDeducted = !isNA && (isFail || (isScored && earnedScore < fullScore));

                        return {
                            id: itemId,
                            title: item.title || `หัวข้อตรวจ #${idx + 1}`,
                            category: item.category || targetTplForItems?.category || 'ทั่วไป',
                            severity: item.severity || 'MEDIUM',
                            fullScore,
                            score: earnedScore,
                            passStatus: isNA ? 'NA' : (isFail ? 'FAIL' : 'PASS'),
                            isNA,
                            isScored,
                            isDeducted,
                            inspectorRemark: (this.inspectionRemarks && this.inspectionRemarks[itemId]) || '',
                            subRemark: (this.inspectionSubRemarks && this.inspectionSubRemarks[itemId]) || ''
                        };
                    });

if (typeof this.submitAuditForStore === 'function') {
        const targetStore = String(this.selectedStoreCode || '').trim();
        const matchedStore = (Array.isArray(this.locationList) ? this.locationList : [])
            .find(loc => String(loc.id || loc.storeCode || '').trim() === targetStore);
        this.submitAuditForStore({
            id: typeof newAuditId !== 'undefined' ? newAuditId : undefined,
            storeCode: targetStore,
            storeName: matchedStore?.name || targetStore,
            companyId: matchedStore?.companyId || (this.selectedCompanyScope !== 'ALL' ? this.selectedCompanyScope : 'COMP_01'),

items: evaluatedItems,
            score: typeof this.calculateInspectionScore === 'function' ? this.calculateInspectionScore().percentage : undefined,
            grade: typeof this.calculateInspectionScore === 'function' ? this.calculateInspectionScore().grade : undefined
        });
    }
    this.inspectionSubmitted = true;
    const _sc = typeof this.calculateInspectionScore === 'function' ? this.calculateInspectionScore() : {};
    this.recordLog('SUBMIT_INSPECTION', 'Branch ' + this.selectedStoreCode, `Submitted inspection (Score: ${_sc.percentage ?? '-'}%, Defects: ${createdDefectsCount})`);
    this.addToast(`ส่งแบบประเมินเรียบร้อยแล้ว (เปิด Issue Defect อัตโนมัติ ${createdDefectsCount} รายการ)`, 'success');
} catch (err) {
    console.error(err);
    this.addToast('เกิดข้อผิดพลาดระหว่างบันทึกผลประเมิน', 'error');
} finally {
    this.isSubmitting = false;
}
                },
                resetInspectionRound() {
                    this.inspectionSubmitted = false;
                    this.isSubmitting = false;
                    this.inspectionResults = {};
                    this.numericScores = {};
                    this.inspectionRemarks = {};
                    this.inspectorPhotos = {};
                },

    getReportFilteredIssues() {
                    const allIssues = Array.isArray(this.issueList) ? this.issueList : [];
                    const allowedLocations = typeof this.getFilteredLocations === 'function'
                        ? this.getFilteredLocations().map(l => String(l.id))
                        : [];

                    return allIssues.filter(issue => {
                        if (!issue) return false;

                        if (this.selectedCompanyScope && this.selectedCompanyScope !== 'ALL') {
                            if (issue.companyId !== this.selectedCompanyScope) return false;
                        }

                        if (this.currentRole !== 'admin' && allowedLocations.length > 0) {
                            if (!allowedLocations.includes(String(issue.storeCode))) return false;
                        }

                        if (this.reportFilterBranch && this.reportFilterBranch !== 'ALL') {
                            if (String(issue.storeCode) !== String(this.reportFilterBranch)) return false;
                        }

                        const rawDate = String(issue.createdTime || issue.dueDate || issue.targetDate || '').slice(0, 10);
                        if (rawDate && this.reportFilterStartDate && rawDate < this.reportFilterStartDate) {
                            return false;
                        }
                        if (rawDate && this.reportFilterEndDate && rawDate > this.reportFilterEndDate) {
                            return false;
                        }

                        return true;
                    });
                },

                exportReports(format = 'CSV') {
        const issues = typeof this.getReportFilteredIssues === 'function'
            ? this.getReportFilteredIssues()
            : (Array.isArray(this.issueList) ? this.issueList : []);

        if (!issues || issues.length === 0) {
            if (typeof this.addToast === 'function') {
                this.addToast('ไม่พบข้อมูลตามเงื่อนไขตัวกรองสำหรับส่งออก (ลองปรับช่วงวันที่หรือสาขา)', 'warning');
            }
            return;
        }

        const safeCsv = (val) => `"${String(val ?? '').replace(/"/g, '""')}"`;
        const safeHtml = (val) => String(val ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');

        const dateStamp = new Date().toISOString().slice(0, 10);

        const rowsData = issues.map(i => {
            const storeName = typeof this.getStoreName === 'function'
                ? this.getStoreName(i.storeCode)
                : (i.storeCode || '-');
            const created = i.createdTime || '-';
            const due = i.dueDate || i.targetDate || '-';
            const inspector = typeof this.getUserNameById === 'function'
                ? this.getUserNameById(i.assignedById)
                : (i.assignedById || '-');
            const owner = i.actionOwnerName || (typeof this.getUserNameById === 'function'
                ? this.getUserNameById(i.actionOwnerId)
                : (i.actionOwnerId || '-'));

            return {
                id: i.id || '-',
                storeCode: i.storeCode || '-',
                storeName,
                category: i.category || '-',
                title: i.title || '-',
                severity: i.severity || '-',
                created,
                due,
                inspector,
                owner,
                rootCause: i.rootCause || '-',
                actionPlan: i.actionPlan || '-',
                status: i.status || '-'
            };
        });

        const rawFormat = String(format || 'CSV').trim().toUpperCase();

        if (rawFormat === 'CSV') {
            let csvContent = '\uFEFF';
            csvContent += 'Issue ID,รหัสสาขา,ชื่อสาขา,หมวดหมู่,หัวข้อข้อบกพร่อง,ระดับความรุนแรง,วันที่แจ้ง,SLA Due Date,ผู้ตรวจ,ผู้รับผิดชอบ,สาเหตุแท้จริง (Root Cause),แผนการแก้ไข (Action Plan),สถานะ\n';

            rowsData.forEach(r => {
                csvContent += [
                    safeCsv(r.id),
                    safeCsv(r.storeCode),
                    safeCsv(r.storeName),
                    safeCsv(r.category),
                    safeCsv(r.title),
                    safeCsv(r.severity),
                    safeCsv(r.created),
                    safeCsv(r.due),
                    safeCsv(r.inspector),
                    safeCsv(r.owner),
                    safeCsv(r.rootCause),
                    safeCsv(r.actionPlan),
                    safeCsv(r.status)
                ].join(',') + '\n';
            });

            const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.setAttribute('href', url);
            link.setAttribute('download', `UWP_Audit_Defect_Report_${dateStamp}.csv`);
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            URL.revokeObjectURL(url);

            if (typeof this.recordLog === 'function') {
                this.recordLog('EXPORT_CSV', 'Reports', `Exported ${rowsData.length} records to CSV`);
            }
            if (typeof this.addToast === 'function') {
                this.addToast('ดาวน์โหลดรายงาน CSV สำเร็จ', 'success');
            }
            return;
        }

        if (rawFormat === 'EXCEL' || rawFormat === 'XLS' || rawFormat === 'XLSX') {
            if (typeof XLSX === 'undefined') {
                if (typeof this.addToast === 'function') {
                    this.addToast('ไม่พบไลบรารี XLSX กรุณาเช็กการเชื่อมต่ออินเทอร์เน็ต', 'error');
                }
                return;
            }

            const excelRows = rowsData.map(r => ({
                'Issue ID': r.id,
                'รหัสสาขา': r.storeCode,
                'ชื่อสาขา': r.storeName,
                'หมวดหมู่': r.category,
                'หัวข้อข้อบกพร่อง': r.title,
                'ระดับความรุนแรง': r.severity,
                'วันที่แจ้ง': r.created,
                'SLA Due Date': r.due,
                'ผู้ตรวจ': r.inspector,
                'ผู้รับผิดชอบ': r.owner,
                'สาเหตุแท้จริง (Root Cause)': r.rootCause,
                'แผนการแก้ไข (Action Plan)': r.actionPlan,
                'สถานะ': r.status
            }));

            const worksheet = XLSX.utils.json_to_sheet(excelRows);
            worksheet['!cols'] = [
                { wch: 14 },
                { wch: 12 },
                { wch: 24 },
                { wch: 18 },
                { wch: 30 },
                { wch: 16 },
                { wch: 18 },
                { wch: 16 },
                { wch: 18 },
                { wch: 18 },
                { wch: 30 },
                { wch: 30 },
                { wch: 16 }
            ];

            const workbook = XLSX.utils.book_new();
            XLSX.utils.book_append_sheet(workbook, worksheet, 'Defect Report');
            XLSX.writeFile(workbook, `UWP_Defect_Report_${dateStamp}.xlsx`);

            if (typeof this.recordLog === 'function') {
                this.recordLog('EXPORT_EXCEL', 'Reports', `Exported ${rowsData.length} records to XLSX`);
            }
            if (typeof this.addToast === 'function') {
                this.addToast('ดาวน์โหลดรายงาน Excel (.xlsx) สำเร็จ', 'success');
            }
            return;
        }

        if (rawFormat === 'PDF') {
            if (this.testWorkbenchModal && typeof this.testWorkbenchModal === 'object') {
                this.testWorkbenchModal.open = false;
            }
            if ('showQaWorkbench' in this) this.showQaWorkbench = false;
            if ('qaWorkbenchOpen' in this) this.qaWorkbenchOpen = false;
            if ('searchOpen' in this) this.searchOpen = false;
            if ('showSearchModal' in this) this.showSearchModal = false;

            const oldArea = document.getElementById('uwp-print-report-area');
            if (oldArea) oldArea.remove();

            const printArea = document.createElement('div');
            printArea.id = 'uwp-print-report-area';

            const filterBranch = this.reportFilterBranch && this.reportFilterBranch !== 'ALL'
                ? (typeof this.getStoreName === 'function' ? this.getStoreName(this.reportFilterBranch) : this.reportFilterBranch)
                : 'ทุกสาขา (All Branches)';
            const dateRangeText = `${this.reportFilterStartDate || 'ไม่จำกัด'} ถึง ${this.reportFilterEndDate || 'ไม่จำกัด'}`;

            let rowsHtml = '';
            rowsData.forEach(r => {
                rowsHtml += `
                    <tr>
                        <td>${safeHtml(r.id)}</td>
                        <td>${safeHtml(r.storeCode)} - ${safeHtml(r.storeName)}</td>
                        <td>${safeHtml(r.category)}</td>
                        <td>${safeHtml(r.title)}</td>
                        <td>${safeHtml(r.severity)}</td>
                        <td>${safeHtml(r.created)}</td>
                        <td>${safeHtml(r.due)}</td>
                        <td>${safeHtml(r.inspector)}</td>
                        <td>${safeHtml(r.owner)}</td>
                        <td>${safeHtml(r.rootCause)}</td>
                        <td>${safeHtml(r.actionPlan)}</td>
                        <td>${safeHtml(r.status)}</td>
                    </tr>
                `;
            });

            printArea.innerHTML = `
                <div style="margin-bottom: 12px; border-bottom: 2px solid #1e293b; padding-bottom: 8px;">
                    <h2 style="margin: 0 0 4px 0; font-size: 16px; color: #0f172a;">
                        Espada : Excalibur (UWP) — รายงานสรุปผลการดำเนินงานและข้อบกพร่อง
                    </h2>
                    <div style="font-size: 11px; color: #475569;">
                        <strong>สาขา:</strong> ${safeHtml(filterBranch)} |
                        <strong>ช่วงวันที่:</strong> ${safeHtml(dateRangeText)} |
                        <strong>จำนวนรายการ:</strong> ${rowsData.length} รายการ |
                        <strong>วันที่ออกรายงาน:</strong> ${safeHtml(dateStamp)}
                    </div>
                </div>
                <table>
                    <thead>
                        <tr>
                            <th>Issue ID</th>
                            <th>สาขา</th>
                            <th>หมวดหมู่</th>
                            <th>หัวข้อข้อบกพร่อง</th>
                            <th>ความรุนแรง</th>
                            <th>วันที่แจ้ง</th>
                            <th>SLA Due</th>
                            <th>ผู้ตรวจ</th>
                            <th>ผู้รับผิดชอบ</th>
                            <th>Root Cause</th>
                            <th>Action Plan</th>
                            <th>สถานะ</th>
                        </tr>
                    </thead>
                    <tbody>${rowsHtml}</tbody>
                </table>
            `;

            document.body.appendChild(printArea);
            const _wasDarkTab9 = document.body.classList.contains('uwp-theme-dark');
            if (_wasDarkTab9) {
                document.body.classList.remove('uwp-theme-dark');
                document.body.classList.add('uwp-theme-light');
            }
            const _oriSel = document.getElementById('uwp-tab9-print-orientation');
            const _oriVal = (_oriSel && _oriSel.value) ? _oriSel.value : 'landscape';
            if (typeof window.uwpSetReportOrientation === 'function') {
                window.uwpSetReportOrientation(_oriVal);
            }
            document.body.classList.add('uwp-printing-tab9-report');
            const _cleanupTab9 = () => {
                document.body.classList.remove('uwp-printing-tab9-report');
                if (_wasDarkTab9) {
                    document.body.classList.remove('uwp-theme-light');
                    document.body.classList.add('uwp-theme-dark');
                }
                window.removeEventListener('afterprint', _cleanupTab9);
            };
            window.addEventListener('afterprint', _cleanupTab9);

            if (typeof this.recordLog === 'function') {
                this.recordLog('EXPORT_PDF', 'Reports', `Printed/Exported ${rowsData.length} records to PDF`);
            }

            setTimeout(() => {
                window.print();
                setTimeout(() => {
                    const areaToRemove = document.getElementById('uwp-print-report-area');
                    if (areaToRemove) areaToRemove.remove();
                }, 500);
            }, 150);
        }
    },
                        
                // TEST WORKBENCH MODAL STATE
                testWorkbenchModal: { open: false },

                quickSwitchUser(userId) {
                    const targetUser = this.userList.find(u => u.id === userId);
                    if (targetUser) {
                        targetUser.isLocked = false;
                        targetUser.failCount = 0;
                        this.currentUser = targetUser;
                        this.currentRole = targetUser.role;
                        this.selectedLoginUserId = targetUser.id;
                        this.selectedCompanyScope = targetUser.companyScope === 'ALL' ? 'ALL' : targetUser.companyScope;
                        this.reportFilterBranch = 'ALL';
                        this.syncSelectedStoreToScope();
                        this.isLoggedIn = true;

                        // ป้องกันการค้างอยู่หน้า Reports & Export หากไม่มีสิทธิ์ export และไม่ใช่ auditee
                        if (this.activeTab === 'reports' && !this.currentUser.permissions.export && this.currentRole !== 'auditee') {
                            this.activeTab = 'dashboard';
                        }
                        // ป้องกันการค้างอยู่หน้าเฉพาะของ Admin หรือหน้าตรวจประเมินหากไม่มีสิทธิ์
                        if (['templates', 'users', 'logs', 'release_notes'].includes(this.activeTab) && this.currentRole !== 'admin') {
                            this.activeTab = 'dashboard';
                        }
                        if (this.activeTab === 'start_inspection' && !this.currentUser.permissions.inspect) {
                            this.activeTab = 'dashboard';
                        }

                        this.addToast(`⚡ สลับบทบาทเป็น "${targetUser.name}" (${targetUser.role.toUpperCase()}) สำเร็จ!`, 'success');
                        setTimeout(() => { this.initCharts(); }, 150);
                        this.recordLog('QUICK_ROLE_SWITCH', 'user #' + targetUser.id, 'Switched persona in QA Workbench'); 
                    }
                },

                injectScenario(scenarioType) {
                    if (scenarioType === 'OVERDUE_SLA') {
                        const now = new Date();
                        const overdueDate = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString().replace('T', ' ').substring(0, 16);
                        const newIssue = {
                            id: Math.floor(200 + Math.random() * 800),
                            companyId: 'COMP_01',
                            storeCode: '101',
                            category: 'ความสะอาด',
                            title: '🧪 [TEST] เคสข้อบกพร่องเกินกำหนดเวลา SLA (Overdue Alert Test)',
                            severity: 'HIGH',
                            slaHours: 24,
                            createdTime: new Date(now.getTime() - 48 * 60 * 60 * 1000).toISOString().replace('T', ' ').substring(0, 16),
                            targetDate: overdueDate,
                            dueDate: overdueDate,
                            assignedById: 3,
                            assignedByRole: 'INSPECTOR',
                            actionOwnerId: 4,
                            inspectorRemark: 'เคสจำลองทดสอบระบบแจ้งเตือน SLA เกินกำหนดเวลา',
                            subRemark: 'พบคราบน้ำมันรั่วซึมบริเวณหลังร้าน',
                            beforePhotos: ['photo_sample_1.jpg'],
                            afterPhotos: [],
                            rootCause: '',
                            actionPlan: '',
                            verificationComment: '',
                            status: 'Open Defect',
                            rejectCount: 0,
                            rejectionHistory: []
                        };
                        this.issueList.unshift(newIssue);
                        this.submitAuditForStore({
                            storeCode: newIssue?.storeCode || this.selectedStoreCode,
                            companyId: newIssue?.companyId || this.selectedCompanyScope
                        });
                        this.addToast('🚨 สร้างเคส Overdue SLA สำเร็จ! ตรวจสอบในหน้า Dashboard หรือ Issue Management', 'warning');
                        // this.activeTab = 'issues';
                    } else if (scenarioType === 'REJECT_ESCALATED') {
                        const newIssue = {
                            id: Math.floor(300 + Math.random() * 700),
                            companyId: 'COMP_01',
                            storeCode: '102',
                            category: 'ป้ายราคา',
                            title: '🧪 [TEST] เคสที่โดน Reject ครบ 3 ครั้ง ยกระดับสู่ Escalated',
                            severity: 'CRITICAL',
                            slaHours: 24,
                            createdTime: '2026-11-01 09:00',
                            targetDate: '2026-11-02 09:00',
                            dueDate: '2026-11-02 09:00',
                            assignedById: 3,
                            assignedByRole: 'INSPECTOR',
                            actionOwnerId: 4,
                            inspectorRemark: 'ป้ายราคาสินค้าไม่ตรงกับระบบ POS',
                            subRemark: 'สินค้ากลุ่มขนมปังติดป้ายผิดราคา',
                            beforePhotos: ['photo_sample_2.jpg'],
                            afterPhotos: ['after_sample_1.jpg'],
                            rootCause: 'พนักงานติดสติกเกอร์ราคาผิดรุ่น',
                            actionPlan: 'เปลี่ยนสติกเกอร์ราคาใหม่และสอบทานราคากับ POS',
                            verificationComment: 'ปฏิเสธงานสะสมครบ 3 ครั้ง ระบบเปลี่ยนสถานะเป็น Escalated',
                            status: 'Escalated',
                            rejectCount: 3,
                            rejectionHistory: [
                                { timestamp: '2026-11-01 11:00', rejectedBy: 'คุณเป๊ปซี่ (Area Manager)', reason: 'รูปถ่าย After ไม่ชัดเจน' },
                                { timestamp: '2026-11-01 14:00', rejectedBy: 'คุณเป๊ปซี่ (Area Manager)', reason: 'ยังไม่ตรงตามแบบป้ายมาตรฐาน' },
                                { timestamp: '2026-11-01 17:00', rejectedBy: 'คุณเป๊ปซี่ (Area Manager)', reason: 'ส่งงานไม่ครบตาม SOP (Reject ครั้งที่ 3 - Auto Escalated)' }
                            ]
                        };
                        this.issueList.unshift(newIssue);
                        this.submitAuditForStore({
                            storeCode: newIssue?.storeCode || this.selectedStoreCode,
                            companyId: newIssue?.companyId || this.selectedCompanyScope
                        });
                        this.addToast('🚨 สร้างเคส Reject 3x Escalated สำเร็จ! ตรวจสอบ Audit Trail Timeline ได้', 'error');
                        // this.activeTab = 'issues';
                    } else if (scenarioType === 'PENDING_VERIFY') {
                        const newIssue = {
                            id: Math.floor(400 + Math.random() * 600),
                            companyId: 'COMP_01',
                            storeCode: '103',
                            category: 'การปฏิบัติงาน',
                            title: '🧪 [TEST] เคสจัดทำ Action Plan พร้อมส่งตรวจ (Pending Verify)',
                            severity: 'MEDIUM',
                            slaHours: 48,
                            createdTime: '2026-11-08 10:00',
                            targetDate: '2026-11-10 10:00',
                            dueDate: '2026-11-10 10:00',
                            assignedById: 3,
                            assignedByRole: 'INSPECTOR',
                            actionOwnerId: 4,
                            inspectorRemark: 'การจัดวางสินค้าหน้าเคาน์เตอร์ไม่ครบตาม Planogram',
                            subRemark: 'สินค้าโปรโมชั่นวางขาดไป 3 รายการ',
                            beforePhotos: ['photo_sample_1.jpg'],
                            afterPhotos: ['after_sample_1.jpg'],
                            rootCause: 'สินค้าจัดส่งล่าช้า พนักงานเพิ่งได้รับสินค้าเข้าคลัง',
                            actionPlan: 'เติมสินค้าครบถ้วนตาม Planogram เรียบร้อยแล้ว',
                            verificationComment: '',
                            status: 'Pending Verify',
                            rejectCount: 0,
                            rejectionHistory: []
                        };
                        this.issueList.unshift(newIssue);
                        this.submitAuditForStore({
                            storeCode: newIssue?.storeCode || this.selectedStoreCode,
                            companyId: newIssue?.companyId || this.selectedCompanyScope
                        });
                        if (typeof this.saveState === 'function') this.saveState();
                        this.addToast('🟡 สร้างเคส Pending Verify สำเร็จ! Verifier สามารถกด Approve/Reject ได้ทันที', 'info');
                        // this.activeTab = 'issues';
                    } else if (scenarioType === 'PERFECT_AUDIT') {
                        const newAuditId = Date.now();
                        const rawLocations = Array.isArray(this.locationList) ? this.locationList : [];
                        const activeStoreCode = String(
                            (this.selectedStoreCode && this.selectedStoreCode !== 'ALL' ? this.selectedStoreCode : '') ||
                            this.currentStoreCode ||
                            this.activeStoreCode ||
                            ''
                        ).trim();

                        const matchedLoc =
                            (activeStoreCode
                                ? rawLocations.find(loc => String(loc.id || loc.storeCode || loc.code || '').trim() === activeStoreCode)
                                : null) ||
                            (this.selectedCompanyScope && this.selectedCompanyScope !== 'ALL'
                                ? rawLocations.find(loc => String(loc.companyId || '').trim() === String(this.selectedCompanyScope).trim())
                                : null) ||
                            rawLocations[0] ||
                            null;

                        const targetStoreCode = String(
                            matchedLoc?.id || matchedLoc?.storeCode || matchedLoc?.code || activeStoreCode || '103'
                        ).trim();
                        const targetStoreName = String(
                            matchedLoc?.name || matchedLoc?.storeName || `Store ${targetStoreCode}`
                        ).trim();
                        const targetCompanyId = String(
                            matchedLoc?.companyId ||
                            (this.selectedCompanyScope && this.selectedCompanyScope !== 'ALL' ? this.selectedCompanyScope : 'COMP_01')
                        ).trim();

                        const newAudit = {
                            id: newAuditId,
                            auditId: newAuditId,
                            companyId: targetCompanyId,
                            storeCode: targetStoreCode,
                            storeName: targetStoreName,
                            inspectorStatus: 'Submitted',
                            status: 'Approved',
                            score: 100,
                            grade: 'Grade A (ผ่านเกณฑ์ดีเยี่ยม)',
                            auditDate: new Date().toISOString().substring(0, 10),
                            dueDate: new Date().toISOString().replace('T', ' ').substring(0, 16)
                        };
                        this.auditList.unshift(newAudit);

            if (typeof this.saveState === 'function') this.saveState();
            this.addToast('🟢 สร้างรายงานการประเมิน 100% Grade A สำเร็จ! คลิก View Report เพื่อทดสอบ', 'success');
            this.activeTab = 'audits';
            this.testWorkbenchModal.open = false;
        }
    },

                restoreDefaultDemoData() {
                    this.auditList = [
                        { id: 1, companyId: 'COMP_01', storeCode: '101', storeName: 'Store 101 - Chiang Mai Central', inspectorStatus: 'Submitted', status: 'Submitted', score: 95, grade: 'Grade A (ผ่านเกณฑ์ดีเยี่ยม)', dueDate: '2026-11-05 18:00' },
                        { id: 2, companyId: 'COMP_01', storeCode: '102', storeName: 'Store 102 - Lampang Main Store', inspectorStatus: 'Draft in progress', status: 'Draft', score: 92, grade: 'Grade A (ผ่านเกณฑ์ดีเยี่ยม)', dueDate: '2026-11-01 10:00' },
                        { id: 3, companyId: 'COMP_02', storeCode: 'FAC_01', storeName: 'โรงงานแปรรูปอาหาร ลำปาง', inspectorStatus: 'Submitted', status: 'Submitted', score: 80, grade: 'Grade B (ดี)', dueDate: '2026-11-01 14:00' }
                    ];

                    this.issueList = [
                        { 
                            id: 101, auditId: 1, companyId: 'COMP_01', storeCode: '101', category: 'ความสะอาด', title: 'ความสะอาดของพื้นและชั้นวางสินค้า', severity: 'MEDIUM', slaHours: 72,
                            createdTime: '2026-11-03 10:00', targetDate: '2026-11-05 10:00', dueDate: '2026-11-05 10:00', assignedById: 3, assignedByRole: 'INSPECTOR', actionOwnerId: 4,
                            inspectorRemark: 'ไม่มีที่จัดวาง', subRemark: 'พบคราบฝุ่นบนชั้นวางสินค้า', beforePhotos: ['photo_sample_1.jpg'], afterPhotos: ['after_sample_1.jpg'],
                            rootCause: 'พนักงานกะดึกไม่ได้ทำความสะอาดพื้นที่ตามตารางประจำวัน', actionPlan: 'จัดทำตารางทำความสะอาดประจำกะใหม่เรียบร้อย', verificationComment: '', status: 'Pending Verify', rejectCount: 0,
                            rejectionHistory: []
                        },
                        { 
                            id: 102, auditId: 1, companyId: 'COMP_01', storeCode: '101', category: 'ป้ายราคา', title: 'ป้ายราคาสินค้าตรงกับระบบ POS หรือไม่', severity: 'MEDIUM', slaHours: 72,
                            createdTime: '2026-11-02 08:00', targetDate: '2026-11-04 08:00', dueDate: '2026-11-04 08:00', assignedById: 3, assignedByRole: 'INSPECTOR', actionOwnerId: 4,
                            inspectorRemark: 'ไม่อัปเดต', subRemark: 'ป้ายราคาเก่าไม่ได้เปลี่ยน 2 รายการ', beforePhotos: ['photo_sample_2.jpg'], afterPhotos: [],
                            rootCause: '', actionPlan: '', verificationComment: '', status: 'Open Defect', rejectCount: 1,
                            rejectionHistory: [
                                { timestamp: '2026-11-03 14:20', rejectedBy: 'คุณเป๊ปซี่ (Area Manager)', reason: 'รูปถ่าย After ไม่ชัดเจน ขอให้ถ่ายใหม่' }
                            ]
                        }
                    ];

                    this.addToast('🔄 รีเซ็ตข้อมูลทดสอบกลับสู่ค่าเริ่มต้นเรียบร้อยแล้ว', 'info');
                    this.testWorkbenchModal.open = false;
                },

                // ITEM BUILDER CATEGORIES
                itemCategories: [
                    'Operations (การปฏิบัติงาน)',
                    'Quality Management (การบริหารคุณภาพ)',
                    'Safety, Health & Environment - SHE (ความปลอดภัย อาชีวอนามัย และสิ่งแวดล้อม)',
                    'Governance, Risk & Compliance - GRC (การกำกับดูแล ความเสี่ยง และการปฏิบัติตามข้อกำหนด)',
                    'People & Organization (บุคลากรและการพัฒนาองค์กร)',
                    'Customer & Stakeholder Management (ลูกค้าและผู้มีส่วนได้ส่วนเสีย)',
                    'Products & Services (สินค้าและบริการ)',
                    'Assets, Facilities & Infrastructure (สินทรัพย์ อาคารสถานที่ และโครงสร้างพื้นฐาน)',
                    'Finance & Administration (การเงินและการบริหาร)',
                    'Information Technology & Data (เทคโนโลยีสารสนเทศและข้อมูล)',
                    'Projects & Continuous Improvement (โครงการและการปรับปรุงอย่างต่อเนื่อง)'
                ],

                itemCategoryInfoMap: {
                    'Operations (การปฏิบัติงาน)': 'เหมาะสำหรับ: ขั้นตอนการทำงานหน้าร้าน/ไลน์ผลิต, การเปิด-ปิดร้าน, การเติมสินค้า FIFO/FEFO, ความรวดเร็วในการบริการแคชเชียร์',
                    'Quality Management (การบริหารคุณภาพ)': 'เหมาะสำหรับ: วันหมดอายุสินค้า (Shelf Life), อุณหภูมิตู้แช่เย็น/แช่แข็ง, ความสดใหม่, ความสะอาดของพื้นที่สัมผัสอาหาร',
                    'Safety, Health & Environment - SHE (ความปลอดภัย อาชีวอนามัย และสิ่งแวดล้อม)': 'เหมาะสำหรับ: ถังดับเพลิง, ทางหนีไฟ, อุปกรณ์ PPE, การจัดเก็บสารเคมีทำความสะอาด, ความปลอดภัยของพื้นกันลื่น',
                    'Governance, Risk & Compliance - GRC (การกำกับดูแล ความเสี่ยง และการปฏิบัติตามข้อกำหนด)': 'เหมาะสำหรับ: ใบอนุญาตประกอบกิจการ, มาตรฐาน GMP/HACCP, กฎหมายแรงงาน, การปฏิบัติตามนโยบายและข้อบังคับบริษัท',
                    'People & Organization (บุคลากรและการพัฒนาองค์กร)': 'เหมาะสำหรับ: การแต่งกายและยูนิฟอร์มพนักงาน, ป้ายชื่อ, สุขอนามัยส่วนบุคคล, การเข้างานตรงเวลา และทักษะการผ่านอบรม',
                    'Customer & Stakeholder Management (ลูกค้าและผู้มีส่วนได้ส่วนเสีย)': 'เหมาะสำหรับ: ทักษะการทักทายและบริการลูกค้า, การจัดการข้อร้องเรียนหน้าร้าน, ความพึงพอใจของลูกค้า',
                    'Products & Services (สินค้าและบริการ)': 'เหมาะสำหรับ: ป้ายราคาสินค้าตรงกับระบบ POS, การจัดเรียงสินค้าตาม Planogram, สภาพบรรจุภัณฑ์ไม่บุบ/ฉีกขาด, ป้ายโปรโมชั่น',
                    'Assets, Facilities & Infrastructure (สินทรัพย์ อาคารสถานที่ และโครงสร้างพื้นฐาน)': 'เหมาะสำหรับ: สภาพเครื่องปรับอากาศ, ไฟส่องสว่าง, ตู้แช่, ชั้นวางสินค้า, พื้น-ผนัง-เพดาน และความพร้อมของอุปกรณ์หน้าร้าน',
                    'Finance & Administration (การเงินและการบริหาร)': 'เหมาะสำหรับ: การนับเงินสดย่อย/เงินทอนแคชเชียร์, เอกสารใบกำกับภาษี, ใบเสร็จรับเงิน, การเบิกจ่ายและเอกสารธุรการสาขา',
                    'Information Technology & Data (เทคโนโลยีสารสนเทศและข้อมูล)': 'เหมาะสำหรับ: ความพร้อมของเครื่อง POS, เครื่องสแกนบาร์โค้ด, ระบบอินเทอร์เน็ต/Wi-Fi, กล้องวงจรปิด (CCTV) และความปลอดภัยข้อมูล',
                    'Projects & Continuous Improvement (โครงการและการปรับปรุงอย่างต่อเนื่อง)': 'เหมาะสำหรับ: การติดตามผลโครงการใหม่, การปรับปรุงพื้นที่สาขา, กิจกรรม 5ส และแผนลดของเสีย (Waste Reduction)'
                },

                getItemCategoryInfo(catName) {
                    if (!catName) return '';
                    return this.itemCategoryInfoMap[catName] || 'เลือกหมวดหมู่เพื่อดูตัวอย่างหัวข้อตรวจที่เหมาะสม';
                },

                // P3 UPDATE 1: REVISED LEVEL 1 MASTER CATEGORIES
                level1Categories: [
                    'Operations & Business Process (การปฏิบัติงานและกระบวนการธุรกิจ)',
                    'Quality, Safety & Compliance (คุณภาพ ความปลอดภัย และการกำกับดูแล)',
                    'Resources & Support Functions (ทรัพยากรและหน่วยสนับสนุน)'
                ],

                // P3 UPDATE 2: CATEGORY INFO MAPPING FOR TOOLTIP ℹ️ ICON
                categoryInfoMap: {
                    'Operations & Business Process (การปฏิบัติงานและกระบวนการธุรกิจ)': 'งานปฏิบัติงาน กระบวนการ Workflow SOP และการให้บริการ',
                    'Quality, Safety & Compliance (คุณภาพ ความปลอดภัย และการกำกับดูแล)': 'งานด้านคุณภาพ ความปลอดภัย ความเสี่ยง การตรวจสอบ และการปฏิบัติตามข้อกำหนด',
                    'Resources & Support Functions (ทรัพยากรและหน่วยสนับสนุน)': 'งานด้านบุคลากร เทคโนโลยี สินทรัพย์ อาคารสถานที่ งบประมาณ และหน่วยสนับสนุน'
                },

                getCategoryInfo(catName) {
                    if (!catName) return '';
                    return this.categoryInfoMap[catName] || 'คำอธิบายหมวดหมู่การดำเนินงาน';
                },

                assignedBranchSelect: '',

                // TEMPLATE HEADER MODAL FUNCTIONS
                openCreateTemplateHeaderModal() {
                    this.templateHeaderModal.isEdit = false;
                    this.templateHeaderModal.editTemplateId = null;
                    this.templateHeaderModal.form = { title: '', category: '', status: 'Draft', assignedBranches: [], evaluationType: 'Checklist' };
                    this.templateHeaderModal.open = true;
                },
                openEditTemplateHeaderModal(tpl) {
                    this.templateHeaderModal.isEdit = true;
                    this.templateHeaderModal.editTemplateId = tpl.id;
                    this.templateHeaderModal.form = {
                        title: tpl.title,
                        category: tpl.category,
                        status: tpl.status || 'Active',
                        assignedBranches: tpl.assignedBranches ? [...tpl.assignedBranches] : [],
                        evaluationType: tpl.evaluationType
                    };
                    this.templateHeaderModal.open = true;
                },

                // P3 UPDATE 3: ADD BRANCH WITH ALL STORES SUPPORT
                addBranchToTemplateForm() {
                    if (!this.assignedBranchSelect) return;
                    if (!this.templateHeaderModal.form.assignedBranches) {
                        this.templateHeaderModal.form.assignedBranches = [];
                    }

                    if (this.assignedBranchSelect === 'ALL') {
                        this.templateHeaderModal.form.assignedBranches = ['ALL'];
                        this.addToast('กำหนดสาขาเป็น All Stores (ทุกสาขา) เรียบร้อยแล้ว', 'success');
                    } else {
                        // If ALL was previously selected, replace with specific branch or clear ALL
                        if (this.templateHeaderModal.form.assignedBranches.includes('ALL')) {
                            this.templateHeaderModal.form.assignedBranches = [];
                        }

                        if (!this.templateHeaderModal.form.assignedBranches.includes(this.assignedBranchSelect)) {
                            this.templateHeaderModal.form.assignedBranches.push(this.assignedBranchSelect);
                            this.addToast(`เพิ่มสาขา ${this.assignedBranchSelect} เรียบร้อย`, 'success');
                        } else {
                            this.addToast(`สาขา ${this.assignedBranchSelect} ถูกเพิ่มไว้แล้ว`, 'warning');
                        }
                    }
                    this.assignedBranchSelect = '';
                },

                removeBranchFromTemplateForm(index) {
                    this.templateHeaderModal.form.assignedBranches.splice(index, 1);
                    this.addToast('ลบสาขาออกจากรายการเรียบร้อย', 'info');
                },

                submitTemplateHeaderForm() {
                    if (!this.templateHeaderModal.form.title) {
                        this.addToast('กรุณากรอกชื่อ Template', 'warning');
                        return;
                    }
                    if (!this.templateHeaderModal.form.category) {
                        this.addToast('กรุณาเลือก Level 1 Master Category', 'warning');
                        return;
                    }

                    const isCurrentlyActive = (this.templateHeaderModal.form.status === 'Active');

                    if (this.templateHeaderModal.isEdit) {
                        const oldTpl = this.formTemplateHeaders.find(t => t.id === this.templateHeaderModal.editTemplateId);
                        if (oldTpl) {
                            oldTpl.title = this.templateHeaderModal.form.title;
                            oldTpl.category = this.templateHeaderModal.form.category;
                            oldTpl.status = this.templateHeaderModal.form.status;
                            oldTpl.isActive = isCurrentlyActive;
                            oldTpl.assignedBranches = [...(this.templateHeaderModal.form.assignedBranches || [])];
                            oldTpl.evaluationType = this.templateHeaderModal.form.evaluationType;
                            this.recordLog('TEMPLATE_UPDATE', 'Template #' + oldTpl.id, 'Updated Master Template Header (Status: ' + oldTpl.status + ')');
                            this.addToast('บันทึกการแก้ไข Master Template สำเร็จ', 'success');
                        }
                    } else {
                        const newTpl = {
                            id: Date.now(),
                            title: this.templateHeaderModal.form.title,
                            category: this.templateHeaderModal.form.category,
                            status: this.templateHeaderModal.form.status || 'Active',
                            assignedBranches: [...(this.templateHeaderModal.form.assignedBranches || [])],
                            evaluationType: this.templateHeaderModal.form.evaluationType,
                            companyId: this.selectedCompanyScope === 'ALL' ? 'COMP_01' : this.selectedCompanyScope,
                            version: 'v1.0',
                            isActive: isCurrentlyActive
                        };
                        this.formTemplateHeaders.push(newTpl);
                        this.formTemplateHeaders = this.sortItemsByCategory(this.formTemplateHeaders, this.level1Categories);
                        this.recordLog('TEMPLATE_CREATE', 'Template #' + newTpl.id, 'Created new Master Template');
                        this.addToast('สร้าง Master Template ใหม่สำเร็จ', 'success');
                    }
                    this.templateHeaderModal.open = false;
                },
                deleteTemplateHeader(tpl) {
                    this.showConfirmDialog('ลบ Master Template', `คุณแน่ใจหรือไม่ว่าต้องการลบ "${tpl.title}"?`, () => {
                        this.formTemplateHeaders = this.formTemplateHeaders.filter(t => t.id !== tpl.id);
                        this.recordLog('TEMPLATE_DELETE', 'Template #' + tpl.id, 'Deleted Master Template');
                        this.addToast('ลบ Master Template เรียบร้อยแล้ว', 'info');
                    });
                },

                // ITEM BUILDER FUNCTIONS
                openItemBuilder(tpl) {
                    this.itemBuilderModal.template = tpl;
                    this.newItemForm = {
                        category: this.itemCategories[0],
                        title: '',
                        fullScore: 10,
                        passThreshold: null,
                        allowNA: true,
                        isRequired: true,
                        requirePhoto: true
                    };
                    this.itemBuilderModal.open = true;
                },
                getItemBuilderEngineType() {
                    return this.itemBuilderModal.template ? this.itemBuilderModal.template.evaluationType : 'Checklist';
                },
                getItemBuilderItems() {
                    if (!this.itemBuilderModal.template) return [];
                    return this.templateList.filter(i => i.templateId === this.itemBuilderModal.template.id);
                },
                addChecklistItem() {
                    if (!this.newItemForm.title || this.newItemForm.title.trim() === '') {
                        this.addToast('กรุณากรอกหัวข้อประเมิน', 'warning');
                        return;
                    }
                    const newId = 'T' + Date.now().toString().slice(-4);
                    const parsedThreshold = (this.newItemForm.passThreshold !== '' && this.newItemForm.passThreshold !== null && !isNaN(this.newItemForm.passThreshold))
                        ? Number(this.newItemForm.passThreshold)
                        : null;
                    this.templateList.push({
                        id: newId,
                        templateId: this.itemBuilderModal.template.id,
                        category: this.newItemForm.category,
                        title: this.newItemForm.title,
                        fullScore: this.newItemForm.fullScore || 10,
                        passThreshold: parsedThreshold,
                        allowNA: this.newItemForm.allowNA,
                        isRequired: this.newItemForm.isRequired,
                        requirePhoto: this.newItemForm.requirePhoto
                    });
                    this.templateList = this.sortItemsByCategory(this.templateList, this.level1Categories);
                    this.recordLog('ADD_TEMPLATE_ITEM', 'Template #' + this.itemBuilderModal.template.id, 'Added checklist item: ' + newId);
                    this.newItemForm.title = '';
                    this.addToast('เพิ่มข้อตรวจใหม่สำเร็จ', 'success');
                },
                deleteChecklistItem(itemId) {
                    this.templateList = this.templateList.filter(i => i.id !== itemId);
                    this.recordLog('DELETE_TEMPLATE_ITEM', 'Item #' + itemId, 'Deleted checklist item from template');
                    this.addToast('ลบข้อตรวจเรียบร้อย', 'info');
                },
                getTemplateItemCount(templateId) {
                    return this.templateList.filter(i => i.templateId === templateId).length;
                },

                // COMPANY MANAGEMENT FUNCTIONS
                openCreateCompanyModal() {
                    this.companyModal.isEdit = false;
                    this.companyModal.editCompanyId = null;
                    this.companyModal.form = { id: '', name: '', taxId: '', category: this.businessIndustries[0], address: '', phone: '', email: '', isActive: true };
                    this.companyModal.open = true;
                },
                openEditCompanyModal(comp) {
                    this.companyModal.isEdit = true;
                    this.companyModal.editCompanyId = comp.id;
                    this.companyModal.form = { ...comp };
                    this.companyModal.open = true;
                },
                submitCompanyForm() {
                    if (!this.companyModal.form.id || !this.companyModal.form.name) {
                        this.addToast('กรุณากรอกรหัสและชื่อบริษัท', 'warning');
                        return;
                    }
                    if (this.companyModal.isEdit) {
                        const target = this.companies.find(c => c.id === this.companyModal.editCompanyId);
                        if (target) {
                            Object.assign(target, this.companyModal.form);
                            this.recordLog('EDIT_COMPANY', 'Company ' + target.id, `Updated company "${target.name}" (${target.category || '-'})`);
                            this.addToast('แก้ไขข้อมูลบริษัทสำเร็จ', 'success');
                        }
                    } else {
                        if (this.companies.some(c => c.id === this.companyModal.form.id)) {
                            this.addToast('รหัสบริษัทนี้มีอยู่แล้วในระบบ', 'warning');
                            return;
                        }
                        this.companies.push({ ...this.companyModal.form });
                        this.recordLog('CREATE_COMPANY', 'Company ' + this.companyModal.form.id, `Created company "${this.companyModal.form.name}" (${this.companyModal.form.category || '-'})`);
                        this.addToast('สร้างบริษัทใหม่สำเร็จ', 'success');
                    }
                    this.companyModal.open = false;
                },
                toggleCompanyActiveStatus(comp) {
                    comp.isActive = !comp.isActive;
                    const newStatus = comp.isActive ? 'Active' : 'Inactive';
                    this.recordLog('CHANGE_COMPANY_STATUS', 'Company ' + comp.id, `Changed company "${comp.name}" status to ${newStatus}`);
                    this.addToast(`สลับสถานะบริษัท ${comp.name} เป็น ${newStatus}`, 'info');
                },

                // LOCATION MANAGEMENT FUNCTIONS
                openCreateLocationModal() {
                    this.locationModal.isEdit = false;
                    this.locationModal.editLocationId = null;
                    this.locationModal.form = { id: '', name: '', companyId: 'COMP_01', region: 'Central', address: '', managerUserId: '', managerName: '', managerPhone: '', status: 'Active' };
                    this.locationModal.open = true;
                },
                openEditLocationModal(loc) {
                    this.locationModal.isEdit = true;
                    this.locationModal.editLocationId = loc.id;
                    this.locationModal.form = { ...loc };
                    this.locationModal.open = true;
                },
                onLocationManagerUserSelect() {
                    if (!this.locationModal.form.managerUserId) {
                        this.locationModal.form.managerName = 'ไม่ได้ระบุผู้จัดการ';
                        this.locationModal.form.managerPhone = '-';
                        return;
                    }
                    const selectedId = parseInt(this.locationModal.form.managerUserId);
                    const user = this.userList.find(u => u.id === selectedId);
                    if (user) {
                        this.locationModal.form.managerName = user.name;
                    }
                },
                submitLocationForm() {
                    if (!this.locationModal.form.id || !this.locationModal.form.name) {
                        this.addToast('กรุณากรอกรหัสและชื่อสาขา', 'warning');
                        return;
                    }

                    if (!this.locationModal.form.managerUserId) {
                        this.locationModal.form.managerUserId = null;
                        this.locationModal.form.managerName = 'ไม่ได้ระบุผู้จัดการ';
                        this.locationModal.form.managerPhone = '-';
                    }

                    if (this.locationModal.isEdit) {
                        const target = this.locationList.find(l => l.id === this.locationModal.editLocationId);
                        if (target) {
                            if (target.managerUserId && target.managerUserId !== this.locationModal.form.managerUserId) {
                                const oldMgrId = parseInt(target.managerUserId);
                                const oldUser = this.userList.find(u => u.id === oldMgrId);
                                if (oldUser && !oldUser.branchIds.includes('ALL')) {
                                    oldUser.branchIds = oldUser.branchIds.filter(bId => bId !== target.id);
                                }
                            }
                            Object.assign(target, this.locationModal.form);
const editBranchCode = String(target.id || target.storeCode || '').trim();
                    const newMgrId = target.managerUserId || target.ownerId || null;
                    const newMgrUser = newMgrId && Array.isArray(this.userList)
                        ? this.userList.find(u => String(u.id) === String(newMgrId))
                        : null;

                    if (newMgrUser && !newMgrUser.name && target.managerName && target.managerName !== 'ไม่ได้ระบุผู้จัดการ') {
                        newMgrUser.name = target.managerName;
                    }
                    if (newMgrUser && (!target.managerName || target.managerName === 'ไม่ได้ระบุผู้จัดการ') && newMgrUser.name) {
                        target.managerName = newMgrUser.name;
                    }

                    if (editBranchCode && Array.isArray(this.userList)) {
                        this.userList.forEach(u => {
                            if (!Array.isArray(u.branchIds) || u.branchIds.includes('ALL')) return;
                            const hasStore = u.branchIds.some(bId => String(bId).trim() === editBranchCode);
                            const shouldHaveStore = newMgrUser && String(u.id) === String(newMgrUser.id);
                            if (shouldHaveStore && !hasStore) {
                                u.branchIds.push(editBranchCode);
                            } else if (!shouldHaveStore && hasStore) {
                                u.branchIds = u.branchIds.filter(bId => String(bId).trim() !== editBranchCode);
                            }
                        });
                    }
                            this.recordLog('EDIT_BRANCH', 'Branch ' + target.id, `Updated branch "${target.name}"`);
                            this.addToast('แก้ไขข้อมูลสาขาสำเร็จ', 'success');
                        }
                    } else {
                        if (this.locationList.some(l => l.id === this.locationModal.form.id)) {
                            this.addToast('รหัสสาขานี้มีอยู่แล้วในระบบ', 'warning');
                            return;
                        }
                        const createdLoc = { ...this.locationModal.form };
                        this.locationList.push(createdLoc);
const targetBranchCode = String(createdLoc.id || createdLoc.storeCode || '').trim();
const selectedMgrId = createdLoc.managerUserId || createdLoc.ownerId || null;
const selectedMgrUser = selectedMgrId && Array.isArray(this.userList)
    ? this.userList.find(u => String(u.id) === String(selectedMgrId))
    : null;

if (selectedMgrUser && !selectedMgrUser.name && createdLoc.managerName) {
    selectedMgrUser.name = createdLoc.managerName;
}
if (selectedMgrUser && !createdLoc.managerName && selectedMgrUser.name) {
    createdLoc.managerName = selectedMgrUser.name;
}

if (targetBranchCode && Array.isArray(this.userList)) {
    this.userList.forEach(u => {
        if (!Array.isArray(u.branchIds) || u.branchIds.includes('ALL')) return;
        const hasStore = u.branchIds.some(id => String(id).trim() === targetBranchCode);
        const shouldHaveStore = selectedMgrUser && String(u.id) === String(selectedMgrUser.id);
        if (shouldHaveStore && !hasStore) {
            u.branchIds.push(targetBranchCode);
        } else if (!shouldHaveStore && hasStore) {
            u.branchIds = u.branchIds.filter(id => String(id).trim() !== targetBranchCode);
        }
    });
}
                        if (typeof this.saveState === 'function') this.saveState();
                        this.recordLog('CREATE_BRANCH', 'Branch ' + createdLoc.id, `Created branch "${createdLoc.name}" (${createdLoc.companyId})`);
                        this.addToast('สร้างสาขาใหม่สำเร็จ', 'success');
                    }

                    if (this.locationModal.form.managerUserId) {
                        const mgrId = parseInt(this.locationModal.form.managerUserId);
                        const user = this.userList.find(u => u.id === mgrId);
                        if (user) {
                            if (!user.branchIds.includes(this.locationModal.form.id) && !user.branchIds.includes('ALL')) {
                                user.branchIds.push(this.locationModal.form.id);
                                this.addToast(`เพิ่มรหัสสาขา ${this.locationModal.form.id} ใน Scope ของ ${user.name} อัตโนมัติ`, 'info');
                            }
                        }
                    }

                    this.locationModal.open = false;
                },
                changeBranchStatus(loc, newStatus) {
                    loc.status = newStatus;
                    this.recordLog('CHANGE_BRANCH_STATUS', 'Branch ' + loc.id, `Changed branch "${loc.name}" status to ${newStatus}`);
                    this.addToast(`เปลี่ยนสถานะสาขา ${loc.id} เป็น ${newStatus}`, 'info');
                },

                // USER ADMIN FUNCTIONS
                openCreateUserModal() {
                    this.userModalBranchSearch = '';
                    this.userModalOnlySelected = false;
                    this.userModal.isEdit = false;
                    this.userModal.editUserId = null;
                    this.userModal.form = { name: '', role: 'auditee', companyScope: 'COMP_01', branchIds: ['101'], password: '123', permissions: { inspect: false, editAction: true, verify: false, export: false } };
                    this.userModal.open = true;
                },
                openEditUserModal(user) {
                    this.userModalBranchSearch = '';
                    this.userModalOnlySelected = false;
                    this.userModal.isEdit = true;
                    this.userModal.editUserId = user.id;
                    this.userModal.form = {
                        name: user.name,
                        role: user.role,
                        companyScope: user.companyScope,
                        branchIds: [...user.branchIds],
                        password: user.password || '123',
                        permissions: { ...user.permissions }
                    };
                    this.userModal.open = true;
                },
                toggleUserModalBranch(branchId) {
                    if (branchId === 'ALL') {
                        this.userModal.form.branchIds = ['ALL'];
                    } else {
                        this.userModal.form.branchIds = this.userModal.form.branchIds.filter(id => id !== 'ALL');
                        if (this.userModal.form.branchIds.includes(branchId)) {
                            this.userModal.form.branchIds = this.userModal.form.branchIds.filter(id => id !== branchId);
                            if (this.userModal.form.branchIds.length === 0) this.userModal.form.branchIds = [branchId];
                        } else {
                            this.userModal.form.branchIds.push(branchId);
                        }
                    }
                },
                submitUserForm() {
                    if (!this.userModal.form.name) {
                        this.addToast('กรุณากรอกชื่อผู้ใช้', 'warning');
                        return;
                    }
                    if (this.userModal.isEdit) {
                        const target = this.userList.find(u => u.id === this.userModal.editUserId);
                        if (target) {
                            Object.assign(target, this.userModal.form);
                            this.recordLog('EDIT_USER', 'User #' + target.id, `Updated user "${target.name}" (Role: ${target.role})`);
                            this.addToast('บันทึกแก้ไขข้อมูลผู้ใช้สำเร็จ', 'success');
                        }
                    } else {
                        const newId = Date.now();
                        this.userList.push({
                            id: newId,
                            ...this.userModal.form,
                            isLocked: false,
                            failCount: 0
                        });
                        this.recordLog('CREATE_USER', 'User #' + newId, `Created new user "${this.userModal.form.name}" (Role: ${this.userModal.form.role})`);
                        this.addToast('สร้างผู้ใช้ใหม่สำเร็จ', 'success');
                    }
                    this.userModal.open = false;
                },
                quickResetPassword(user) {
                    this.showConfirmDialog('🔑 รีเซ็ตรหัสผ่าน', `คุณต้องการรีเซ็ตรหัสผ่านของ ${user.name} เป็น "123" ใช่หรือไม่?`, () => {
                        user.password = '123';
                        user.failCount = 0;
                        user.isLocked = false;
                        user.lockedUntil = null;
                        this.recordLog('RESET_PASSWORD', 'User #' + user.id, `Reset password for "${user.name}" to default`);
                        this.addToast(`รีเซ็ตรหัสผ่านของ ${user.name} เป็น 123 เรียบร้อย`, 'success');
                    });
                },
                toggleUserLock(user) {
                    user.isLocked = !user.isLocked;
                    if (!user.isLocked) {
                        user.failCount = 0;
                        user.lockedUntil = null;
                    }
                    const statusText = user.isLocked ? 'LOCKED' : 'UNLOCKED';
                    this.recordLog('CHANGE_USER_STATUS', 'User #' + user.id, `Changed user "${user.name}" account status to ${statusText}`);
                    this.addToast(`${user.isLocked ? '🔒 ล็อก' : '🔓 ปลดล็อก'} บัญชี ${user.name} เรียบร้อย`, user.isLocked ? 'warning' : 'success');
                },
                confirmDeleteUser(user) {
                    this.showConfirmDialog('🗑️ ลบผู้ใช้', `คุณแน่ใจหรือไม่ว่าต้องการลบผู้ใช้ ${user.name}?`, () => {
                        this.userList = this.userList.filter(u => u.id !== user.id);
                        this.recordLog('DELETE_USER', 'User #' + user.id, `Deleted user "${user.name}" (${user.role})`);
                        this.addToast(`ลบผู้ใช้ ${user.name} เรียบร้อย`, 'info');
                    });
                },

                // ISSUE WORKSPACE ACTIONS
                resetIssueFilters() {
                    this.filterIssueStatus = 'ALL';
                    this.filterIssueSeverity = 'ALL';
                    this.filterIssueCompany = 'ALL';
                    this.filterIssueStore = 'ALL';
                    this.filterIssueCategory = 'ALL';
                },
                rejectIssue(issue) {
                    this.showConfirmDialog('❌ Reject ตีกลับงาน', `ระบุเหตุผลการ Reject ข้อบกพร่อง "${issue.title}":`, (reason) => {
                        if (!reason || reason.trim() === '') {
                            this.addToast('กรุณาระบุเหตุผลการ Reject', 'warning');
                            return;
                        }
                        issue.verificationComment = reason;
                        issue.rejectCount = (issue.rejectCount || 0) + 1;

                        if (!issue.rejectionHistory) issue.rejectionHistory = [];
                        issue.rejectionHistory.push({
                            timestamp: new Date().toISOString().replace('T', ' ').substring(0, 16),
                            rejectedBy: this.currentUser.name + ' (' + this.currentRole.toUpperCase() + ')',
                            reason: reason
                        });

                        if (issue.rejectCount >= 3) {
            issue.status = 'Escalated';
            this.addToast('🚨 ตีกลับสะสมครบ 3 ครั้ง! ยกระดับเคสสู่ Escalated', 'error');
        } else {
            issue.status = 'Rejected';
            this.addToast(`ตีกลับงานเรียบร้อย (ครั้งที่ ${issue.rejectCount}/3)`, 'warning');
        }
        issue.reviewStatus = issue.status;
        const allAudits = this.auditList || this.assessmentList || this.audits || this.assessments || [];
        const _tId1 = issue.auditId || issue.assessmentId;
        const parentAudit = allAudits.find(a =>
            _tId1 ? String(a.id) === String(_tId1) : String(a.storeCode || '') === String(issue.storeCode || '')
        );
        if (parentAudit) {
            parentAudit.rejectedCount = Number(parentAudit.rejectedCount ?? parentAudit.rejectCount ?? 0) + 1;
            parentAudit.rejectCount = parentAudit.rejectedCount;
            parentAudit.reviewStatus = 'Rejected';
            parentAudit.headerStatus = issue.rejectCount >= 3 ? 'Escalated' : 'Rejected';
            parentAudit.status = issue.rejectCount >= 3 ? 'Escalated' : 'Rejected';
        }
        if (typeof this.syncParentAuditStatus === 'function') {
            this.syncParentAuditStatus(issue);
        }
        if (typeof this.saveState === 'function') {
            this.saveState();
        }
                        this.recordLog('REJECT_ISSUE', 'issue #' + issue.id, 'Rejected issue with reason: ' + reason);
                    }, true, 'ระบุเหตุผล เช่น รูปถ่ายหลังแก้ไขไม่ชัดเจน');
                },
                verifyIssueAction(issue, decision) {
                    if (decision === 'APPROVE') {
    this.showConfirmDialog('✅ อนุมัติงานแก้ไข', `ยืนยันอนุมัติปิดเคส "${issue.title}"?`, (comment) => {
        issue.verificationComment = comment || 'อนุมัติเรียบร้อยผ่าน Instant Assessment Report';
        issue.status = 'Closed';
        issue.approvalStatus = 'Approved';
        issue.reviewStatus = 'Approved';
        this.syncParentAuditStatus(issue);

        const _tId2 = issue.auditId || issue.assessmentId;
        const parentAudit = (this.auditList || this.assessmentList || []).find(a =>
            _tId2 ? String(a.id) === String(_tId2) : String(a.storeCode || '') === String(issue.storeCode || '')
        );
        if (parentAudit) {
            const rejNum = Number(parentAudit.rejectedCount ?? parentAudit.rejectCount ?? 0);
            if (rejNum === 0) {
                parentAudit.approvalStatus = 'Approved';
                parentAudit.reviewStatus = 'Approved';
                if (parentAudit.status === 'Open Defect' || parentAudit.status === 'Submitted') {
                    parentAudit.headerStatus = 'Closed';
                }
            }
        }

        if (typeof this.saveState === 'function') this.saveState();
        this.recordLog('APPROVE_ISSUE', 'issue #' + issue.id, 'Approved and closed issue');
        this.addToast('✅ อนุมัติการแก้ไขและปิดเคสสำเร็จ', 'success');
    }, true, 'ระบุหมายเหตุการอนุมัติ (ถ้ามี)...');
}
                },

                templateFilterType: 'ALL',

                // CR-012 & Phase 9.1: Enterprise Search & Navigation Enhancement State
                globalSearchOpen: false,
                globalSearchQuery: '',
                enterpriseSearchScope: 'ALL',
                enterpriseSearchActiveIndex: 0,
                enterpriseRecentSearches: JSON.parse(localStorage.getItem('uwp_enterprise_recent_q_v91') || '[]'),
                searchCategories: ['All', 'Companies', 'Locations', 'Users', 'Templates', 'Assessments', 'Issues'],

                openGlobalSearchModal() {
                    this.globalSearchOpen = true;
                    this.enterpriseSearchActiveIndex = 0;
                    this.$nextTick(() => {
                        if (this.$refs.globalSearchInput) {
                            this.$refs.globalSearchInput.focus();
                            this.$refs.globalSearchInput.select();
                        }
                    });
                },

                closeGlobalSearchModal() {
                    this.globalSearchOpen = false;
                    this.enterpriseSearchActiveIndex = 0;
                },

                focusHeaderSearch() {
                    this.openGlobalSearchModal();
                },

                // CR-009 Rejection History Modal State
                rejectionHistoryModal: {
                    open: false,
                    issue: null
                },

// === [STEP 1] SMART SEARCH HELPERS (Thai/English + Partial Match + Case Insensitive) ===
        smartNormalizeText(val) {
            if (val === null || val === undefined) return '';
            return String(val)
                .toLowerCase()
                .normalize('NFC')
                .replace(/\s+/g, ' ')
                .trim();
        },

        getBilingualSearchAliases(rawQuery) {
            const q = this.smartNormalizeText(rawQuery);
            if (!q) return [];

            const synonymMap = [
                ['companies', 'company', 'บริษัท', 'องค์กร', 'สำนักงานใหญ่'],
                ['locations', 'location', 'branch', 'branches', 'store', 'stores', 'สาขา', 'สถานที่', 'หน้าร้าน'],
                ['users', 'user', 'staff', 'member', 'auditor', 'ผู้ใช้', 'พนักงาน', 'ผู้ใช้งาน', 'ผู้ตรวจ'],
                ['templates', 'template', 'form', 'checklist', 'เทมเพลต', 'แม่แบบ', 'แบบฟอร์ม', 'หัวข้อตรวจ'],
                ['assessments', 'assessment', 'audit', 'inspection', 'ประเมิน', 'ตรวจประเมิน', 'ตรวจสาขา', 'ผลตรวจ'],
                ['issues', 'issue', 'defect', 'finding', 'problem', 'nc', 'ข้อบกพร่อง', 'ปัญหา', 'รายการค้าง', 'จุดแก้ไข']
            ];

            const expanded = new Set([q]);
            synonymMap.forEach(group => {
                const matched = group.some(term => {
                    const normTerm = this.smartNormalizeText(term);
                    return q.includes(normTerm) || normTerm.includes(q);
                });
                if (matched) {
                    group.forEach(term => expanded.add(this.smartNormalizeText(term)));
                }
            });

            return Array.from(expanded);
        },

        matchesSmartQuery(fields, rawQuery) {
            const cleanQuery = this.smartNormalizeText(rawQuery);
            if (!cleanQuery) return true;

            const combinedText = (Array.isArray(fields) ? fields : [fields])
                .map(f => this.smartNormalizeText(f))
                .filter(Boolean)
                .join(' | ');

            if (!combinedText) return false;

            const tokens = cleanQuery.split(' ').filter(Boolean);
            return tokens.every(token => {
                const candidates = this.getBilingualSearchAliases(token);
                return candidates.some(cand => combinedText.includes(cand));
            });
        },

// === [STEP 2] SEARCH CATEGORY FILTER HELPERS ===
        setEnterpriseSearchCategory(category) {
            const validCategories = ['All', 'Companies', 'Locations', 'Users', 'Templates', 'Assessments', 'Issues'];
            const matched = validCategories.find(c => c.toLowerCase() === String(category || 'All').toLowerCase());
            this.enterpriseSearchScope = matched || 'All';
            this.enterpriseSearchActiveIndex = 0;
        },

        resetEnterpriseSearchCategory() {
            this.enterpriseSearchScope = 'All';
            this.enterpriseSearchActiveIndex = 0;
        },

        filterResultsByCategory(items, selectedCategory) {
            const cat = String(selectedCategory || this.enterpriseSearchScope || 'All').trim();
            if (!Array.isArray(items)) return [];
            if (!cat || cat.toLowerCase() === 'all') return items;

            return items.filter(item => {
                const itemCat = String((item && (item.category || item.type || item.module)) || '').toLowerCase();
                return itemCat === cat.toLowerCase();
            });
        },

// === [STEP 3] SEARCH RANKING HELPERS (Best Match / Related Results / Other Results) ===
        computeEnterpriseRankScore(primaryFields, secondaryFields, rawQuery) {
            const q = this.smartNormalizeText(rawQuery);
            if (!q) return 0;

            let bestScore = 0;

            // 1. ตรวจจากฟิลด์หลัก (ชื่อ, รหัส)
            (primaryFields || []).forEach(raw => {
                const text = this.smartNormalizeText(raw);
                if (!text) return;
                if (text === q) bestScore = Math.max(bestScore, 100);
                else if (text.startsWith(q)) bestScore = Math.max(bestScore, 85);
                else if (text.includes(q)) bestScore = Math.max(bestScore, 65);
            });

            // 2. ตรวจจากฟิลด์รอง (รายละเอียด, สถานะ, หมวดหมู่)
            (secondaryFields || []).forEach(raw => {
                const text = this.smartNormalizeText(raw);
                if (!text) return;
                if (text === q) bestScore = Math.max(bestScore, 75);
                else if (text.startsWith(q)) bestScore = Math.max(bestScore, 60);
                else if (text.includes(q)) bestScore = Math.max(bestScore, 50);
            });

            // 3. กรณีเจอผ่านคำพ้องไทย-อังกฤษ (Bilingual Aliases)
            if (bestScore === 0) {
                bestScore = 35;
            }

            return bestScore;
        },

        getRankedSearchGroups() {
            const all = this.getGlobalSearchResults();
            return {
                best: all.filter(item => (item.score || 0) >= 80),
                related: all.filter(item => (item.score || 0) >= 50 && (item.score || 0) < 80),
                other: all.filter(item => (item.score || 0) < 50)
            };
        },

                // CR-011 User Multi-Field Filter State
                userSearchQuery: '',
                userRoleFilter: 'ALL',
                userCompanyFilter: 'ALL',
                userStatusFilter: 'ALL',

                // Report Filter Controls
                reportFilterStartDate: '2026-11-01',
                reportFilterEndDate: '2026-11-30',
                reportFilterBranch: 'ALL',

                // Audit Filter Controls
                auditFilterSearch: '',
                auditFilterStatus: 'ALL',
                auditFilterGrade: 'ALL',
                auditFilterDate: '',

                // Location Filter Controls
                branchSearchQuery: '',
                branchRegionFilter: 'ALL',
                
                toasts: [],
                addToast(message, type = 'info') {
                    const id = Date.now();
                    this.toasts.push({ id, message, type });
                    setTimeout(() => this.removeToast(id), 4000);
                },
                removeToast(id) {
                    this.toasts = this.toasts.filter(t => t.id !== id);
                },

                // High Z-Index Confirm Dialog Modal State
                confirmModal: {
                    open: false, title: '', message: '', needInput: false, inputValue: '', inputPlaceholder: '', onConfirm: null
                },
                showConfirmDialog(title, message, callback, needInput = false, placeholder = '') {
                    this.confirmModal.title = title;
                    this.confirmModal.message = message;
                    this.confirmModal.needInput = needInput;
                    this.confirmModal.inputValue = '';
                    this.confirmModal.inputPlaceholder = placeholder;
                    this.confirmModal.onConfirm = callback;
                    this.confirmModal.open = true;
                },
                executeConfirmAction() {
                    if (this.confirmModal.onConfirm) {
                        this.confirmModal.onConfirm(this.confirmModal.inputValue);
                    }
                    this.confirmModal.open = false;
                },

                templateHeaderModal: {
                    open: false, isEdit: false, editTemplateId: null, form: { title: '', category: '', status: 'Draft', assignedBranches: [], evaluationType: 'Checklist' }
                },

                // Company Master Modal State
                companyModal: {
                    open: false, isEdit: false, editCompanyId: null, form: { id: '', name: '', taxId: '', category: '', address: '', phone: '', email: '', isActive: true }
                },

                // Location / Branch Modal State
                locationModal: {
                    open: false, isEdit: false, editLocationId: null, form: { id: '', name: '', companyId: 'COMP_01', region: 'Central', address: '', managerUserId: '', managerName: '', managerPhone: '', status: 'Active' }
                },

                // User Admin Modal State
                userModal: {
                    open: false, isEdit: false, editUserId: null, form: { name: '', role: 'auditee', companyScope: 'COMP_01', branchIds: ['101'], password: '123', permissions: { inspect: false, editAction: true, verify: false, export: false } }
                },

                itemBuilderModal: { open: false, template: null },
                newItemForm: { category: 'หมวดหมู่ทั่วไป', title: '', fullScore: 10, passThreshold: null, allowNA: true, isRequired: true, requirePhoto: true },

                reportModal: { open: false, audit: null },
                reportPrintLayout: 'card',
                reportPrintOrientation: 'portrait',
                reportPrintScope: 'all',
                _searchCacheKey: '',
                _searchCacheResults: [],
                _scoreCacheKey: '',
                _scoreCacheVal: null,
                _auditsCacheKey: '',
                _auditsCacheVal: [],
                _issuesCacheKey: '',
                _issuesCacheVal: [],
                showQaBanner: false,
                showDashboardInsights: false,
                showCategoryHierarchy: false,
                catHierarchyMode: 'defects',
                invFilterSearch: '',
                invFilterStatus: 'ALL',
                invFilterType: 'ALL',
                selectedInvId: 9001,
                investigationList: [
                    {
                        id: 9001,
                        caseNo: 'INV-2026-001',
                        sourceIssueId: 102,
                        companyId: 'COMP_01',
                        storeCode: '101',
                        caseType: 'Quality Critical',
                        title: 'ป้ายราคาสินค้าไม่ตรงกับระบบ POS (กรณีเกิดซ้ำหลังตีกลับ)',
                        incidentDate: '2026-11-03',
                        estimatedLoss: 0,
                        involvedPersons: 'พนักงานแคชเชียร์กะเช้า / ผจก.สาขา 101',
                        leadInvestigator: 'คุณเป๊ปซี่ (Area Manager)',
                        rootCauseCategory: 'ขั้นตอน/SOP (Method)',
                        why1: 'ป้ายราคาบนชั้นวางไม่อัปเดตหลังปรับราคาในระบบ POS',
                        why2: 'สาขาไม่ได้พิมพ์ป้ายราคาใหม่ช่วงเปิดร้าน',
                        why3: 'ไม่มี Checklist ตรวจเทียบป้ายราคาก่อนเปิดทำการประจำวัน',
                        why4: 'ไม่มีผู้ทวนสอบป้ายราคาหลังเปลี่ยนโปรโมชัน',
                        why5: 'ขาดขั้นตอนมาตรฐานการปิดรอบโปรโมชันและสุ่มตรวจรายสัปดาห์',
                        preventiveAction: 'กำหนดให้หัวหน้ากะสุ่มตรวจป้ายราคา 10 รายการทุกเช้าวันจันทร์และวันพฤหัสบดี',
                        decisionSummary: 'ตักเตือนเป็นลายลักษณ์อักษรและให้ส่งหลักฐานสุ่มตรวจต่อเนื่อง 2 สัปดาห์',
                        status: 'Investigating',
                        notes: [
                            { by: 'คุณเป๊ปซี่ (Area Manager)', time: '2026-11-03 15:00', text: 'เปิดใบสอบสวนจาก Issue #102 เพื่อตรวจสอบสาเหตุการไม่อัปเดตป้ายราคา' }
                        ]
                    }
                ],
                dashBranchFilter: 'ALL',
                filterIssueCategory: 'ALL',
                dashPeriodMode: 'all',
                dashPeriodYear: String(new Date().getFullYear()),
                dashPeriodMonth: String(new Date().getMonth() + 1),
                dashPeriodQuarter: 'Q' + Math.ceil((new Date().getMonth() + 1) / 3),
                showPeriodTrend: false,
                periodTrendView: 'month',
                reportPresetYear: String(new Date().getFullYear()),
                openNotiMenu: false,
                isHeaderCompact: false,
                showAuditFilters: false,
                showIssueFilters: false,
                showUserFilters: false,
                auditPage: 1,
                auditPageSize: 20,
                issuePage: 1,
                issuePageSize: 20,
                activityLogPage: 1,
                activityLogPageSize: 20,
                showCompanyMasterPanel: false,
                userModalBranchSearch: '',
                userModalOnlySelected: false,
                _catL1ChartInstance: null,
                _catL2ChartInstance: null,
                getFilteredUserModalBranches() {
                    const q = (this.userModalBranchSearch || '').toLowerCase().trim();
                    const selected = Array.isArray(this.userModal?.form?.branchIds) ? this.userModal.form.branchIds.map(x => String(x)) : [];
                    return (this.locationList || []).filter(loc => {
                        if (this.userModalOnlySelected && !selected.includes(String(loc.id))) return false;
                        if (!q) return true;
                        const text = `${loc.id || ''} ${loc.name || ''} ${loc.companyId || ''} ${loc.region || ''}`.toLowerCase();
                        return text.includes(q);
                    });
                },
                selectAllFilteredUserBranches() {
                    const filtered = this.getFilteredUserModalBranches();
                    const curr = (this.userModal.form.branchIds || []).filter(id => id !== 'ALL');
                    const set = new Set(curr.map(String));
                    filtered.forEach(loc => set.add(String(loc.id)));
                    this.userModal.form.branchIds = Array.from(set);
                },
                clearUserModalBranches() {
                    this.userModal.form.branchIds = [];
                },
                getUsersForBranch(branchId) {
                    const bId = String(branchId || '').trim();
                    return (this.userList || []).filter(u => {
                        const branches = Array.isArray(u.branchIds) ? u.branchIds.map(x => String(x).trim()) : [];
                        return branches.includes('ALL') || branches.includes('*') || branches.includes(bId);
                    });
                },
                getUserNotifications() {
                    if (!this.isLoggedIn || !this.currentUser) return [];
                    const role = String(this.currentRole || '').toLowerCase();
                    const perms = this.currentUser?.permissions || {};
                    const branchIds = Array.isArray(this.currentUser?.branchIds) ? this.currentUser.branchIds.map(b => String(b).trim()) : [];
                    const allBranches = role === 'admin' || branchIds.includes('ALL') || branchIds.includes('*') || branchIds.length === 0;
                    const compScope = String(this.currentUser?.companyScope || 'ALL');
                    const items = [];
                    const nowMs = Date.now();

                    const inUserScope = (recComp, recStore) => {
                        if (compScope !== 'ALL' && String(recComp || '') !== compScope) return false;
                        if (!allBranches && !branchIds.includes(String(recStore || '').trim())) return false;
                        return true;
                    };

                    (this.issueList || []).forEach(iss => {
                        if (!inUserScope(iss.companyId, iss.storeCode)) return;
                        const st = String(iss.status || '');
                        const dueMs = iss.dueDate ? new Date(String(iss.dueDate).replace(' ', 'T')).getTime() : NaN;
                        const isOverdue = !isNaN(dueMs) && dueMs < nowMs && st !== 'Closed';
                        const isNearSla = !isNaN(dueMs) && !isOverdue && (dueMs - nowMs) <= 8 * 3600000 && st !== 'Closed';

                        if ((perms.editAction || role === 'admin') && ['Open Defect', 'Rejected'].includes(st)) {
                            const priority = isOverdue ? 1 : (st === 'Rejected' ? 2 : (isNearSla ? 3 : 4));
                            items.push({
                                id: 'noti-edit-' + iss.id,
                                priority,
                                tag: isOverdue ? 'เกิน SLA' : (st === 'Rejected' ? 'โดนตีกลับ' : (isNearSla ? 'ใกล้ครบ SLA' : 'รอ Action Plan')),
                                tone: isOverdue || st === 'Rejected' ? 'rose' : 'amber',
                                title: `#${iss.id} (${iss.storeCode}) ${iss.title}`,
                                subtitle: `${iss.category} • กำหนด: ${iss.dueDate || '-'}`,
                                targetTab: 'issues',
                                filterStatus: st
                            });
                        }

                        if ((perms.verify || role === 'admin') && ['Pending Verify', 'Action Plan Submitted', 'Resubmitted', 'Escalated'].includes(st)) {
                            const priority = st === 'Escalated' ? 1 : 2;
                            items.push({
                                id: 'noti-ver-' + iss.id,
                                priority,
                                tag: st === 'Escalated' ? 'Escalated 3x' : 'รอตรวจอนุมัติ',
                                tone: st === 'Escalated' ? 'purple' : 'indigo',
                                title: `#${iss.id} (${iss.storeCode}) ${iss.title}`,
                                subtitle: `ส่งแก้ไขโดย: ${iss.actionOwnerName || 'สาขา'} • สถานะ: ${st}`,
                                targetTab: 'issues',
                                filterStatus: st
                            });
                        }
                    });

                    if (perms.inspect || role === 'admin') {
                        (this.auditList || []).forEach(aud => {
                            if (!inUserScope(aud.companyId, aud.storeCode)) return;
                            if (String(aud.status || '').toLowerCase() === 'draft') {
                                items.push({
                                    id: 'noti-aud-' + aud.id,
                                    priority: 5,
                                    tag: 'Draft ค้างส่ง',
                                    tone: 'slate',
                                    title: `${aud.storeCode} - ${aud.storeName}`,
                                    subtitle: `ใบประเมินค้างสถานะ Draft (${aud.dueDate || '-'})`,
                                    targetTab: 'audits',
                                    filterStatus: 'ALL'
                                });
                            }
                        });
                    }

                    if (this.canSeeTab('investigations') && (role === 'admin' || role === 'verifier')) {
                        (this.investigationList || []).forEach(inv => {
                            if (inv.status === 'Closed') return;
                            if (this.selectedCompanyScope !== 'ALL' && String(inv.companyId || '') !== String(this.selectedCompanyScope)) return;
                            items.push({
                                id: 'inv-' + inv.id,
                                priority: 2,
                                title: `🔍 ${inv.caseNo} (${inv.storeCode}) ${inv.title}`,
                                subtitle: `${inv.caseType} • สถานะ: ${inv.status}`,
                                tag: 'ใบสอบสวน',
                                tone: 'purple',
                                targetTab: 'investigations',
                                invId: inv.id
                            });
                        });
                    }
                    return items.sort((a, b) => a.priority - b.priority);
                },
                openNotificationTarget(noti) {
                    if (!noti) return;
                    if (noti.targetTab === 'issues') {
                        this.filterIssueStatus = noti.filterStatus || 'ALL';
                        this.filterIssueCompany = 'ALL';
                        this.filterIssueStore = 'ALL';
                    }
                    if (noti.invId) this.selectedInvId = noti.invId;
                    if (this.canSeeTab(noti.targetTab)) {
                        this.activeTab = noti.targetTab;
                    }
                },
                parseRecordYearMonth(dateStr) {
                    const s = String(dateStr || '').trim();
                    const m = s.match(/(\d{4})-(\d{1,2})/);
                    if (!m) return null;
                    return { year: m[1], month: Number(m[2]) };
                },
                matchesPeriodFilter(dateStr) {
                    if (!this.dashPeriodMode || this.dashPeriodMode === 'all') return true;
                    const ym = this.parseRecordYearMonth(dateStr);
                    if (!ym) return true;
                    if (String(ym.year) !== String(this.dashPeriodYear)) return false;
                    if (this.dashPeriodMode === 'year') return true;
                    if (this.dashPeriodMode === 'month') return Number(ym.month) === Number(this.dashPeriodMonth);
                    if (this.dashPeriodMode === 'quarter') {
                        const qMap = { Q1: [1, 2, 3], Q2: [4, 5, 6], Q3: [7, 8, 9], Q4: [10, 11, 12] };
                        const allowed = qMap[this.dashPeriodQuarter] || [1, 2, 3];
                        return allowed.includes(Number(ym.month));
                    }
                    return true;
                },
                getAvailablePeriodYears() {
                    const curY = new Date().getFullYear();
                    const years = new Set([String(curY - 1), String(curY), String(curY + 1)]);
                    (this.auditList || []).forEach(a => { const ym = this.parseRecordYearMonth(a.submittedAt || a.createdTime || a.dueDate); if (ym) years.add(ym.year); });
                    (this.issueList || []).forEach(i => { const ym = this.parseRecordYearMonth(i.createdTime || i.dueDate || i.targetDate); if (ym) years.add(ym.year); });
                    return Array.from(years).sort().reverse();
                },
                getDashboardPeriodLabel() {
                    if (this.dashPeriodMode === 'all') return 'ทุกช่วงเวลา (All Time)';
                    if (this.dashPeriodMode === 'year') return `ทั้งปี ${this.dashPeriodYear}`;
                    if (this.dashPeriodMode === 'quarter') return `${this.dashPeriodQuarter} ปี ${this.dashPeriodYear}`;
                    const mNames = ['', 'ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
                    return `${mNames[Number(this.dashPeriodMonth)] || this.dashPeriodMonth} ${this.dashPeriodYear}`;
                },
                setDashboardPeriod(mode) {
                    this.dashPeriodMode = mode;
                    this.refreshDashboardPeriodCharts();
                },
                refreshDashboardPeriodCharts() {
                    this.$nextTick(() => {
                        if (typeof this.initCharts === 'function') this.initCharts();
                        if (this.showCategoryHierarchy) this.renderCategoryHierarchyCharts();
                        if (this.showPeriodTrend) this.renderPeriodTrendChart();
                    });
                },
                getPeriodTrendStats() {
                    const role = String(this.currentRole || '').toLowerCase();
                    const branchIds = Array.isArray(this.currentUser?.branchIds) ? this.currentUser.branchIds.map(x => String(x).trim()) : [];
                    const allBranches = role === 'admin' || role === 'verifier' || role === 'manager' || branchIds.includes('ALL') || branchIds.length === 0;
                    const yr = String(this.dashPeriodYear || '2026');
                    const scopedAudits = (this.auditList || []).filter(a => {
                        if (this.selectedCompanyScope !== 'ALL' && String(a.companyId || '') !== String(this.selectedCompanyScope)) return false;
                        if (!allBranches && !branchIds.includes(String(a.storeCode || '').trim())) return false;
                        if (this.dashBranchFilter && this.dashBranchFilter !== 'ALL' && String(a.storeCode || '').trim() !== String(this.dashBranchFilter).trim()) return false;
                        const ym = this.parseRecordYearMonth(a.submittedAt || a.createdTime || a.dueDate);
                        return ym && ym.year === yr;
                    });
                    const scopedIssues = (this.issueList || []).filter(i => {
                        if (this.selectedCompanyScope !== 'ALL' && String(i.companyId || '') !== String(this.selectedCompanyScope)) return false;
                        if (!allBranches && !branchIds.includes(String(i.storeCode || '').trim())) return false;
                        if (this.dashBranchFilter && this.dashBranchFilter !== 'ALL' && String(i.storeCode || '').trim() !== String(this.dashBranchFilter).trim()) return false;
                        const ym = this.parseRecordYearMonth(i.createdTime || i.dueDate || i.targetDate);
                        return ym && ym.year === yr;
                    });

                    const mLabels = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
                    const qLabels = [
                        { key: 'Q1', label: 'Q1 (ไตรมาส 1: ม.ค.–มี.ค.)', months: [1, 2, 3] },
                        { key: 'Q2', label: 'Q2 (ไตรมาส 2: เม.ย.–มิ.ย.)', months: [4, 5, 6] },
                        { key: 'Q3', label: 'Q3 (ไตรมาส 3: ก.ค.–ก.ย.)', months: [7, 8, 9] },
                        { key: 'Q4', label: 'Q4 (ไตรมาส 4: ต.ค.–ธ.ค.)', months: [10, 11, 12] }
                    ];
                    const buckets = this.periodTrendView === 'quarter'
                        ? qLabels
                        : mLabels.map((lbl, idx) => ({ key: `M${idx + 1}`, label: `${lbl} ${yr}`, months: [idx + 1] }));

                    const rows = buckets.map(b => {
                        const aList = scopedAudits.filter(a => {
                            const ym = this.parseRecordYearMonth(a.submittedAt || a.createdTime || a.dueDate);
                            return ym && b.months.includes(ym.month);
                        });
                        const iList = scopedIssues.filter(i => {
                            const ym = this.parseRecordYearMonth(i.createdTime || i.dueDate || i.targetDate);
                            return ym && b.months.includes(ym.month);
                        });
                        const avgScore = aList.length > 0 ? Math.round(aList.reduce((s, a) => s + Number(a.score || 0), 0) / aList.length) : 0;
                        const closed = iList.filter(i => i.status === 'Closed').length;
                        const closedPct = iList.length > 0 ? Math.round((closed / iList.length) * 100) : 0;
                        return { key: b.key, label: b.label, audits: aList.length, avgScore, defects: iList.length, closed, closedPct };
                    });
                    return { rows };
                },
                togglePeriodTrend() {
                    this.showPeriodTrend = !this.showPeriodTrend;
                    if (this.showPeriodTrend) {
                        this.$nextTick(() => this.renderPeriodTrendChart());
                    } else if (this._periodTrendChartInstance) {
                        try { this._periodTrendChartInstance.stop(); this._periodTrendChartInstance.destroy(); } catch (e) {}
                        this._periodTrendChartInstance = null;
                    }
                },
                setPeriodTrendView(view) {
                    this.periodTrendView = view;
                    this.$nextTick(() => this.renderPeriodTrendChart());
                },
                renderPeriodTrendChart() {
                    if (!this.showPeriodTrend || typeof Chart === 'undefined' || typeof document === 'undefined') return;
                    const c = document.getElementById('periodTrendChart');
                    if (!c || !c.isConnected || c.offsetParent === null) return;
                    const existing = (typeof Chart.getChart === 'function') ? Chart.getChart(c) : null;
                    if (existing) { try { existing.stop(); existing.destroy(); } catch (e) {} }
                    if (this._periodTrendChartInstance) { try { this._periodTrendChartInstance.stop(); this._periodTrendChartInstance.destroy(); } catch (e) {} this._periodTrendChartInstance = null; }
                    const stats = this.getPeriodTrendStats();
                    const isDark = this.themeMode === 'dark';
                    const txtClr = isDark ? '#e2e8f0' : '#334155';
                    const gridClr = isDark ? 'rgba(148,163,184,0.18)' : 'rgba(15,23,42,0.08)';
                    this._periodTrendChartInstance = new Chart(c.getContext('2d'), {
                        type: 'bar',
                        data: {
                            labels: stats.rows.map(r => r.label),
                            datasets: [
                                { label: 'จำนวนใบประเมิน', data: stats.rows.map(r => r.audits), backgroundColor: '#2563eb', borderRadius: 6 },
                                { label: 'Defect ทั้งหมด', data: stats.rows.map(r => r.defects), backgroundColor: '#f43f5e', borderRadius: 6 }
                            ]
                        },
                        options: {
                            responsive: true,
                            maintainAspectRatio: false,
                            animation: false,
                            plugins: { legend: { position: 'top', labels: { color: txtClr, font: { family: 'Prompt, sans-serif', size: 11 } } } },
                            scales: {
                                x: { grid: { display: false }, ticks: { color: txtClr, font: { family: 'Prompt, sans-serif', size: 10 } } },
                                y: { beginAtZero: true, grid: { color: gridClr }, ticks: { color: txtClr, stepSize: 1, precision: 0 } }
                            }
                        }
                    });
                },
                applyReportPeriodPreset(preset) {
                    const yr = String(this.reportPresetYear || '2026');
                    if (preset === 'ALL') { this.reportFilterStartDate = ''; this.reportFilterEndDate = ''; return; }
                    if (preset === 'YEAR') { this.reportFilterStartDate = `${yr}-01-01`; this.reportFilterEndDate = `${yr}-12-31`; return; }
                    if (preset === 'Q1') { this.reportFilterStartDate = `${yr}-01-01`; this.reportFilterEndDate = `${yr}-03-31`; return; }
                    if (preset === 'Q2') { this.reportFilterStartDate = `${yr}-04-01`; this.reportFilterEndDate = `${yr}-06-30`; return; }
                    if (preset === 'Q3') { this.reportFilterStartDate = `${yr}-07-01`; this.reportFilterEndDate = `${yr}-09-30`; return; }
                    if (preset === 'Q4') { this.reportFilterStartDate = `${yr}-10-01`; this.reportFilterEndDate = `${yr}-12-31`; return; }
                    if (preset === 'MONTH') {
                        const now = new Date();
                        const m = String(now.getMonth() + 1).padStart(2, '0');
                        const lastDay = new Date(Number(yr), now.getMonth() + 1, 0).getDate();
                        this.reportFilterStartDate = `${yr}-${m}-01`;
                        this.reportFilterEndDate = `${yr}-${m}-${String(lastDay).padStart(2, '0')}`;
                    }
                },
                getDashboardPeriodSummary() {
                    const role = String(this.currentRole || '').toLowerCase();
                    const branchIds = Array.isArray(this.currentUser?.branchIds) ? this.currentUser.branchIds.map(x => String(x).trim()) : [];
                    const allBranches = role === 'admin' || role === 'verifier' || role === 'manager' || branchIds.includes('ALL') || branchIds.length === 0;
                    const audits = (this.auditList || []).filter(a => {
                        if (this.selectedCompanyScope !== 'ALL' && String(a.companyId || '') !== String(this.selectedCompanyScope)) return false;
                        if (!allBranches && !branchIds.includes(String(a.storeCode || '').trim())) return false;
                        if (this.dashBranchFilter && this.dashBranchFilter !== 'ALL' && String(a.storeCode || '').trim() !== String(this.dashBranchFilter).trim()) return false;
                        if (!this.matchesPeriodFilter(a.submittedAt || a.createdTime || a.dueDate)) return false;
                        return true;
                    });
                    const defects = (this.issueList || []).filter(i => {
                        if (this.selectedCompanyScope !== 'ALL' && String(i.companyId || '') !== String(this.selectedCompanyScope)) return false;
                        if (!allBranches && !branchIds.includes(String(i.storeCode || '').trim())) return false;
                        if (this.dashBranchFilter && this.dashBranchFilter !== 'ALL' && String(i.storeCode || '').trim() !== String(this.dashBranchFilter).trim()) return false;
                        if (!this.matchesPeriodFilter(i.createdTime || i.dueDate || i.targetDate)) return false;
                        return true;
                    });
                    const avgScore = audits.length > 0 ? Math.round(audits.reduce((s, a) => s + Number(a.score || 0), 0) / audits.length) : 0;
                    return { auditsCount: audits.length, avgScore, defectsCount: defects.length };
                },
                drillDownToIssues(categoryName) {
                    if (!this.canSeeTab('issues')) {
                        this.addToast('สิทธิ์ปัจจุบันไม่สามารถเปิดหน้า Action & Issue Tracker ได้', 'info');
                        return;
                    }
                    this.filterIssueCategory = String(categoryName || 'ALL').trim();
                    if (this.dashBranchFilter && this.dashBranchFilter !== 'ALL') {
                        this.filterIssueStore = this.dashBranchFilter;
                    }
                    this.issuePage = 1;
                    this.activeTab = 'issues';
                    this.addToast(`แสดงรายการ Defect หมวดหมู่: ${this.filterIssueCategory}`, 'info');
                },
                printDashboardExecutiveSummary() {
                    if (typeof document === 'undefined' || typeof window === 'undefined') return;
                    const esc = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
                    const ps = this.getDashboardPeriodSummary();
                    const ins = this.getDashboardInsights();
                    const ch = this.getCategoryHierarchyStats();
                    const prevView = this.periodTrendView;
                    this.periodTrendView = 'quarter';
                    const qTrend = this.getPeriodTrendStats();
                    this.periodTrendView = prevView;

                    const c1 = document.getElementById('defectCategoryChart') || document.getElementById('defectChart');
                    const c2 = document.getElementById('passFailChart');
                    const img1 = (c1 && typeof c1.toDataURL === 'function') ? c1.toDataURL('image/png', 1.0) : '';
                    const img2 = (c2 && typeof c2.toDataURL === 'function') ? c2.toDataURL('image/png', 1.0) : '';
                    const passRateTxt = document.getElementById('pfPassRate')?.textContent || '-';

                    const scopeLabel = this.selectedCompanyScope === 'ALL' ? 'ทุกบริษัท (All Scope)' : this.selectedCompanyScope;
                    const branchLabel = this.dashBranchFilter === 'ALL' ? 'ทุกสาขา' : `${this.dashBranchFilter} - ${this.getStoreName(this.dashBranchFilter)}`;

                    document.getElementById('uwp-dash-print-temp')?.remove();
                    const box = document.createElement('div');
                    box.id = 'uwp-dash-print-temp';
                    box.style.cssText = 'font-family: Prompt, sans-serif; color: #0f172a; padding: 12px;';
                    box.innerHTML = `
                        <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #0f172a;padding-bottom:8px;margin-bottom:10px;">
                            <div>
                                <div style="font-size:16px;font-weight:800;color:#0f172a;">Espada : Excalibur (UWP) — Executive Dashboard Summary</div>
                                <div style="font-size:11px;color:#475569;">ขอบเขต: <b>${esc(scopeLabel)}</b> | สาขา: <b>${esc(branchLabel)}</b> | ช่วงเวลา: <b>${esc(this.getDashboardPeriodLabel())}</b></div>
                            </div>
                            <div style="text-align:right;font-size:10px;color:#64748b;">
                                <div>จัดทำโดย: ${esc(this.currentUser?.name || '-')}</div>
                                <div>พิมพ์เมื่อ: ${esc(new Date().toLocaleString('th-TH'))}</div>
                            </div>
                        </div>
                        <div style="display:grid;grid-template-columns:repeat(5,1fr);gap:8px;margin-bottom:10px;">
                            <div style="border:1px solid #cbd5e1;border-radius:8px;padding:8px;background:#f8fafc;">
                                <div style="font-size:10px;color:#64748b;">ใบประเมินในรอบ</div>
                                <div style="font-size:16px;font-weight:800;color:#1e3a8a;">${ps.auditsCount} ใบ</div>
                            </div>
                            <div style="border:1px solid #cbd5e1;border-radius:8px;padding:8px;background:#f8fafc;">
                                <div style="font-size:10px;color:#64748b;">คะแนนเฉลี่ยรวม</div>
                                <div style="font-size:16px;font-weight:800;color:#047857;">${ps.auditsCount > 0 ? ps.avgScore + '%' : '-'}</div>
                            </div>
                            <div style="border:1px solid #cbd5e1;border-radius:8px;padding:8px;background:#f8fafc;">
                                <div style="font-size:10px;color:#64748b;">Pass Rate กราฟรวม</div>
                                <div style="font-size:16px;font-weight:800;color:#0369a1;">${esc(passRateTxt)}</div>
                            </div>
                            <div style="border:1px solid #cbd5e1;border-radius:8px;padding:8px;background:#f8fafc;">
                                <div style="font-size:10px;color:#64748b;">Defect ในรอบ</div>
                                <div style="font-size:16px;font-weight:800;color:#be123c;">${ps.defectsCount} ข้อ</div>
                            </div>
                            <div style="border:1px solid #cbd5e1;border-radius:8px;padding:8px;background:#f8fafc;">
                                <div style="font-size:10px;color:#64748b;">Overdue SLA ปัจจุบัน</div>
                                <div style="font-size:16px;font-weight:800;color:#b45309;">${this.getOverdueIssuesCount()} เคส</div>
                            </div>
                        </div>
                        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:10px;">
                            <div style="border:1px solid #cbd5e1;border-radius:8px;padding:8px;text-align:center;">
                                <div style="font-size:11px;font-weight:700;margin-bottom:4px;">Top Defect Categories</div>
                                ${img1 ? `<img src="${img1}" style="max-height:175px;margin:0 auto;display:block;"/>` : '<div style="font-size:11px;color:#94a3b8;padding:30px;">ไม่มีภาพกราฟ</div>'}
                            </div>
                            <div style="border:1px solid #cbd5e1;border-radius:8px;padding:8px;text-align:center;">
                                <div style="font-size:11px;font-weight:700;margin-bottom:4px;">Pass / Fail Ratio by Category</div>
                                ${img2 ? `<img src="${img2}" style="max-height:175px;margin:0 auto;display:block;"/>` : '<div style="font-size:11px;color:#94a3b8;padding:30px;">ไม่มีภาพกราฟ</div>'}
                            </div>
                        </div>
                        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:10px;">
                            <div style="border:1px solid #cbd5e1;border-radius:8px;padding:8px;">
                                <div style="font-size:11px;font-weight:700;margin-bottom:4px;">🏆 Top 3 สาขาคะแนนสูงสุด vs เฝ้าระวัง</div>
                                <div style="font-size:10px;line-height:1.5;">
                                    ${(ins.topUnits || []).map((u, i) => `<div>#${i+1} <b>${esc(u.storeName)}</b>: ${u.score}%</div>`).join('') || '<div>-</div>'}
                                    <div style="border-top:1px dashed #cbd5e1;margin:4px 0;"></div>
                                    ${(ins.bottomUnits || []).map((u) => `<div style="color:#be123c;">⚠️ <b>${esc(u.storeName)}</b>: ${u.score}%</div>`).join('') || ''}
                                </div>
                            </div>
                            <div style="border:1px solid #cbd5e1;border-radius:8px;padding:8px;">
                                <div style="font-size:11px;font-weight:700;margin-bottom:4px;">📌 Top 5 หมวดย่อยที่พบ Defect สูงสุด</div>
                                <div style="font-size:10px;line-height:1.5;">
                                    ${(ch.l2List || []).slice(0, 5).map((x, i) => `<div>${i+1}. <b>${esc(x.name)}</b> — ${x.count} ข้อ (${x.pct}%)</div>`).join('') || '<div>ไม่มีข้อบกพร่องในช่วงเวลานี้</div>'}
                                </div>
                            </div>
                        </div>
                        <div style="border:1px solid #cbd5e1;border-radius:8px;padding:8px;">
                            <div style="font-size:11px;font-weight:700;margin-bottom:4px;">📈 สรุปแนวโน้มรายไตรมาส ประจำปี ${esc(this.dashPeriodYear)}</div>
                            <table style="width:100%;border-collapse:collapse;font-size:10px;">
                                <thead>
                                    <tr style="background:#f1f5f9;">
                                        <th style="border:1px solid #cbd5e1;padding:4px 6px;text-align:left;">ไตรมาส</th>
                                        <th style="border:1px solid #cbd5e1;padding:4px 6px;text-align:center;">ใบประเมิน</th>
                                        <th style="border:1px solid #cbd5e1;padding:4px 6px;text-align:center;">คะแนนเฉลี่ย</th>
                                        <th style="border:1px solid #cbd5e1;padding:4px 6px;text-align:center;">Defect ทั้งหมด</th>
                                        <th style="border:1px solid #cbd5e1;padding:4px 6px;text-align:center;">ปิดจบแล้ว (Closed)</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    ${(qTrend.rows || []).map(r => `<tr>
                                        <td style="border:1px solid #cbd5e1;padding:4px 6px;font-weight:600;">${esc(r.label)}</td>
                                        <td style="border:1px solid #cbd5e1;padding:4px 6px;text-align:center;">${r.audits}</td>
                                        <td style="border:1px solid #cbd5e1;padding:4px 6px;text-align:center;">${r.audits > 0 ? r.avgScore + '%' : '-'}</td>
                                        <td style="border:1px solid #cbd5e1;padding:4px 6px;text-align:center;">${r.defects}</td>
                                        <td style="border:1px solid #cbd5e1;padding:4px 6px;text-align:center;">${r.defects > 0 ? r.closed + ' (' + r.closedPct + '%)' : '-'}</td>
                                    </tr>`).join('')}
                                </tbody>
                            </table>
                        </div>
                    `;
                    document.body.appendChild(box);
                    const wasDark = document.body.classList.contains('uwp-theme-dark');
                    if (wasDark) document.body.classList.remove('uwp-theme-dark');
                    document.body.classList.add('uwp-printing-dashboard');
                    this.recordLog('PRINT_DASHBOARD_SUMMARY', scopeLabel, `Printed 1-Page Executive Dashboard (${this.getDashboardPeriodLabel()})`);
                    const cleanup = () => {
                        document.body.classList.remove('uwp-printing-dashboard');
                        if (wasDark) document.body.classList.add('uwp-theme-dark');
                        document.getElementById('uwp-dash-print-temp')?.remove();
                    };
                    window.addEventListener('afterprint', cleanup, { once: true });
                    setTimeout(() => { window.print(); setTimeout(cleanup, 700); }, 100);
                },
                getOpenInvestigationsCount() {
                    if (!this.canSeeTab('investigations')) return 0;
                    return (this.investigationList || []).filter(inv => {
                        if (this.selectedCompanyScope !== 'ALL' && String(inv.companyId || '') !== String(this.selectedCompanyScope)) return false;
                        return inv.status !== 'Closed';
                    }).length;
                },
                getFilteredInvestigations() {
                    return (this.investigationList || []).filter(inv => {
                        if (this.selectedCompanyScope !== 'ALL' && String(inv.companyId || '') !== String(this.selectedCompanyScope)) return false;
                        if (this.invFilterStatus !== 'ALL' && inv.status !== this.invFilterStatus) return false;
                        if (this.invFilterType !== 'ALL' && inv.caseType !== this.invFilterType) return false;
                        if ((this.invFilterSearch || '').trim()) {
                            const q = this.invFilterSearch.toLowerCase().trim();
                            const hay = `${inv.caseNo} ${inv.title} ${inv.storeCode} ${this.getStoreName(inv.storeCode)} ${inv.involvedPersons}`.toLowerCase();
                            if (!hay.includes(q)) return false;
                        }
                        return true;
                    });
                },
                getSelectedInvestigation() {
                    return (this.investigationList || []).find(inv => inv.id === this.selectedInvId) || null;
                },
                hasInvestigationForIssue(issueId) {
                    return (this.investigationList || []).some(inv => String(inv.sourceIssueId || '') === String(issueId));
                },
                openInvestigationFromIssue(issue) {
                    if (!this.canSeeTab('investigations')) return;
                    const existing = (this.investigationList || []).find(inv => String(inv.sourceIssueId || '') === String(issue.id));
                    if (existing) {
                        this.selectedInvId = existing.id;
                        this.activeTab = 'investigations';
                        return;
                    }
                    const now = new Date();
                    const pad = n => String(n).padStart(2, '0');
                    const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
                    const timeStr = `${today} ${pad(now.getHours())}:${pad(now.getMinutes())}`;
                    const newId = Date.now();
                    const caseNo = `INV-${now.getFullYear()}-${String((this.investigationList || []).length + 1).padStart(3, '0')}`;
                    const newInv = {
                        id: newId,
                        caseNo,
                        sourceIssueId: issue.id,
                        companyId: issue.companyId || 'COMP_01',
                        storeCode: String(issue.storeCode || '101'),
                        caseType: issue.severity === 'CRITICAL' ? 'Safety' : 'Quality Critical',
                        title: issue.title || `สอบสวนเคส #${issue.id}`,
                        incidentDate: String(issue.createdTime || today).slice(0, 10),
                        estimatedLoss: 0,
                        involvedPersons: issue.actionOwnerName || '',
                        leadInvestigator: this.currentUser?.name || 'System Admin',
                        rootCauseCategory: 'ขั้นตอน/SOP (Method)',
                        why1: issue.inspectorRemark || '',
                        why2: '', why3: '', why4: '',
                        why5: issue.rootCause || '',
                        preventiveAction: issue.actionPlan || '',
                        decisionSummary: '',
                        status: 'Open',
                        notes: [
                            { by: this.currentUser?.name || 'Admin', time: timeStr, text: `เปิดใบสอบสวนจาก Issue #${issue.id} (${issue.severity})` }
                        ]
                    };
                    this.investigationList.unshift(newInv);
                    this.selectedInvId = newId;
                    this.activeTab = 'investigations';
                    this.recordLog('CREATE_INVESTIGATION', caseNo, `Opened investigation from Issue #${issue.id} (Branch: ${newInv.storeCode})`);
                    this.addToast(`เปิดใบสอบสวน ${caseNo} เรียบร้อยแล้ว`, 'success');
                },
                createStandaloneInvestigation() {
                    if (!this.canSeeTab('investigations')) return;
                    const now = new Date();
                    const pad = n => String(n).padStart(2, '0');
                    const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
                    const timeStr = `${today} ${pad(now.getHours())}:${pad(now.getMinutes())}`;
                    const newId = Date.now();
                    const caseNo = `INV-${now.getFullYear()}-${String((this.investigationList || []).length + 1).padStart(3, '0')}`;
                    const locs = this.getFilteredLocations();
                    const defaultStore = (this.selectedStoreCode && this.selectedStoreCode !== 'ALL') ? this.selectedStoreCode : (locs[0]?.id || '101');
                    const matchedLoc = (this.locationList || []).find(l => String(l.id) === String(defaultStore));
                    const compId = matchedLoc?.companyId || (this.selectedCompanyScope !== 'ALL' ? this.selectedCompanyScope : 'COMP_01');
                    const newInv = {
                        id: newId,
                        caseNo,
                        sourceIssueId: null,
                        companyId: compId,
                        storeCode: String(defaultStore),
                        caseType: 'Safety',
                        title: 'เหตุการณ์สอบสวนใหม่ (ระบุหัวข้อ)',
                        incidentDate: today,
                        estimatedLoss: 0,
                        involvedPersons: '',
                        leadInvestigator: this.currentUser?.name || 'System Admin',
                        rootCauseCategory: 'ขั้นตอน/SOP (Method)',
                        why1: '', why2: '', why3: '', why4: '', why5: '',
                        preventiveAction: '',
                        decisionSummary: '',
                        status: 'Open',
                        notes: [{ by: this.currentUser?.name || 'Admin', time: timeStr, text: 'สร้างใบสอบสวนใหม่' }]
                    };
                    this.investigationList.unshift(newInv);
                    this.selectedInvId = newId;
                    this.recordLog('CREATE_INVESTIGATION', caseNo, `Created standalone investigation (Branch: ${defaultStore})`);
                    this.addToast(`สร้างใบสอบสวน ${caseNo} แล้ว`, 'success');
                },
                addInvestigationNote(inv, text) {
                    if (!inv || !String(text || '').trim()) return;
                    const now = new Date();
                    const pad = n => String(n).padStart(2, '0');
                    const timeStr = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}`;
                    if (!Array.isArray(inv.notes)) inv.notes = [];
                    inv.notes.unshift({ by: this.currentUser?.name || 'User', time: timeStr, text: String(text).trim() });
                    this.recordLog('ADD_INVESTIGATION_NOTE', inv.caseNo, 'Added fact-finding note');
                },
                onInvestigationStatusChange(inv) {
                    if (!inv) return;
                    this.recordLog('UPDATE_INVESTIGATION', inv.caseNo, `Changed status to ${inv.status}`);
                    this.addToast(`อัปเดตสถานะ ${inv.caseNo} เป็น ${inv.status}`, 'info');
                },
                printInvestigationReport(inv) {
                    if (!inv || typeof document === 'undefined' || typeof window === 'undefined') return;
                    const esc = (s) => String(s || '-').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
                    document.getElementById('uwp-inv-print-temp')?.remove();
                    const box = document.createElement('div');
                    box.id = 'uwp-inv-print-temp';
                    box.style.cssText = 'font-family: Prompt, sans-serif; color: #0f172a; padding: 12px;';
                    box.innerHTML = `
                        <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #0f172a;padding-bottom:8px;margin-bottom:10px;">
                            <div>
                                <div style="font-size:15px;font-weight:800;">Espada : Excalibur (UWP) — ใบรายงานการสอบสวน (Confidential Investigation Report)</div>
                                <div style="font-size:11px;color:#475569;">รหัสเคส: <b>${esc(inv.caseNo)}</b> | ประเภท: <b>${esc(inv.caseType)}</b> | สถานะ: <b>${esc(inv.status)}</b></div>
                            </div>
                            <div style="text-align:right;font-size:10px;color:#64748b;">
                                <div>วันที่เกิดเหตุ: ${esc(inv.incidentDate)}</div>
                                <div>พิมพ์เมื่อ: ${esc(new Date().toLocaleString('th-TH'))}</div>
                            </div>
                        </div>
                        <div style="border:1px solid #cbd5e1;border-radius:8px;padding:8px;margin-bottom:8px;font-size:11px;background:#f8fafc;">
                            <div><b>หัวข้อสอบสวน:</b> ${esc(inv.title)}</div>
                            <div><b>บริษัท / สาขา:</b> ${esc(inv.companyId)} — ${esc(inv.storeCode)} (${esc(this.getStoreName(inv.storeCode))}) | <b>มูลค่าความเสียหาย:</b> ${Number(inv.estimatedLoss || 0).toLocaleString()} บาท</div>
                            <div><b>หัวหน้าผู้สอบสวน:</b> ${esc(inv.leadInvestigator)} | <b>ผู้เกี่ยวข้อง / พยาน:</b> ${esc(inv.involvedPersons)}</div>
                        </div>
                        <div style="border:1px solid #cbd5e1;border-radius:8px;padding:8px;margin-bottom:8px;font-size:10.5px;">
                            <div style="font-weight:700;margin-bottom:4px;">🔎 การวิเคราะห์สาเหตุเชิงลึก (5-Why RCA — หมวด: ${esc(inv.rootCauseCategory)})</div>
                            <div>1. Why 1: ${esc(inv.why1)}</div>
                            <div>2. Why 2: ${esc(inv.why2)}</div>
                            <div>3. Why 3: ${esc(inv.why3)}</div>
                            <div>4. Why 4: ${esc(inv.why4)}</div>
                            <div><b>5. Root Cause (Why 5):</b> ${esc(inv.why5)}</div>
                        </div>
                        <div style="border:1px solid #cbd5e1;border-radius:8px;padding:8px;margin-bottom:8px;font-size:10.5px;">
                            <div style="font-weight:700;margin-bottom:4px;">🗒️ บันทึกข้อเท็จจริงและหลักฐาน</div>
                            ${(inv.notes || []).map(n => `<div>• [${esc(n.time)}] <b>${esc(n.by)}:</b> ${esc(n.text)}</div>`).join('') || '<div>-</div>'}
                        </div>
                        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:14px;font-size:10.5px;">
                            <div style="border:1px solid #cbd5e1;border-radius:8px;padding:8px;"><b>🛡️ มาตรการป้องกัน (CAPA):</b><br>${esc(inv.preventiveAction)}</div>
                            <div style="border:1px solid #cbd5e1;border-radius:8px;padding:8px;"><b>⚖️ ข้อสรุปผล / การดำเนินการ:</b><br>${esc(inv.decisionSummary)}</div>
                        </div>
                        <div style="display:grid;grid-template-columns:1fr 1fr;gap:20px;font-size:10.5px;text-align:center;margin-top:16px;">
                            <div style="border-top:1px solid #64748b;padding-top:6px;">ผู้สอบสวน (${esc(inv.leadInvestigator)})<br>วันที่ ____/____/______</div>
                            <div style="border-top:1px solid #64748b;padding-top:6px;">ผู้อนุมัติ / ผู้บริหาร<br>วันที่ ____/____/______</div>
                        </div>
                    `;
                    document.body.appendChild(box);
                    const wasDark = document.body.classList.contains('uwp-theme-dark');
                    if (wasDark) document.body.classList.remove('uwp-theme-dark');
                    document.body.classList.add('uwp-printing-investigation');
                    this.recordLog('PRINT_INVESTIGATION', inv.caseNo, 'Printed confidential A4 investigation report');
                    const cleanup = () => {
                        document.body.classList.remove('uwp-printing-investigation');
                        if (wasDark) document.body.classList.add('uwp-theme-dark');
                        document.getElementById('uwp-inv-print-temp')?.remove();
                    };
                    window.addEventListener('afterprint', cleanup, { once: true });
                    setTimeout(() => { window.print(); setTimeout(cleanup, 700); }, 100);
                },
                getCategoryHierarchyStats() {
                    const role = String(this.currentRole || '').toLowerCase();
                    const branchIds = Array.isArray(this.currentUser?.branchIds) ? this.currentUser.branchIds.map(x => String(x).trim()) : [];
                    const allBranches = role === 'admin' || role === 'verifier' || role === 'manager' || branchIds.includes('ALL') || branchIds.length === 0;
                    const scopedIssues = (this.issueList || []).filter(i => {
                        if (this.selectedCompanyScope !== 'ALL' && String(i.companyId || '') !== String(this.selectedCompanyScope)) return false;
                        if (!allBranches && !branchIds.includes(String(i.storeCode || '').trim())) return false;
                        if (this.dashBranchFilter && this.dashBranchFilter !== 'ALL' && String(i.storeCode || '').trim() !== String(this.dashBranchFilter).trim()) return false;
                        if (!this.matchesPeriodFilter(i.createdTime || i.dueDate || i.targetDate)) return false;
                        return true;
                    });
                    const scopedAudits = (this.auditList || []).filter(a => {
                        if (this.selectedCompanyScope !== 'ALL' && String(a.companyId || '') !== String(this.selectedCompanyScope)) return false;
                        if (!allBranches && !branchIds.includes(String(a.storeCode || '').trim())) return false;
                        if (this.dashBranchFilter && this.dashBranchFilter !== 'ALL' && String(a.storeCode || '').trim() !== String(this.dashBranchFilter).trim()) return false;
                        if (!this.matchesPeriodFilter(a.submittedAt || a.createdTime || a.dueDate)) return false;
                        return true;
                    });

                    const mapSubToL1 = (sub) => {
                        const s = String(sub || '').toLowerCase();
                        if (s.includes('operations') || s.includes('products') || s.includes('customer') || s.includes('จัดเรียง') || s.includes('คลัง')) {
                            return 'Operations & Business Process (การปฏิบัติงาน)';
                        }
                        if (s.includes('quality') || s.includes('safety') || s.includes('she') || s.includes('grc') || s.includes('ความสะอาด') || s.includes('ป้ายราคา') || s.includes('ปลอดภัย')) {
                            return 'Quality, Safety & Compliance (คุณภาพและความปลอดภัย)';
                        }
                        if (s.includes('people') || s.includes('finance') || s.includes('information') || s.includes('assets') || s.includes('projects')) {
                            return 'Resources & Support Functions (ทรัพยากรและสนับสนุน)';
                        }
                        return 'Custom / Other Categories (หมวดที่กำหนดเอง)';
                    };

                    const l1Map = {};
                    const l2Map = {};
                    scopedIssues.forEach(iss => {
                        const sub = String(iss.category || 'ทั่วไป').trim();
                        const linkedAudit = (this.auditList || []).find(a => String(a.id) === String(iss.auditId));
                        const linkedTpl = linkedAudit && linkedAudit.templateId ? (this.formTemplateHeaders || []).find(t => String(t.id) === String(linkedAudit.templateId)) : null;
                        const l1 = linkedTpl?.category || mapSubToL1(sub);

                        if (!l1Map[l1]) l1Map[l1] = { name: l1, count: 0, subs: {} };
                        l1Map[l1].count += 1;
                        l1Map[l1].subs[sub] = (l1Map[l1].subs[sub] || 0) + 1;

                        if (!l2Map[sub]) l2Map[sub] = { name: sub, l1, count: 0 };
                        l2Map[sub].count += 1;
                    });

                    const total = scopedIssues.length;
                    const fmtPct = (n) => total > 0 ? ((n / total) * 100).toFixed(1) : '0.0';

                    const l1List = Object.values(l1Map).sort((a, b) => b.count - a.count).map(g => ({
                        ...g,
                        pct: fmtPct(g.count),
                        subList: Object.entries(g.subs).map(([k, v]) => ({ name: k, count: v, pct: fmtPct(v) })).sort((a, b) => b.count - a.count)
                    }));
                    const l2List = Object.values(l2Map).sort((a, b) => b.count - a.count).map(x => ({
                        ...x,
                        pct: fmtPct(x.count)
                    }));

                    const l1PfMap = {};
                    const l2PfMap = {};
                    const auditsWithItems = new Set();
                    scopedAudits.forEach(aud => {
                        const items = Array.isArray(aud.items) ? aud.items : [];
                        if (items.length === 0) return;
                        auditsWithItems.add(String(aud.id));
                        const tpl = aud.templateId ? (this.formTemplateHeaders || []).find(t => String(t.id) === String(aud.templateId)) : null;
                        items.forEach(it => {
                            if (!it) return;
                            const st = String(it.passStatus || it.status || '').toUpperCase();
                            if (it.isNA || st === 'NA' || st === 'N/A') return;
                            const sub = String(it.category || 'ทั่วไป').trim();
                            const l1 = tpl?.category || mapSubToL1(sub);
                            const isFail = st === 'FAIL' || it.isFail || it.passed === false || (typeof it.score === 'number' && typeof it.passThreshold === 'number' && it.score < it.passThreshold);
                            if (!l1PfMap[l1]) l1PfMap[l1] = { name: l1, pass: 0, fail: 0 };
                            if (!l2PfMap[sub]) l2PfMap[sub] = { name: sub, pass: 0, fail: 0 };
                            if (isFail) {
                                l1PfMap[l1].fail += 1;
                                l2PfMap[sub].fail += 1;
                            } else {
                                l1PfMap[l1].pass += 1;
                                l2PfMap[sub].pass += 1;
                            }
                        });
                    });
                    // Ensure sample/legacy issues whose parent audit has no items array still appear in Fail counts
                    scopedIssues.forEach(iss => {
                        if (auditsWithItems.has(String(iss.auditId))) return;
                        const sub = String(iss.category || 'ทั่วไป').trim();
                        const linkedAudit = (this.auditList || []).find(a => String(a.id) === String(iss.auditId));
                        const linkedTpl = linkedAudit && linkedAudit.templateId ? (this.formTemplateHeaders || []).find(t => String(t.id) === String(linkedAudit.templateId)) : null;
                        const l1 = linkedTpl?.category || mapSubToL1(sub);
                        if (!l1PfMap[l1]) l1PfMap[l1] = { name: l1, pass: 0, fail: 0 };
                        if (!l2PfMap[sub]) l2PfMap[sub] = { name: sub, pass: 0, fail: 0 };
                        l1PfMap[l1].fail += 1;
                        l2PfMap[sub].fail += 1;
                    });
                    const calcPf = (obj) => Object.values(obj).map(x => {
                        const sum = x.pass + x.fail;
                        return { ...x, total: sum, failRate: sum > 0 ? ((x.fail / sum) * 100).toFixed(1) : '0.0' };
                    }).sort((a, b) => (b.fail - a.fail) || (b.total - a.total));

                    return {
                        l1List,
                        l2List,
                        total,
                        l1PassFail: calcPf(l1PfMap),
                        l2PassFail: calcPf(l2PfMap)
                    };
                },
                setCategoryHierarchyMode(mode) {
                    this.catHierarchyMode = mode;
                    this.$nextTick(() => {
                        if (typeof requestAnimationFrame === 'function') {
                            requestAnimationFrame(() => this.renderCategoryHierarchyCharts());
                        } else {
                            this.renderCategoryHierarchyCharts();
                        }
                    });
                },
                renderCategoryHierarchyCharts() {
                    if (!this.showCategoryHierarchy || typeof Chart === 'undefined' || typeof document === 'undefined') return;
                    const stats = this.getCategoryHierarchyStats();
                    const isDark = this.themeMode === 'dark';
                    const txtClr = isDark ? '#e2e8f0' : '#334155';
                    const subTxtClr = isDark ? '#94a3b8' : '#64748b';
                    const gridClr = isDark ? 'rgba(148,163,184,0.18)' : 'rgba(15,23,42,0.08)';
                    const truncLabel = (str, max = 26) => {
                        const clean = String(str || '').replace(/\s*\([^)]*\)\s*$/, '').trim();
                        const target = clean || String(str || '');
                        return target.length > max ? target.slice(0, max - 1) + '…' : target;
                    };

                    const c1 = document.getElementById('catHierarchyL1Chart');
                    const c2 = document.getElementById('catHierarchyL2Chart');

                    const resetCanvas = (el) => {
                        if (!el) return false;
                        const existing = (typeof Chart.getChart === 'function') ? Chart.getChart(el) : null;
                        if (existing) { try { existing.stop(); existing.destroy(); } catch (e) {} }
                        return !!(el.isConnected && el.offsetParent !== null);
                    };
                    if (this._catL1ChartInstance) { try { this._catL1ChartInstance.stop(); this._catL1ChartInstance.destroy(); } catch (e) {} this._catL1ChartInstance = null; }
                    if (this._catL2ChartInstance) { try { this._catL2ChartInstance.stop(); this._catL2ChartInstance.destroy(); } catch (e) {} this._catL2ChartInstance = null; }
                    const c1Ready = resetCanvas(c1);
                    const c2Ready = resetCanvas(c2);
                    if (!c1Ready && !c2Ready) return;

                    if (this.catHierarchyMode === 'passfail') {
                        const makePfBar = (canvas, rows, maxRows) => {
                            if (!canvas || !canvas.isConnected || canvas.offsetParent === null) return null;
                            const list = rows.slice(0, maxRows);
                            const pfPlugin = {
                                id: 'catPfEndLabel',
                                afterDatasetsDraw(chart) {
                                    const { ctx } = chart;
                                    if (!ctx || !chart.ctx) return;
                                    const meta1 = chart.getDatasetMeta(1);
                                    const meta0 = chart.getDatasetMeta(0);
                                    ctx.save();
                                    ctx.font = "600 10px 'Prompt', sans-serif";
                                    ctx.textBaseline = 'middle';
                                    ctx.fillStyle = txtClr;
                                    list.forEach((row, i) => {
                                        const b1 = meta1?.data?.[i];
                                        const b0 = meta0?.data?.[i];
                                        const anchor = (b1 && b0) ? (b1.x >= b0.x ? b1 : b0) : (b1 || b0);
                                        if (anchor) {
                                            ctx.fillText(`P:${row.pass} / F:${row.fail} (${row.failRate}%)`, anchor.x + 6, anchor.y);
                                        }
                                    });
                                    ctx.restore();
                                }
                            };
                            return new Chart(canvas.getContext('2d'), {
                                type: 'bar',
                                data: {
                                    labels: list.map(x => truncLabel(x.name, 26)),
                                    datasets: [
                                        { label: 'Pass', data: list.map(x => x.pass), backgroundColor: '#10b981', borderRadius: 4 },
                                        { label: 'Fail', data: list.map(x => x.fail), backgroundColor: '#f43f5e', borderRadius: 4 }
                                    ]
                                },
                                plugins: [pfPlugin],
                                options: {
                                    indexAxis: 'y',
                                    responsive: true,
                                    maintainAspectRatio: false,
                                    animation: false,
                                    layout: { padding: { right: 112 } },
                                    plugins: {
                                        legend: { position: 'top', labels: { color: txtClr, font: { family: 'Prompt, sans-serif', size: 11 } } },
                                        tooltip: {
                                            callbacks: {
                                                title: (items) => list[items[0]?.dataIndex]?.name || '',
                                                afterBody: (items) => {
                                                    const r = list[items[0]?.dataIndex];
                                                    return r ? [`รวมตรวจ: ${r.total} ข้อ | อัตราผิด: ${r.failRate}%`] : [];
                                                }
                                            }
                                        }
                                    },
                                    scales: {
                                        x: { stacked: true, beginAtZero: true, grid: { color: gridClr }, ticks: { color: txtClr, stepSize: 1, precision: 0 } },
                                        y: { stacked: true, grid: { display: false }, ticks: { color: txtClr, font: { family: 'Prompt, sans-serif', size: 11 } } }
                                    }
                                }
                            });
                        };
                        this._catL1ChartInstance = makePfBar(c1, stats.l1PassFail, 6);
                        this._catL2ChartInstance = makePfBar(c2, stats.l2PassFail, 8);
                        return;
                    }

                    if (c1Ready) {
                        const centerPlugin = {
                            id: 'catCenterTextPlugin',
                            afterDraw(chart) {
                                const { ctx, chartArea } = chart;
                                if (!ctx || !chart.ctx || !chartArea) return;
                                const cx = (chartArea.left + chartArea.right) / 2;
                                const cy = (chartArea.top + chartArea.bottom) / 2;
                                ctx.save();
                                ctx.textAlign = 'center';
                                ctx.textBaseline = 'middle';
                                ctx.fillStyle = subTxtClr;
                                ctx.font = "600 11px 'Prompt', sans-serif";
                                ctx.fillText('ข้อผิดรวม', cx, cy - 10);
                                ctx.fillStyle = txtClr;
                                ctx.font = "800 17px 'Prompt', sans-serif";
                                ctx.fillText(`${stats.total} ข้อ`, cx, cy + 10);
                                ctx.restore();
                            }
                        };
                        this._catL1ChartInstance = new Chart(c1.getContext('2d'), {
                            type: 'doughnut',
                            data: {
                                labels: stats.l1List.length ? stats.l1List.map(x => `${truncLabel(x.name, 28)} — ${x.count} ข้อ (${x.pct}%)`) : ['ไม่มีข้อบกพร่อง'],
                                datasets: [{
                                    data: stats.l1List.length ? stats.l1List.map(x => x.count) : [1],
                                    backgroundColor: stats.l1List.length ? ['#2563eb', '#f59e0b', '#10b981', '#8b5cf6'] : ['#cbd5e1'],
                                    borderColor: isDark ? '#0f1c36' : '#ffffff',
                                    borderWidth: 2
                                }]
                            },
                            plugins: [centerPlugin],
                            options: {
                                responsive: true,
                                maintainAspectRatio: false,
                                animation: false,
                                cutout: '62%',
                                plugins: {
                                    legend: { position: 'bottom', labels: { color: txtClr, font: { family: 'Prompt, sans-serif', size: 11 }, boxWidth: 12 } },
                                    tooltip: {
                                        callbacks: {
                                            label: (ctx) => {
                                                const item = stats.l1List[ctx.dataIndex];
                                                return item ? `${item.name}: ${item.count} ข้อ (${item.pct}%)` : 'ไม่มีข้อบกพร่อง';
                                            }
                                        }
                                    }
                                }
                            }
                        });
                    }

                    if (c2Ready) {
                        const topL2 = stats.l2List.slice(0, 8);
                        const barEndPlugin = {
                            id: 'catL2EndLabel',
                            afterDatasetsDraw(chart) {
                                const { ctx } = chart;
                                if (!ctx || !chart.ctx) return;
                                const meta = chart.getDatasetMeta(0);
                                ctx.save();
                                ctx.font = "600 10px 'Prompt', sans-serif";
                                ctx.textBaseline = 'middle';
                                ctx.fillStyle = txtClr;
                                topL2.forEach((row, i) => {
                                    const bar = meta?.data?.[i];
                                    if (bar) {
                                        ctx.fillText(`${row.count} ข้อ (${row.pct}%)`, bar.x + 6, bar.y);
                                    }
                                });
                                ctx.restore();
                            }
                        };
                        this._catL2ChartInstance = new Chart(c2.getContext('2d'), {
                            type: 'bar',
                            data: {
                                labels: topL2.map(x => truncLabel(x.name, 26)),
                                datasets: [{
                                    label: 'จำนวนข้อบกพร่อง',
                                    data: topL2.map(x => x.count),
                                    backgroundColor: '#f43f5e',
                                    borderRadius: 6
                                }]
                            },
                            plugins: [barEndPlugin],
                            options: {
                                indexAxis: 'y',
                                responsive: true,
                                maintainAspectRatio: false,
                                animation: false,
                                layout: { padding: { right: 88 } },
                                plugins: {
                                    legend: { display: false },
                                    tooltip: {
                                        callbacks: {
                                            title: (items) => topL2[items[0]?.dataIndex]?.name || '',
                                            label: (ctx) => {
                                                const row = topL2[ctx.dataIndex];
                                                return row ? `พบ ${row.count} ข้อ (${row.pct}% ของทั้งหมด)` : '';
                                            }
                                        }
                                    }
                                },
                                scales: {
                                    x: { beginAtZero: true, grid: { color: gridClr }, ticks: { color: txtClr, stepSize: 1, precision: 0 } },
                                    y: { grid: { display: false }, ticks: { color: txtClr, font: { family: 'Prompt, sans-serif', size: 11 } } }
                                }
                            }
                        });
                    }
                },
                toggleCategoryHierarchy() {
                    this.showCategoryHierarchy = !this.showCategoryHierarchy;
                    if (this.showCategoryHierarchy) {
                        this.$nextTick(() => this.renderCategoryHierarchyCharts());
                    } else {
                        if (this._catL1ChartInstance) { this._catL1ChartInstance.destroy(); this._catL1ChartInstance = null; }
                        if (this._catL2ChartInstance) { this._catL2ChartInstance.destroy(); this._catL2ChartInstance = null; }
                    }
                },
                getActiveAuditFilterCount() {
                    let c = 0;
                    if ((this.auditFilterSearch || '').trim()) c++;
                    if (this.auditFilterStatus && this.auditFilterStatus !== 'ALL') c++;
                    if (this.auditFilterGrade && this.auditFilterGrade !== 'ALL') c++;
                    if (this.auditFilterDate) c++;
                    return c;
                },
                getActiveIssueFilterCount() {
                    let c = 0;
                    if (this.filterIssueStatus && this.filterIssueStatus !== 'ALL') c++;
                    if (this.filterIssueSeverity && this.filterIssueSeverity !== 'ALL') c++;
                    if (this.filterIssueCompany && this.filterIssueCompany !== 'ALL') c++;
                    if (this.filterIssueStore && this.filterIssueStore !== 'ALL') c++;
                    if (this.filterIssueCategory && this.filterIssueCategory !== 'ALL') c++;
                    return c;
                },
                getActiveUserFilterCount() {
                    let c = 0;
                    if ((this.userSearchQuery || '').trim()) c++;
                    if (this.userRoleFilter && this.userRoleFilter !== 'ALL') c++;
                    if (this.userCompanyFilter && this.userCompanyFilter !== 'ALL') c++;
                    if (this.userStatusFilter && this.userStatusFilter !== 'ALL') c++;
                    return c;
                },
                getPaginationMeta(total, page, pageSize) {
                    const size = Math.max(1, Number(pageSize || 20));
                    const totalPages = Math.max(1, Math.ceil(total / size));
                    const safePage = Math.min(Math.max(1, Number(page || 1)), totalPages);
                    const startIdx = (safePage - 1) * size;
                    const endIdx = Math.min(startIdx + size, total);
                    return {
                        total,
                        page: safePage,
                        pageSize: size,
                        totalPages,
                        start: total === 0 ? 0 : startIdx + 1,
                        end: endIdx,
                        startIdx,
                        endIdx
                    };
                },
                getPaginatedAudits() {
                    const list = this.getFilteredAudits();
                    const m = this.getPaginationMeta(list.length, this.auditPage, this.auditPageSize);
                    if (this.auditPage !== m.page) this.auditPage = m.page;
                    return list.slice(m.startIdx, m.endIdx);
                },
                getPaginatedIssues() {
                    const list = this.getFilteredIssues();
                    const m = this.getPaginationMeta(list.length, this.issuePage, this.issuePageSize);
                    if (this.issuePage !== m.page) this.issuePage = m.page;
                    return list.slice(m.startIdx, m.endIdx);
                },
                getPaginatedActivityLogs() {
                    const list = this.getFilteredActivityLogs();
                    const m = this.getPaginationMeta(list.length, this.activityLogPage, this.activityLogPageSize);
                    if (this.activityLogPage !== m.page) this.activityLogPage = m.page;
                    return list.slice(m.startIdx, m.endIdx);
                },
                _insightsCacheKey: '',
                _insightsCacheVal: null,
                getDashboardInsights() {
                    const _k = `${this.selectedCompanyScope}|${this.currentRole}|${(this.currentUser?.branchIds||[]).join(',')}|${(this.auditList||[]).map(a=>`${a.id}:${a.score}:${a.status}`).join(';')}|${(this.issueList||[]).map(i=>`${i.id}:${i.status}:${i.rejectCount||0}`).join(';')}`;
                    if (this._insightsCacheKey === _k && this._insightsCacheVal) return this._insightsCacheVal;

                    const role = String(this.currentRole || '').toLowerCase();
                    const branchIds = Array.isArray(this.currentUser?.branchIds) ? this.currentUser.branchIds.map(x => String(x).trim()) : [];
                    const allBranches = role === 'admin' || role === 'verifier' || role === 'manager' || branchIds.includes('ALL') || branchIds.length === 0;

                    const scopedAudits = (this.auditList || []).filter(a => {
                        if (this.selectedCompanyScope !== 'ALL' && String(a.companyId || '') !== String(this.selectedCompanyScope)) return false;
                        if (!allBranches && !branchIds.includes(String(a.storeCode || '').trim())) return false;
                        return true;
                    });

                    const scopedIssues = (this.issueList || []).filter(i => {
                        if (this.selectedCompanyScope !== 'ALL' && String(i.companyId || '') !== String(this.selectedCompanyScope)) return false;
                        if (!allBranches && !branchIds.includes(String(i.storeCode || '').trim())) return false;
                        return true;
                    });

                    const sortedDesc = [...scopedAudits].sort((a, b) => Number(b.score || 0) - Number(a.score || 0));
                    const topUnits = sortedDesc.slice(0, 3);
                    const sortedAsc = [...scopedAudits].sort((a, b) => Number(a.score || 0) - Number(b.score || 0));
                    const bottomUnits = sortedAsc.slice(0, 3);

                    const compList = (this.companies || []).filter(c => this.selectedCompanyScope === 'ALL' || String(c.id) === String(this.selectedCompanyScope));
                    const companySummary = compList.map(c => {
                        const cAudits = scopedAudits.filter(a => String(a.companyId || '') === String(c.id));
                        const cIssues = scopedIssues.filter(i => String(i.companyId || '') === String(c.id));
                        const avgScore = cAudits.length ? Math.round(cAudits.reduce((s, a) => s + Number(a.score || 0), 0) / cAudits.length) : 0;
                        const openCount = cIssues.filter(i => String(i.status || '') !== 'Closed').length;
                        const rejCount = cIssues.reduce((s, i) => s + Number(i.rejectCount || 0), 0);
                        return {
                            id: c.id,
                            name: c.name,
                            auditCount: cAudits.length,
                            avgScore,
                            openIssues: openCount,
                            totalIssues: cIssues.length,
                            rejects: rejCount
                        };
                    });

                    const overall = {
                        auditCount: scopedAudits.length,
                        avgScore: scopedAudits.length ? Math.round(scopedAudits.reduce((s, a) => s + Number(a.score || 0), 0) / scopedAudits.length) : 0,
                        openIssues: scopedIssues.filter(i => String(i.status || '') !== 'Closed').length,
                        totalIssues: scopedIssues.length,
                        rejects: scopedIssues.reduce((s, i) => s + Number(i.rejectCount || 0), 0)
                    };

                    const freqMap = {};
                    scopedIssues.forEach(i => {
                        const key = `${i.category || 'ทั่วไป'}::${i.title || 'ไม่ระบุหัวข้อ'}`;
                        if (!freqMap[key]) freqMap[key] = { category: i.category || 'ทั่วไป', title: i.title || 'ไม่ระบุหัวข้อ', count: 0, rejects: 0 };
                        freqMap[key].count += 1;
                        freqMap[key].rejects += Number(i.rejectCount || 0);
                    });
                    const topFailingItems = Object.values(freqMap).sort((a, b) => b.count - a.count || b.rejects - a.rejects).slice(0, 5);

                    const repeatIssues = scopedIssues.filter(i => Number(i.rejectCount || 0) >= 1 || String(i.status || '') === 'Escalated' || String(i.status || '') === 'Rejected');

                    const res = { topUnits, bottomUnits, companySummary, overall, topFailingItems, repeatIssues };
                    this._insightsCacheKey = _k;
                    this._insightsCacheVal = res;
                    return res;
                },
                themeMode: 'light',
                terminologyPreset: 'universal',
                terminologyPresetsMeta: [
                    { id: 'universal', label: '🌐 Universal Workflow (ทุกหน่วยงาน)' },
                    { id: 'audit', label: '🏪 Audit & Retail (ตรวจสาขา / QC)' },
                    { id: 'factory', label: '🏭 Factory & Engineering (โรงงาน / ช่าง)' },
                    { id: 'hr', label: '👥 HR & Talent (บุคคล / สัมภาษณ์)' }
                ],
                terminologyDict: {
                    universal: {
                        reviewsTab: 'Workflow Reviews',
                        workspaceTab: 'Execution Workspace',
                        issuesTab: 'Action & Issue Tracker',
                        issuesInvestigateGroupTab: 'ติดตาม & สอบสวน',
                        sitesTab: 'Units & Sites',
                        reportsTab: 'Reports & Export',
                        investigateTab: 'Investigation Cases',
                        totalSitesCard: 'Total Active Units',
                        unitLabel: 'หน่วยงาน / พื้นที่ (Unit)',
                        assessorStatus: 'สถานะผู้ดำเนินการ',
                        findingsLabel: 'รายการติดตามผล',
                        instantReportTitle: 'รายงานสรุปผลการดำเนินงาน (Instant Executive Report)'
                    },
                    audit: {
                        reviewsTab: 'Assessments & Reviews',
                        workspaceTab: 'Assessment Workspace',
                        issuesTab: 'Issue Management',
                        issuesInvestigateGroupTab: 'Issues & RCA',
                        sitesTab: 'Locations & Branches',
                        reportsTab: 'Reports & Export',
                        investigateTab: 'Investigation Cases',
                        totalSitesCard: 'Total Locations',
                        unitLabel: 'สาขา / สถานที่ (Branch)',
                        assessorStatus: 'สถานะผู้ตรวจ',
                        findingsLabel: 'ข้อบกพร่อง (Findings)',
                        instantReportTitle: 'รายงานสรุปผลการตรวจหน้างานทันที (Instant Assessment Report)'
                    },
                    factory: {
                        reviewsTab: 'Inspections & PM Reviews',
                        workspaceTab: 'Inspection & PM Workspace',
                        issuesTab: 'Maintenance & Defect Tracker',
                        issuesInvestigateGroupTab: 'Defect & สอบสวน',
                        sitesTab: 'Plants, Lines & Machines',
                        reportsTab: 'Safety & QC Reports',
                        totalSitesCard: 'Total Plants & Lines',
                        unitLabel: 'โรงงาน / ไลน์ผลิต / เครื่องจักร',
                        assessorStatus: 'สถานะผู้ตรวจ/ช่าง',
                        findingsLabel: 'รายการซ่อม/แก้ไข',
                        instantReportTitle: 'รายงานสรุปผลตรวจโรงงานและเครื่องจักร (Instant Plant Report)'
                    },
                    hr: {
                        reviewsTab: 'Candidate & Staff Reviews',
                        workspaceTab: 'HR Evaluation Workspace',
                        issuesTab: 'Observations & Follow-up',
                        issuesInvestigateGroupTab: 'ติดตาม & สอบสวน',
                        sitesTab: 'Departments & Candidates',
                        reportsTab: 'HR Assessment Reports',
                        totalSitesCard: 'Total Candidates / Units',
                        unitLabel: 'ผู้สมัคร / แผนก',
                        assessorStatus: 'สถานะ HR / ผู้สัมภาษณ์',
                        findingsLabel: 'ประเด็นติดตามผล',
                        instantReportTitle: 'รายงานสรุปผลการประเมินบุคลากร (Instant HR Report)'
                    }
                },
                getSearchCategoryLabel(cat) {
                    const c = String(cat || '');
                    if (c === 'Locations') return this.t('sitesTab');
                    if (c === 'Assessments') return this.t('reviewsTab');
                    if (c === 'Issues') return this.t('issuesTab');
                    return c;
                },
                terminologyTone: 'standard',
                terminologyToneDict: {
                    standard: {
                        periodLabel: 'ช่วงเวลาสรุปผล',
                        allPeriodBtn: 'ทั้งหมด',
                        monthPeriodBtn: 'รายเดือน',
                        quarterPeriodBtn: 'รายไตรมาส (Q1–Q4)',
                        yearPeriodBtn: 'รายปี',
                        execPrintBtn: 'พิมพ์สรุป Dashboard (1 หน้า A4)',
                        pendingActionsTitle: 'งานค้างของคุณ',
                        gradeGuideTitle: 'เกณฑ์เกรด (A–F)',
                        investigateTab: 'ใบสอบสวน (Investigate)',
                        submitAssessmentBtn: '🚀 บันทึกส่งผลประเมิน (Submit Inspection & Auto-Create Defects)'
                    },
                    formal: {
                        periodLabel: 'รอบระยะเวลาการรายงาน (Reporting Period)',
                        allPeriodBtn: 'ทั้งหมด (All Periods)',
                        monthPeriodBtn: 'รายเดือน (Monthly)',
                        quarterPeriodBtn: 'รายไตรมาส (Q1–Q4)',
                        yearPeriodBtn: 'รายปี (Annual)',
                        execPrintBtn: 'พิมพ์รายงานสรุปผู้บริหาร (Executive Summary)',
                        pendingActionsTitle: 'รายการรอดำเนินการ (Pending Actions)',
                        gradeGuideTitle: 'เกณฑ์การประเมินระดับคะแนน (Grading Criteria)',
                        investigateTab: 'Investigation & RCA',
                        submitAssessmentBtn: '🚀 ยืนยันและส่งผลการประเมิน (Submit Official Assessment)'
                    }
                },
                terminologyFormalPresetOverrides: {
                    universal: {
                        unitLabel: 'หน่วยงานปฏิบัติการ (Operating Unit)',
                        findingsLabel: 'รายการติดตามแก้ไข (Corrective Action Item)',
                        instantReportTitle: 'รายงานสรุปผลการดำเนินงานผู้บริหาร (Executive Performance Report)'
                    },
                    audit: {
                        unitLabel: 'สาขา / ศูนย์บริการ (Branch / Store)',
                        findingsLabel: 'ข้อบกพร่องจากการตรวจ (Audit Finding / CAPA)',
                        instantReportTitle: 'รายงานสรุปผลการตรวจประเมินสาขา (Official Store Audit Report)'
                    },
                    factory: {
                        unitLabel: 'โรงงาน / สายการผลิต (Plant / Production Line)',
                        findingsLabel: 'ใบแจ้งแก้ไขความไม่สอดคล้อง (NCR / CAPA)',
                        instantReportTitle: 'รายงานตรวจรับรองคุณภาพและความปลอดภัย (QC & Safety Inspection Report)'
                    },
                    hr: {
                        unitLabel: 'ฝ่าย / แผนก (Department / Division)',
                        findingsLabel: 'แผนพัฒนาบุคลากรรายบุคคล (IDP / Follow-up)',
                        instantReportTitle: 'รายงานสรุปผลการประเมินสมรรถนะ (Competency & Talent Review Report)'
                    }
                },
                setTerminologyTone(tone) {
                    this.terminologyTone = tone === 'formal' ? 'formal' : 'standard';
                    this.addToast(this.terminologyTone === 'formal' ? 'เปลี่ยนระดับภาษาเป็น: 🏛️ ทางการ / สากล (Formal)' : 'เปลี่ยนระดับภาษาเป็น: 💬 ทั่วไป (เข้าใจง่าย)', 'info');
                },
                t(key) {
                    const p = this.terminologyPreset || 'universal';
                    const tone = this.terminologyTone || 'standard';
                    if (tone === 'formal') {
                        const fPreset = this.terminologyFormalPresetOverrides?.[p]?.[key];
                        if (fPreset) return fPreset;
                        const fGlobal = this.terminologyToneDict?.formal?.[key];
                        if (fGlobal) return fGlobal;
                    } else {
                        const sGlobal = this.terminologyToneDict?.standard?.[key];
                        if (sGlobal) return sGlobal;
                    }
                    return (this.terminologyDict[p] && this.terminologyDict[p][key]) || (this.terminologyDict.universal[key] || key);
                },
                applyThemeClass() {
                    if (typeof document !== 'undefined' && document.body) {
                        document.body.classList.remove('uwp-theme-light', 'uwp-theme-dark');
                        document.body.classList.add(this.themeMode === 'dark' ? 'uwp-theme-dark' : 'uwp-theme-light');
                    }
                },
                toggleThemeMode() {
                    this.themeMode = this.themeMode === 'dark' ? 'light' : 'dark';
                    this.applyThemeClass();
    if (!this._printThemeGuardBound && typeof window !== 'undefined') {
        this._printThemeGuardBound = true;
        window.addEventListener('beforeprint', () => {
            this._wasDarkBeforePrint = document.body.classList.contains('uwp-theme-dark');
            if (this._wasDarkBeforePrint) {
                document.body.classList.remove('uwp-theme-dark');
                document.body.classList.add('uwp-theme-light');
            }
        });
        window.addEventListener('afterprint', () => {
            if (this._wasDarkBeforePrint) {
                document.body.classList.remove('uwp-theme-light');
                document.body.classList.add('uwp-theme-dark');
            }
            this._wasDarkBeforePrint = false;
        });
    }
                    if (typeof this.initCharts === 'function') {
                        setTimeout(() => { try { this.initCharts(); } catch(e) {} }, 50);
                    }
                },
                setTerminologyPreset(presetId) {
                    if (this.terminologyDict[presetId]) {
                        this.terminologyPreset = presetId;
                        const meta = this.terminologyPresetsMeta.find(m => m.id === presetId);
                        this.addToast('เปลี่ยนชุดคำศัพท์เป็น: ' + (meta ? meta.label : presetId), 'info');
                    }
                },
                showRoleTabMatrix: false,
                roleTabMeta: [
                    { key: 'dashboard', label: 'Dashboard & KPI', group: 'หน้างานหลัก' },
                    { key: 'audits', label: 'Assessments & Reviews', group: 'หน้างานหลัก' },
                    { key: 'start_inspection', label: 'Assessment Workspace', group: 'หน้างานหลัก' },
                    { key: 'issues', label: 'Issue Management', group: 'หน้างานหลัก' },
                    { key: 'locations', label: 'Locations & Branches', group: 'หน้างานหลัก' },
                    { key: 'reports', label: 'Reports & Export', group: 'หน้างานหลัก' },
                    { key: 'investigations', label: 'Investigation Cases (ใบสอบสวน)', group: 'การสอบสวน (Investigate)' },
                    { key: 'templates', label: 'Template Builder', group: 'ตั้งค่าระบบ' },
                    { key: 'users', label: 'User Scope & Access', group: 'ตั้งค่าระบบ' },
                    { key: 'logs', label: 'Activity Logs', group: 'ตั้งค่าระบบ' },
                    { key: 'release_notes', label: 'Release Notes', group: 'ตั้งค่าระบบ' },
                    { key: 'qa_banner', label: 'แถบ QA Sandbox Banner', group: 'เครื่องมือพิเศษ' },
                    { key: 'qa_workbench', label: 'ปุ่ม QA Workbench', group: 'เครื่องมือพิเศษ' }
                ],
                roleTabAccess: {
                    admin: { dashboard: true, audits: true, start_inspection: true, issues: true, locations: true, reports: true, investigations: true, templates: true, users: true, logs: true, release_notes: true, qa_banner: false, qa_workbench: true },
                    verifier: { dashboard: true, audits: true, start_inspection: true, issues: true, locations: true, reports: true, investigations: true, templates: false, users: false, logs: false, release_notes: false, qa_banner: false, qa_workbench: false },
                    inspector: { dashboard: true, audits: true, start_inspection: true, issues: true, locations: true, reports: false, investigations: true, templates: false, users: false, logs: false, release_notes: false, qa_banner: false, qa_workbench: false },
                    auditee: { dashboard: true, audits: true, start_inspection: false, issues: true, locations: true, reports: true, investigations: false, templates: false, users: false, logs: false, release_notes: false, qa_banner: false, qa_workbench: false },
                    viewer: { dashboard: true, audits: false, start_inspection: false, issues: false, locations: false, reports: true, investigations: false, templates: false, users: false, logs: false, release_notes: false, qa_banner: false, qa_workbench: false }
                },
                getRoleLabel(role, withBaseHint = false) {
                    const key = String(role || '').trim().toLowerCase();
                    const baseNames = { admin: 'Admin', verifier: 'Verifier', inspector: 'Inspector', auditee: 'Auditee', viewer: 'Viewer' };
                    const preset = this.terminologyPreset || 'universal';
                    const isFormal = this.terminologyTone === 'formal';
                    const mapsStandard = {
                        universal: { admin: 'Admin', verifier: 'Approver', inspector: 'Reviewer', auditee: 'Assignee', viewer: 'Viewer / Stakeholder' },
                        audit: { admin: 'System Admin', verifier: 'Area Manager', inspector: 'Auditor / QA', auditee: 'Store Manager', viewer: 'Executive / Management' },
                        factory: { admin: 'System Admin', verifier: 'QA / Plant Manager', inspector: 'QC / Safety Inspector', auditee: 'Line Sup / ช่างหน้างาน', viewer: 'Plant Director / Observer' },
                        hr: { admin: 'HR Admin', verifier: 'Hiring Manager', inspector: 'Interviewer', auditee: 'Candidate / Employee', viewer: 'HRBP / Executive' }
                    };
                    const mapsFormal = {
                        universal: { admin: 'System Administrator', verifier: 'Final Approver', inspector: 'Lead Assessor', auditee: 'Action Owner', viewer: 'Executive Observer' },
                        audit: { admin: 'System Administrator', verifier: 'Area Manager (Approver)', inspector: 'Quality Auditor', auditee: 'Branch Manager', viewer: 'Executive Management' },
                        factory: { admin: 'System Administrator', verifier: 'Plant QA Manager', inspector: 'QC / Safety Inspector', auditee: 'Line Supervisor', viewer: 'Plant Director' },
                        hr: { admin: 'HR Administrator', verifier: 'Department / Hiring Manager', inspector: 'Assessor / Interviewer', auditee: 'Employee / Candidate', viewer: 'HRBP / Executive' }
                    };
                    const activeMap = isFormal ? mapsFormal : mapsStandard;
                    const label = (activeMap[preset] && activeMap[preset][key]) || baseNames[key] || String(role || '').toUpperCase();
                    const base = baseNames[key];
                    if (withBaseHint && base && label.toLowerCase() !== base.toLowerCase()) {
                        return `${label} (${base})`;
                    }
                    return label;
                },
                canSeeTab(tabKey) {
                    const role = String(this.currentRole || '').toLowerCase();
                    if (role === 'admin' && tabKey === 'users') return true;
                    const roleCfg = this.roleTabAccess && this.roleTabAccess[role];
                    if (roleCfg && roleCfg[tabKey] === false) return false;
                    if (tabKey === 'start_inspection') return Boolean(this.currentUser?.permissions?.inspect);
                    if (tabKey === 'reports') return Boolean(this.currentUser?.permissions?.export || role === 'auditee' || role === 'admin' || role === 'viewer');
                    if (['templates', 'users', 'logs', 'release_notes'].includes(tabKey)) {
                        return roleCfg ? Boolean(roleCfg[tabKey]) : (role === 'admin');
                    }
                    return true;
                },
                canEditIssueAction(issue) {
                    if (!issue) return false;
                    if (this.currentRole === 'admin') return true;
                    if (!this.currentUser?.permissions?.editAction) return false;
                    if (!issue.actionOwnerId) return true;
                    if (String(issue.actionOwnerId) === String(this.currentUser?.id)) return true;
                    const branches = Array.isArray(this.currentUser?.branchIds) ? this.currentUser.branchIds.map(b => String(b).trim()) : [];
                    return branches.includes('ALL') || branches.includes('*') || branches.includes(String(issue.storeCode || '').trim());
                },
                canVerifyIssues() {
                    return Boolean(this.currentRole === 'admin' || this.currentUser?.permissions?.verify);
                },
                canSeeAdminDropdown() {
                    return ['templates', 'users', 'logs', 'release_notes'].some(t => this.canSeeTab(t));
                },
                canSeeQaBanner() {
                    const role = String(this.currentRole || '').toLowerCase();
                    return Boolean(this.roleTabAccess?.[role]?.qa_banner);
                },
                canSeeQaWorkbench() {
                    const role = String(this.currentRole || '').toLowerCase();
                    return Boolean(this.roleTabAccess?.[role]?.qa_workbench);
                },
                ensureActiveTabAllowed() {
                    if (!this.canSeeTab(this.activeTab)) {
                        const fallback = ['dashboard', 'audits', 'issues', 'locations', 'start_inspection', 'reports', 'users'].find(t => this.canSeeTab(t));
                        this.activeTab = fallback || 'dashboard';
                    }
                },
                toggleRoleTabAccess(roleKey, tabKey) {
                    if (roleKey === 'admin' && tabKey === 'users') return;
                    if (!this.roleTabAccess[roleKey]) return;
                    this.roleTabAccess[roleKey][tabKey] = !this.roleTabAccess[roleKey][tabKey];
                    if (tabKey === 'qa_banner' && String(this.currentRole || '').toLowerCase() === roleKey) {
                        this.showQaBanner = Boolean(this.roleTabAccess[roleKey][tabKey]);
                    }
                    this.recordLog('TOGGLE_ROLE_TAB', `${roleKey}:${tabKey}`, `Set ${roleKey} access for ${tabKey} to ${this.roleTabAccess[roleKey][tabKey] ? 'OPEN' : 'HIDDEN'}`);
                    this.ensureActiveTabAllowed();
                },

                filterIssueStatus: 'ALL',
                filterIssueSeverity: 'ALL',
                filterIssueCompany: 'ALL',
                filterIssueStore: 'ALL',

                businessIndustries: [
                    'Retail & Store Operations (ค้าปลีกและการปฏิบัติงานหน้าร้าน)',
                    'Food & Beverage (ธุรกิจอาหารและเครื่องดื่ม)',
                    'Manufacturing & Production (การผลิตและอุตสาหกรรม)',
                    'Warehouse & Distribution (คลังสินค้าและศูนย์กระจายสินค้า)',
                    'Logistics & Transportation (โลจิสติกส์และการขนส่ง)',
                    'Healthcare & Medical Services (บริการทางการแพทย์และสาธารณสุข)',
                    'Hospitality & Tourism (โรงแรม การบริการ และการท่องเที่ยว)',
                    'Education & Training (การศึกษาและการฝึกอบรม)',
                    'Construction & Engineering (ก่อสร้างและวิศวกรรม)',
                    'Property & Facilities Management (บริหารทรัพย์สินและอาคารสถานที่)',
                    'Information Technology & Digital Services (เทคโนโลยีสารสนเทศและบริการดิจิทัล)',
                    'Financial Services & Insurance (การเงิน ธนาคาร และประกันภัย)',
                    'Telecommunications (โทรคมนาคม)',
                    'Government & Public Sector (หน่วยงานภาครัฐและรัฐวิสาหกิจ)',
                    'Corporate & Shared Services (สำนักงานใหญ่และหน่วยงานสนับสนุน)',
                    'Franchise & Partner Network (ธุรกิจแฟรนไชส์และเครือข่ายคู่ค้า)',
                    'E-Commerce & Marketplace (พาณิชย์อิเล็กทรอนิกส์และตลาดออนไลน์)',
                    'Agriculture & Food Processing (การเกษตรและแปรรูปอาหาร)',
                    'Energy & Utilities (พลังงานและสาธารณูปโภค)',
                    'Other Industry (อื่น ๆ)'
                ],

                selectedCompanyScope: 'ALL',
                companies: [
                    { id: 'COMP_01', name: 'บริษัท สยาม รีเทล จำกัด (Internal Retail)', taxId: '0105559001122', category: 'Retail & Store Operations (ค้าปลีกและการปฏิบัติงานหน้าร้าน)', address: '99/1 อาคารสยามทาวเวอร์ ชั้น 12 ถ.พระราม 1 เขตปทุมวัน กรุงเทพฯ 10330', phone: '02-658-1000', email: 'contact@siamretail.co.th', isActive: true },
                    { id: 'COMP_02', name: 'บริษัท ไทย ไพร์ม ฟู้ดส์ จำกัด (External Supplier)', taxId: '0105558004455', category: 'Agriculture & Food Processing (การเกษตรและแปรรูปอาหาร)', address: '88 นิคมอุตสาหกรรมบางปะอิน หมู่ 2 จ.พระนครศรีอยุธยา 13160', phone: '035-261-888', email: 'info@thaiprimefoods.com', isActive: true },
                    { id: 'COMP_03', name: 'บริษัท เบควิงส์ แมนูแฟคเจอริ่ง จำกัด', taxId: '0105557009988', category: 'Manufacturing & Production (การผลิตและอุตสาหกรรม)', address: '45/1 ถนนสุขุมวิท สมุทรปราการ 10270', phone: '02-333-4444', email: 'factory@bakewings.co.th', isActive: true }
                ],

                getActiveCompanies() { return this.companies.filter(c => c.isActive); },

                selectedInspectionTemplateId: 1,
                selectedStoreCode: '101',
                inspectionAuditDate: new Date().toISOString().slice(0, 10),
                isSubmitting: false,
                inspectionSubmitted: false,

                previewModal: { open: false, url: '', title: '' },
                
                inspectionResults: {},
                numericScores: {},
                inspectionRemarks: {},
                inspectionSubRemarks: {},
                inspectionSeverities: {},
                inspectorPhotos: {},

                toggleNA(itemId) {
                    if (this.inspectionResults[itemId] === 'na') {
                        this.inspectionResults[itemId] = undefined;
                        this.numericScores[itemId] = undefined;
                        this.addToast('ยกเลิก N/A (กรุณาเลือกผลประเมินหรือกรอกคะแนนใหม่)', 'info');
                    } else {
                        this.inspectionResults[itemId] = 'na';
                        this.numericScores[itemId] = undefined;
                        this.addToast('เลือก N/A (ตัดตัวหาร)', 'info');
                    }
                },
                onRadioEvalChange(itemId, maxScore = 10) {
                    if (this.getInspectionTargetTemplate().evaluationType === 'Hybrid') {
                        const itemObj = (typeof this.getInspectionItems === 'function'
                            ? this.getInspectionItems().find(it => it && it.id === itemId)
                            : null) || { id: itemId, fullScore: maxScore };
                        const full = Number(itemObj.fullScore) || Number(maxScore) || 10;
                        const threshold = this.getItemPassThreshold(itemObj);
                        const currentScore = this.numericScores[itemId];
                        const hasScore = currentScore !== '' && currentScore !== null && currentScore !== undefined && !isNaN(currentScore);

                        if (this.inspectionResults[itemId] === 'pass') {
                            if (!hasScore || Number(currentScore) < threshold) {
                                this.numericScores[itemId] = full;
                            }
                        } else if (this.inspectionResults[itemId] === 'fail') {
                            if (!hasScore || Number(currentScore) >= threshold) {
                                this.numericScores[itemId] = 0;
                            }
                        }
                    }
                },
                onNumericScoreInput(itemId, maxScore = 10) {
                    if (this.inspectionResults[itemId] === 'na') {
                        this.inspectionResults[itemId] = undefined;
                    }
                    let val = this.numericScores[itemId];
                    if (val === '' || val === null || val === undefined || isNaN(val)) return;

                    const itemObj = (typeof this.getInspectionItems === 'function'
                        ? this.getInspectionItems().find(it => it && it.id === itemId)
                        : null) || { id: itemId, fullScore: maxScore };
                    const full = Number(itemObj.fullScore) || Number(maxScore) || 10;

                    if (val < 0) {
                        val = 0;
                        this.numericScores[itemId] = 0;
                    } else if (val > full) {
                        val = full;
                        this.numericScores[itemId] = full;
                        this.addToast(`⚠️ คะแนนต้องไม่เกินคะแนนเต็ม (${full} pts)`, 'warning');
                    }

                    if (this.getInspectionTargetTemplate().evaluationType === 'Hybrid') {
                        const threshold = this.getItemPassThreshold(itemObj);
                        this.inspectionResults[itemId] = Number(val) >= threshold ? 'pass' : 'fail';
                    }
                },

                getItemPassThreshold(item) {
                    const full = Number(item?.fullScore) || 10;
                    if (item && item.passThreshold !== undefined && item.passThreshold !== null && item.passThreshold !== '' && !isNaN(Number(item.passThreshold))) {
                        return Number(item.passThreshold);
                    }
                    return Math.ceil(full * 0.5);
                },

                isInspectionItemFailed(item) {
                    if (!item || this.inspectionResults[item.id] === 'na') return false;
                    const evalType = this.getInspectionTargetTemplate().evaluationType;
                    const scoreVal = this.numericScores[item.id];
                    const hasScore = (scoreVal !== '' && scoreVal !== null && scoreVal !== undefined && !isNaN(scoreVal));
                    const threshold = this.getItemPassThreshold(item);

                    if (evalType === 'Checklist') {
                        return this.inspectionResults[item.id] === 'fail';
                    } else if (evalType === 'Scorecard') {
                        return hasScore && Number(scoreVal) < threshold;
                    } else if (evalType === 'Hybrid') {
                        return this.inspectionResults[item.id] === 'fail' || (hasScore && Number(scoreVal) < threshold);
                    }
                    return false;
                },

                activeActionPlanIssueId: null,
                actionPlanForm: { rootCause: '', actionPlan: '', afterPhotos: [] },

                auditList: [
                    { id: 1, companyId: 'COMP_01', storeCode: '101', storeName: 'Store 101 - Chiang Mai Central', inspectorStatus: 'Submitted', status: 'Submitted', score: 95, grade: 'Grade A (ผ่านเกณฑ์ดีเยี่ยม)', dueDate: '2026-11-05 18:00' },
                    { id: 2, companyId: 'COMP_01', storeCode: '102', storeName: 'Store 102 - Lampang Main Store', inspectorStatus: 'Draft in progress', status: 'Draft', score: 92, grade: 'Grade A (ผ่านเกณฑ์ดีเยี่ยม)', dueDate: '2026-11-01 10:00' },
                    { id: 3, companyId: 'COMP_02', storeCode: 'FAC_01', storeName: 'โรงงานแปรรูปอาหาร ลำปาง', inspectorStatus: 'Submitted', status: 'Submitted', score: 80, grade: 'Grade B (ดี)', dueDate: '2026-11-01 14:00' },
                    { id: 4, companyId: 'COMP_01', storeCode: '103', storeName: 'Store 103 - Nonthaburi Central', inspectorStatus: 'Submitted', status: 'Submitted', score: 90, grade: 'Grade A (ผ่านเกณฑ์ดีเยี่ยม)', dueDate: '2026-11-08 18:00' }
                ],

                issueList: [
                    { 
                        id: 101, auditId: 1, companyId: 'COMP_01', storeCode: '101', category: 'ความสะอาด', title: 'ความสะอาดของพื้นและชั้นวางสินค้า', severity: 'MEDIUM', slaHours: 72,
                        createdTime: '2026-11-03 10:00', targetDate: '2026-11-05 10:00', dueDate: '2026-11-05 10:00', assignedById: 3, assignedByRole: 'INSPECTOR', actionOwnerId: 4,
                        inspectorRemark: 'ไม่มีที่จัดวาง', subRemark: 'พบคราบฝุ่นบนชั้นวางสินค้า', beforePhotos: ['photo_sample_1.jpg'], afterPhotos: ['after_sample_1.jpg'],
                        rootCause: 'พนักงานกะดึกไม่ได้ทำความสะอาดพื้นที่ตามตารางประจำวัน', actionPlan: 'จัดทำตารางทำความสะอาดประจำกะใหม่เรียบร้อย', verificationComment: '', status: 'Pending Verify', rejectCount: 0,
                        rejectionHistory: []
                    },
                    { 
                        id: 102, auditId: 1, companyId: 'COMP_01', storeCode: '101', category: 'ป้ายราคา', title: 'ป้ายราคาสินค้าตรงกับระบบ POS หรือไม่', severity: 'MEDIUM', slaHours: 72,
                        createdTime: '2026-11-02 08:00', targetDate: '2026-11-04 08:00', dueDate: '2026-11-04 08:00', assignedById: 3, assignedByRole: 'INSPECTOR', actionOwnerId: 4,
                        inspectorRemark: 'ไม่อัปเดต', subRemark: 'ป้ายราคาเก่าไม่ได้เปลี่ยน 2 รายการ', beforePhotos: ['photo_sample_2.jpg'], afterPhotos: [],
                        rootCause: '', actionPlan: '', verificationComment: '', status: 'Open Defect', rejectCount: 1,
                        rejectionHistory: [
                            { timestamp: '2026-11-03 14:20', rejectedBy: 'คุณเป๊ปซี่ (Area Manager)', reason: 'รูปถ่าย After ไม่ชัดเจน ขอให้ถ่ายใหม่' }
                        ]
                    }
                ],

                // DEFAULT MASTER TEMPLATES UPDATED WITH P3 CATEGORIES
                formTemplateHeaders: [
                    { id: 1, title: 'Monthly Store Operations & Safety Audit', companyId: 'COMP_01', category: 'Operations & Business Process (การปฏิบัติงานและกระบวนการธุรกิจ)', evaluationType: 'Checklist', version: 'v2.35', isActive: true, assignedBranches: ['101', '102'] },
                    { id: 2, title: 'Store Hygiene & Food Quality Scorecard', companyId: 'COMP_01', category: 'Quality, Safety & Compliance (คุณภาพ ความปลอดภัย และการกำกับดูแล)', evaluationType: 'Scorecard', version: 'v1.4', isActive: true, assignedBranches: ['ALL'] },
                    { id: 3, title: 'Factory Food Safety & GMP Audit', companyId: 'COMP_02', category: 'Quality, Safety & Compliance (คุณภาพ ความปลอดภัย และการกำกับดูแล)', evaluationType: 'Hybrid', version: 'v3.0', isActive: true, assignedBranches: ['FAC_01'] },
                    { id: 4, title: 'Manufacturing ISO & Production Safety Audit', companyId: 'COMP_03', category: 'Operations & Business Process (การปฏิบัติงานและกระบวนการธุรกิจ)', evaluationType: 'Checklist', version: 'v1.0', isActive: true, assignedBranches: ['FAC_03'] }
                ],

                templateList: [
                    { id: 'T01', templateId: 1, category: 'ป้ายราคา', title: 'ป้ายราคาสินค้าตรงกับระบบ POS หรือไม่', fullScore: 10, allowNA: true, isRequired: true, requirePhoto: true },
                    { id: 'T02', templateId: 1, category: 'ความสะอาด', title: 'ความสะอาดของพื้นและชั้นวางสินค้า', fullScore: 10, allowNA: true, isRequired: true, requirePhoto: true },
                    { id: 'T03', templateId: 2, category: 'อุณหภูมิตู้แช่', title: 'อุณหภูมิตู้แช่เย็นคงที่ 1-4 องศาเซลเซียส', fullScore: 20, allowNA: true, isRequired: true, requirePhoto: true },
                    { id: 'T04', templateId: 3, category: 'สุขลักษณะการผลิต', title: 'พนักงานสวมชุดคลุม หมวก และถุงมือก่อนเข้าไลน์ผลิต', fullScore: 10, allowNA: true, isRequired: true, requirePhoto: true },
                    { id: 'T05', templateId: 4, category: 'ความปลอดภัยในโรงงาน', title: 'พนักงานสวมใส่อุปกรณ์ป้องกันส่วนบุคคล (PPE) และตรวจสอบเครื่องจักรก่อนเริ่มงาน', fullScore: 10, allowNA: true, isRequired: true, requirePhoto: true }
                ],

                locationList: [
                    { id: '101', name: 'Store 101 - Chiang Mai Central', companyId: 'COMP_01', region: 'North', address: '123/45 ถนนนิมมานทร์ เชียงใหม่ 50200', managerName: 'น้องมิ้งค์ (Auditee - Store 101)', managerPhone: '081-999-8888', managerUserId: 4, status: 'Active' },
                    { id: '102', name: 'Store 102 - Lampang Main Store', companyId: 'COMP_01', region: 'North', address: '88/9 ถนนซูเปอร์ไฮเวย์ ลำปาง 52000', managerName: 'คุณวราภรณ์ (ผู้จัดการสาขา)', managerPhone: '089-777-6666', managerUserId: null, status: 'Active' },
                    { id: '103', name: 'Store 103 - Nonthaburi Central', companyId: 'COMP_01', region: 'Central', address: '456/7 ถนนรัตนาธิเบศร์ นนทบุรี 11000', managerName: 'คุณสมชาย (ผู้จัดการสาขา)', managerPhone: '081-222-3333', managerUserId: null, status: 'Active' },
                    { id: 'FAC_01', name: 'โรงงานแปรรูปอาหาร ลำปาง', companyId: 'COMP_02', region: 'Factory Zone', address: '88 นิคมอุตสาหกรรมบางปะอิน อยุธยา 13160', managerName: 'คุณอนันต์ (ผจก.โรงงาน)', managerPhone: '053-111-2222', managerUserId: null, status: 'Active' },
                    { id: 'FAC_03', name: 'โรงงานผลิตเบเกอรี่ เบควิงส์ (สมุทรปราการ)', companyId: 'COMP_03', region: 'Factory Zone', address: '45/1 ถนนสุขุมวิท สมุทรปราการ 10270', managerName: 'คุณวิชัย (ผจก.โรงงาน)', managerPhone: '02-333-4444', managerUserId: null, status: 'Active' }
                ],

                userList: [
                    { id: 1, name: 'คุณท็อป (Super Admin)', role: 'admin', companyScope: 'ALL', branchIds: ['ALL'], password: '123', permissions: { inspect: true, editAction: true, verify: true, export: true }, isLocked: false, failCount: 0 },
                    { id: 2, name: 'คุณเป๊ปซี่ (Area Manager)', role: 'verifier', companyScope: 'ALL', branchIds: ['ALL'], password: '123', permissions: { inspect: true, editAction: false, verify: true, export: true }, isLocked: false, failCount: 0 },
                    { id: 3, name: 'John Inspector (Retail)', role: 'inspector', companyScope: 'ALL', branchIds: ['ALL'], password: '123', permissions: { inspect: true, editAction: false, verify: false, export: false }, isLocked: false, failCount: 0 },
                    { id: 4, name: 'น้องมิ้งค์ (Auditee - Store 101)', role: 'auditee', companyScope: 'ALL', branchIds: ['ALL'], password: '123', permissions: { inspect: false, editAction: true, verify: false, export: false }, isLocked: false, failCount: 0 },
                    { id: 5, name: 'คุณวิภา (Executive - Read Only)', role: 'viewer', companyScope: 'ALL', branchIds: ['ALL'], password: '123', permissions: { inspect: false, editAction: false, verify: false, export: true }, isLocked: false, failCount: 0 }
                ],

               logActivityList: [
                    {
                        id: 1,
                        dateTime: '2026-11-09 10:00:00',
                        user: 'คุณท็อป (Super Admin) [ADMIN]',
                        activity: 'P3_UPDATE_DEPLOY',
                        reference: 'SYSTEM #0',
                        comments: 'Deployed P3 Category Names & All Store Multi-Branch Upgrade in V2.35'
                    }
                ],
                activityLogSearch: '',

               // ค้นหาในฟังก์ชัน initApp() เดิมแล้วปรับแก้บรรทัดนี้:
initApp() {
                    if (typeof window !== 'undefined' && !this._b34ListenersBound) {
                        this._b34ListenersBound = true;
                        if (typeof IntersectionObserver !== 'undefined') {
                            this.$nextTick(() => {
                                const sentinel = document.getElementById('uwp-header-sentinel');
                                if (sentinel) {
                                    const obs = new IntersectionObserver((entries) => {
                                        if (entries && entries[0]) {
                                            this.isHeaderCompact = !entries[0].isIntersecting;
                                        }
                                    }, { threshold: 0 });
                                    obs.observe(sentinel);
                                }
                            });
                        }
                        if (typeof this.$watch === 'function') {
                            this.$watch('activeTab', (val) => {
                                if (val === 'dashboard' && this.showCategoryHierarchy) {
                                    this.$nextTick(() => {
                                        if (typeof requestAnimationFrame === 'function') {
                                            requestAnimationFrame(() => this.renderCategoryHierarchyCharts());
                                        } else {
                                            this.renderCategoryHierarchyCharts();
                                        }
                                    });
                                }
                            });
                            this.$watch('themeMode', () => {
                                if (this.activeTab === 'dashboard' && this.showCategoryHierarchy) {
                                    this.$nextTick(() => {
                                        if (typeof requestAnimationFrame === 'function') {
                                            requestAnimationFrame(() => this.renderCategoryHierarchyCharts());
                                        } else {
                                            this.renderCategoryHierarchyCharts();
                                        }
                                    });
                                }
                            });
                        }
                        window.addEventListener('keydown', (e) => {
                            if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
                            const ae = document.activeElement;
                            const tag = ae && ae.tagName ? ae.tagName.toUpperCase() : '';
                            if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (ae && ae.isContentEditable)) return;
                            const tabMap = { '1': 'dashboard', '2': 'audits', '3': 'start_inspection', '4': 'issues', '5': 'locations', '6': 'reports', '7': 'investigations' };
                            const target = tabMap[e.key];
                            if (target && this.canSeeTab(target)) {
                                e.preventDefault();
                                this.activeTab = target;
                                if (target === 'start_inspection') this.syncSelectedStoreToScope();
                            }
                        });
                    }
    this.applyThemeClass();
    this.addToast('ยินดีต้อนรับสู่ Espada : Excalibur (UWP) V2.82 (Build 33)', 'info');
    if (typeof this.$watch === 'function') {
        this.$watch('currentRole', () => { this.ensureActiveTabAllowed(); if (!this.canSeeQaBanner()) this.showQaBanner = false; this.filterIssueStatus = 'ALL'; this.filterIssueSeverity = 'ALL'; this.filterIssueCompany = 'ALL'; this.filterIssueStore = 'ALL'; });
    }

    const self = this;

if (!this._altKHandlerBound) {
                        this._altKHandlerBound = true;
                        window.addEventListener('keydown', (e) => {
                            if (!e || e.repeat) return;

                            const key = typeof e.key === 'string' ? e.key.toLowerCase() : '';
                            const isAltK = e.altKey && !e.ctrlKey && !e.metaKey && (key === 'k' || e.code === 'KeyK');

                            if (!isAltK) return;

                            e.preventDefault();
                            e.stopPropagation();

                            // === [START] GLOBAL SEARCH SHORTCUT CLEANUP V2.809 ===
            if (self && self.isLoggedIn && typeof self.openGlobalSearchModal === 'function') {
                self.openGlobalSearchModal();
            }
            // === [END] GLOBAL SEARCH SHORTCUT CLEANUP V2.809 ===
        }, true);
    }

    if (!this._timestampIntervalId) {
        let tickCounter = 0;
        this._timestampIntervalId = setInterval(() => {
            tickCounter++;
            if (!this.isLoggedIn) {
                this.currentTimestamp = Date.now();
            } else if (tickCounter % 30 === 0) {
                this.currentTimestamp = Date.now();
            }
        }, 1000);
    }

    this.$watch('selectedCompanyScope', () => {
        this.reportFilterBranch = 'ALL';
        this.dashBranchFilter = 'ALL';
        this.syncSelectedStoreToScope();
        const locs = this.getFilteredLocations();
        if (locs.length > 0 && !locs.some(l => l.id === this.selectedStoreCode)) {
            this.selectedStoreCode = locs[0].id;
        } else if (locs.length === 0) {
            this.selectedStoreCode = '';
        }
        if (this.activeTab === 'dashboard') {
            setTimeout(() => this.refreshDashboardPeriodCharts(), 100);
        }
        this.syncDefaultInspectionTemplate();
    });

    this.$watch('selectedStoreCode', () => this.syncDefaultInspectionTemplate());

    this.$watch('issueList', () => {
        if (this.activeTab === 'dashboard') {
            setTimeout(() => this.refreshDashboardPeriodCharts(), 100);
        }
    });

    this.$watch('auditList', () => {
        if (this.activeTab === 'dashboard') {
            setTimeout(() => this.initCharts(), 100);
        }
    });

this.$watch('activeTab', (val) => {
                if (val === 'dashboard') {
                    clearTimeout(this._chartInitTimer);
                    this._chartInitTimer = setTimeout(() => {
                        this.$nextTick(() => {
                            requestAnimationFrame(() => {
                                this.initCharts();
                            });
                        });
                    }, 80);
                } else {
                    clearTimeout(this._chartInitTimer);
                    this._chartInitTimer = null;

                    if (this._defectChartInstance) {
                        this._defectChartInstance.destroy();
                        this._defectChartInstance = null;
                    }

                    if (this._passFailChartInstance) {
                        this._passFailChartInstance.destroy();
                        this._passFailChartInstance = null;
                    }
                }
            });

    setTimeout(() => {
        this.initCharts();
    }, 150);
},

                // CR-012 & Phase 9.1: ENTERPRISE SEARCH & NAVIGATION ENGINE

                setEnterpriseSearchScope(scopeKey) {
                    this.enterpriseSearchScope = scopeKey;
                    this.enterpriseSearchActiveIndex = 0;
                },

                applyRecentEnterpriseSearch(q) {
                    this.globalSearchQuery = q;
                    this.enterpriseSearchActiveIndex = 0;
                },

                clearRecentEnterpriseSearches() {
                    this.enterpriseRecentSearches = [];
                    localStorage.removeItem('uwp_enterprise_recent_q_v91');
                },

                saveRecentEnterpriseSearch(q) {
                    const clean = (q || '').trim();
                    if (!clean) return;
                    const next = [clean, ...this.enterpriseRecentSearches.filter(item => item.toLowerCase() !== clean.toLowerCase())].slice(0, 10);
                    this.enterpriseRecentSearches = next;
                    localStorage.setItem('uwp_enterprise_recent_q_v91', JSON.stringify(next));
                },

                scoreEnterpriseMatch(fields, query) {
                    const q = (query || '').trim().toLowerCase();
                    if (!q) return 0;
                    let best = 0;
                    for (const raw of fields) {
                        if (!raw) continue;
                        const text = String(raw).toLowerCase();
                        if (text === q) best = Math.max(best, 100);
                        else if (text.startsWith(q)) best = Math.max(best, 80);
                        else if (text.includes(q)) best = Math.max(best, 50);
                    }
                    return best;
                },

                getGlobalSearchResults() {
            const rawQ = (this.globalSearchQuery || '').trim();
            if (!rawQ) return [];

            const cacheKey = `${rawQ}|${this.enterpriseSearchScope}|${(this.companies||[]).length}|${(this.locationList||[]).length}|${(this.userList||[]).length}|${(this.formTemplateHeaders||[]).length}|${(this.auditList||[]).length}|${(this.issueList||[]).length}`;
            if (this._searchCacheKey === cacheKey && Array.isArray(this._searchCacheResults)) {
                return this._searchCacheResults;
            }

            const results = [];

            // 1. Companies
            (this.companies || []).forEach(c => {
                if (this.matchesSmartQuery([c.id, c.name, c.taxId, c.category, c.address, 'company', 'บริษัท'], rawQ)) {
                    results.push({
                        uniqueKey: 'comp_' + c.id,
                        category: 'Companies',
                        type: 'Company',
                        title: c.id + ' - ' + c.name,
                        subtitle: 'Tax ID: ' + (c.taxId || '-') + ' | Status: ' + (c.isActive ? 'Active' : 'Inactive'),
                        score: this.computeEnterpriseRankScore([c.id, c.name], [c.taxId, c.category, c.address], rawQ),
                        item: c,
                        targetTab: 'locations'
                    });
                }
            });

            // 2. Locations
            (this.locationList || []).forEach(l => {
                if (this.matchesSmartQuery([l.id, l.name, l.region, l.address, l.companyId, l.managerName, 'location', 'branch', 'สาขา'], rawQ)) {
                    results.push({
                        uniqueKey: 'branch_' + l.id,
                        category: 'Locations',
                        type: 'Branch',
                        title: l.id + ' - ' + l.name,
                        subtitle: 'Company: ' + l.companyId + ' | Region: ' + l.region + ' | Status: ' + l.status,
                        score: this.computeEnterpriseRankScore([l.id, l.name], [l.region, l.address, l.companyId, l.managerName], rawQ),
                        item: l,
                        targetTab: 'locations'
                    });
                }
            });

            // 3. Users
            (this.userList || []).forEach(u => {
                if (this.matchesSmartQuery([u.name, u.role, u.companyScope, ...(u.branchIds || []), 'user', 'staff', 'ผู้ใช้', 'พนักงาน'], rawQ)) {
                    results.push({
                        uniqueKey: 'usr_' + u.id,
                        category: 'Users',
                        type: 'User',
                        title: u.name,
                        subtitle: 'Role: ' + u.role.toUpperCase() + ' | Scope: ' + u.companyScope + ' | สาขา: ' + this.getUserBranchDisplay(u),
                        score: this.computeEnterpriseRankScore([u.name], [u.role, u.companyScope, ...(u.branchIds || [])], rawQ),
                        item: u,
                        targetTab: 'users'
                    });
                }
            });

            // 4. Templates
            (this.formTemplateHeaders || []).forEach(t => {
                if (this.matchesSmartQuery([t.title, t.category, t.evaluationType, t.companyId, t.status, 'template', 'เทมเพลต', 'แบบฟอร์ม'], rawQ)) {
                    results.push({
                        uniqueKey: 'tpl_' + t.id,
                        category: 'Templates',
                        type: 'Template',
                        title: t.title,
                        subtitle: 'Engine: ' + t.evaluationType + ' | Category: ' + t.category,
                        score: this.computeEnterpriseRankScore([t.title], [t.category, t.evaluationType, t.companyId, t.status], rawQ),
                        item: t,
                        targetTab: 'templates'
                    });
                }
            });

            // 5. Assessments
            (this.auditList || []).forEach(a => {
                if (this.matchesSmartQuery([a.storeCode, a.storeName, String(a.score ?? ''), a.status, a.grade, a.companyId, a.dueDate, 'assessment', 'audit', 'ประเมิน', 'ตรวจสาขา'], rawQ)) {
                    results.push({
                        uniqueKey: 'audit_' + a.id,
                        category: 'Assessments',
                        type: 'Audit',
                        title: a.storeCode + ' - ' + a.storeName,
                        subtitle: 'Score: ' + (a.score ?? 0) + '% | Grade: ' + a.grade + ' | Status: ' + a.status,
                        score: this.computeEnterpriseRankScore([a.storeCode, a.storeName, String(a.score ?? '')], [a.status, a.grade, a.companyId, a.dueDate], rawQ),
                        item: a,
                        targetTab: 'audits'
                    });
                }
            });

            // 6. Issues
            (this.issueList || []).forEach(i => {
                if (this.matchesSmartQuery([String(i.id), '#' + i.id, i.title, i.category, i.storeCode, i.status, i.severity, i.inspectorRemark, 'issue', 'defect', 'ข้อบกพร่อง', 'ปัญหา'], rawQ)) {
                    results.push({
                        uniqueKey: 'issue_' + i.id,
                        category: 'Issues',
                        type: 'Issue',
                        title: 'Issue #' + i.id + ': ' + i.category + ' - ' + i.title,
                        subtitle: 'Severity: ' + i.severity + ' | Status: ' + i.status + ' | Store: ' + i.storeCode,
                        score: this.computeEnterpriseRankScore([String(i.id), '#' + i.id, i.title], [i.category, i.storeCode, i.status, i.severity, i.inspectorRemark], rawQ),
                        item: i,
                        targetTab: 'issues'
                    });
                }
            });

            const filteredByCat = this.filterResultsByCategory(results, this.enterpriseSearchScope);
            const sorted = filteredByCat.sort((a, b) => (b.score || 0) - (a.score || 0));
            this._searchCacheKey = cacheKey;
            this._searchCacheResults = sorted;
            return sorted;
        },

                moveEnterpriseSearchSelection(step) {
                    const list = this.getGlobalSearchResults();
                    if (list.length === 0) return;
                    const next = this.enterpriseSearchActiveIndex + step;
                    if (next < 0) this.enterpriseSearchActiveIndex = list.length - 1;
                    else if (next >= list.length) this.enterpriseSearchActiveIndex = 0;
                    else this.enterpriseSearchActiveIndex = next;
                },

getFilteredActivityLogs() {
    const q = String(this.activityLogSearch || '').trim().toLowerCase();
    const list = Array.isArray(this.logActivityList) ? this.logActivityList : [];
    if (!q) return list;
    return list.filter(item => {
        const hay = [
            item.dateTime, item.time, item.user,
            item.activity, item.action, item.reference,
            item.target, item.comments, item.remark
        ].filter(Boolean).join(' ').toLowerCase();
        return hay.includes(q);
    });
},

                navigateToSearchResult(resItem) {
                    const list = this.getGlobalSearchResults();
                    const target = resItem || list[this.enterpriseSearchActiveIndex];
                    if (!target) return;

// === [STEP 5] SEARCH ANALYTICS LOG (SEARCH_EXECUTED) ===
                    const searchKeyword = (this.globalSearchQuery || '').trim();
                    const resultCount = list.length;
                    const activeModule = String(target.category || target.type || this.enterpriseSearchScope || 'All');
                    if (searchKeyword && typeof this.recordLog === 'function') {
                        this.recordLog(
                            'SEARCH_EXECUTED',
                            `${activeModule} (${resultCount} results)`,
                            `Keyword: "${searchKeyword}" | Result Count: ${resultCount} | Module: ${activeModule}`
                        );
                    }
                    this.saveRecentEnterpriseSearch(this.globalSearchQuery);

                    // 1. เปลี่ยน Tab อัตโนมัติ (พร้อมเช็กสิทธิ์)
                    if (target.targetTab === 'users' && this.currentRole !== 'admin') {
                        this.addToast('เฉพาะ Admin เท่านั้นที่เข้าถึงหน้าจัดการผู้ใช้ได้', 'warning');
                        return;
                    } else if (target.targetTab === 'templates' && this.currentRole !== 'admin') {
                        this.addToast('เฉพาะ Admin เท่านั้นที่เข้าถึงหน้าจัดการ Template ได้', 'warning');
                        return;
                    } else {
                        this.activeTab = target.targetTab;
                    }

                    this.globalSearchOpen = false;
                    this.addToast(`นำทางไปยัง ${target.type}: ${target.title}`, 'info');

                    // 2. ตั้งค่าตัวกรองและระบุคำค้นหาสำหรับ Scroll + Highlight รายการเป้าหมาย
                    let highlightKeyword = '';

                    if (target.type === 'Audit') {
                        this.auditFilterSearch = target.item.storeCode || '';
                        this.openInstantReport(target.item);
                        highlightKeyword = target.item.storeName || target.item.storeCode || '';

                    } else if (target.type === 'Issue') {
                        this.filterIssueStatus = 'ALL';
                        this.filterIssueSeverity = 'ALL';
                        this.filterIssueCompany = 'ALL';
                        this.filterIssueStore = target.item.storeCode || 'ALL';
                        highlightKeyword = target.item.title || ('#' + target.item.id);

                    } else if (target.type === 'Branch') {
                        this.branchRegionFilter = 'ALL';
                        this.branchSearchQuery = target.item.id || '';
                        setTimeout(() => {
                            const branchId = String(target.item.id || '').trim();
                            const rows = Array.from(document.querySelectorAll('tbody tr'));
                            const targetRow = rows.find(tr =>
                                tr.offsetParent !== null &&
                                tr.textContent.includes(branchId)
                            );

                            if (targetRow) {
                                targetRow.scrollIntoView({ behavior: 'smooth', block: 'center' });
                                targetRow.classList.add('ring-4', 'ring-amber-400', 'bg-amber-50', 'transition-all', 'duration-500');
                                setTimeout(() => {
                                    targetRow.classList.remove('ring-4', 'ring-amber-400', 'bg-amber-50');
                                }, 3000);
                            }
                        }, 200);
                        return;

                    } else if (target.type === 'Company') {
                        this.branchSearchQuery = '';
                        setTimeout(() => {
                            const compId = String(target.item.id || '').trim();
                            const compName = String(target.item.name || '').trim();
                            const cards = Array.from(document.querySelectorAll('div.border.rounded-2xl'));
                            const compCard = cards.find(el =>
                                el.offsetParent !== null &&
                                (el.textContent.includes(compId) || (compName && el.textContent.includes(compName))) &&
                                el.offsetHeight >= 60 && el.offsetHeight <= 300
                            );

                            if (compCard) {
                                compCard.scrollIntoView({ behavior: 'smooth', block: 'center' });
                                compCard.classList.add('ring-4', 'ring-amber-400', 'bg-amber-50', 'transition-all', 'duration-500');
                                setTimeout(() => {
                                    compCard.classList.remove('ring-4', 'ring-amber-400', 'bg-amber-50');
                                }, 3000);
                            }
                        }, 200);
                        return;

                    } else if (target.type === 'User') {
                        this.userRoleFilter = 'ALL';
                        this.userCompanyFilter = 'ALL';
                        this.userStatusFilter = 'ALL';
                        this.userSearchQuery = target.item.name || '';
                        highlightKeyword = target.item.name || '';
                    } else if (target.type === 'Template') {
                        this.templateFilterType = 'ALL';
                        highlightKeyword = target.item.title || '';
                    }

                    // 3. สั่ง Scroll ไปยัง Record และ Highlight ตีกรอบสีเหลืองชี้เป้า 3 วินาที (รองรับทุกหมวด)
                    if (highlightKeyword) {
                        setTimeout(() => {
                            const keyword = String(highlightKeyword).trim();
                            const mainContainer = document.querySelector('main') || document.body;
                            const allBlocks = Array.from(mainContainer.querySelectorAll('tr, div.border.rounded-2xl, div.border.rounded-xl'));
                            const targetEl = allBlocks
                                .filter(el => el.offsetParent !== null && el.textContent.includes(keyword) && el.offsetHeight >= 40 && el.offsetHeight <= 450)
                                .pop();

                            if (targetEl) {
                                targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
                                targetEl.classList.add('ring-4', 'ring-amber-400', 'bg-amber-50', 'transition-all', 'duration-500');
                                setTimeout(() => {
                                    targetEl.classList.remove('ring-4', 'ring-amber-400', 'bg-amber-50');
                                }, 3000);
                            }
                        }, 200);
                    }
                },

                // CR-009 REJECTION HISTORY HANDLER
                openRejectionHistoryModal(issue) {
                    this.rejectionHistoryModal.issue = issue;
                    this.rejectionHistoryModal.open = true;
                },
                getTotalRejectionsLoggedCount() {
                    let total = 0;
                    this.issueList.forEach(i => {
                        total += (i.rejectionHistory ? i.rejectionHistory.length : 0);
                    });
                    return total;
                },

                // CR-010 DYNAMIC SLA COUNTDOWN ENGINE
                getSlaCountdownText(issue) {
                    if (!issue || issue.status === 'Closed') return '✅ Closed';
                    let dueStr = issue.dueDate || issue.targetDate;
                    if (!dueStr) return 'No SLA';

                    let dueTime = new Date(dueStr.replace(' ', 'T')).getTime();
                    let now = this.currentTimestamp;
                    let diffMs = dueTime - now;

                    if (diffMs < 0) {
                        let overdueHours = Math.abs(Math.floor(diffMs / (1000 * 60 * 60)));
                        return `🚨 OVERDUE (+${overdueHours}h)`;
                    } else {
                        let remainingHours = Math.floor(diffMs / (1000 * 60 * 60));
                        let remainingMins = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));
                        return `⏱️ ${remainingHours}h ${remainingMins}m remaining`;
                    }
                },

                getEscalatedIssuesCount() {
                    return this.getFilteredIssues().filter(i => i.status === 'Escalated').length;
                },

                // CR-011 USER MULTI-FIELD FILTER ENGINE
                getFilteredUsers() {
                    let users = this.userList;
                    if (this.userSearchQuery && this.userSearchQuery.trim() !== '') {
                        let q = this.userSearchQuery.toLowerCase().trim();
                        users = users.filter(u => {
                            if (u.name.toLowerCase().includes(q) || u.role.toLowerCase().includes(q)) return true;
                            const branches = Array.isArray(u.branchIds) ? u.branchIds : [];
                            if (branches.some(b => String(b).toLowerCase().includes(q))) return true;
                            const bNames = (this.locationList || []).filter(loc => branches.includes('ALL') || branches.includes(String(loc.id))).map(loc => `${loc.id} ${loc.name}`.toLowerCase());
                            return bNames.some(bn => bn.includes(q));
                        });
                    }
                    if (this.userRoleFilter !== 'ALL') {
                        users = users.filter(u => u.role === this.userRoleFilter);
                    }
                    if (this.userCompanyFilter !== 'ALL') {
                        users = users.filter(u => u && (u.companyScope === 'ALL' || u.companyScope === this.userCompanyFilter));
                    }
                    if (this.userStatusFilter !== 'ALL') {
                        users = users.filter(u => u && (this.userStatusFilter === 'LOCKED' ? !!u.isLocked : !u.isLocked));
                    }
                    return users;
                },

                resetUserFilters() {
                    this.userSearchQuery = '';
                    this.userRoleFilter = 'ALL';
                    this.userCompanyFilter = 'ALL';
                    this.userStatusFilter = 'ALL';
                },

                quickCycleTemplateType(tpl) {
                    const types = ['Checklist', 'Scorecard', 'Hybrid'];
                    const nextIdx = (types.indexOf(tpl.evaluationType) + 1) % types.length;
                    tpl.evaluationType = types[nextIdx];
                    this.addToast(`สลับโหมด ${tpl.title} เป็น ${tpl.evaluationType} เรียบร้อย`, 'success');
                    this.recordLog('TEMPLATE_SWITCH', 'Template #' + tpl.id, 'Cycled engine to ' + tpl.evaluationType);
                },

                getUIFilteredTemplates() {
                    let templates = this.getFilteredTemplates();
                    if (this.templateFilterType !== 'ALL') {
                        templates = templates.filter(t => t.evaluationType === this.templateFilterType);
                    }
                    return templates;
                },

                removeUserBranchTag(user, branchId) {
                    if (user.branchIds.length <= 1) {
                        this.addToast('ต้องมีสาขาอย่างน้อย 1 สาขา', 'warning');
                        return;
                    }
                    user.branchIds = user.branchIds.filter(id => id !== branchId);
                    this.userList = [...this.userList];
                    this.addToast(`ลบสาขา ${branchId} จากผู้ใช้ ${user.name} เรียบร้อย`, 'info');
                },

                getAuditMetricsByStore(audit) {
    const targetAuditId = typeof audit === 'object' ? audit?.id : null;
    const targetStoreCode = String(typeof audit === 'object' ? audit?.storeCode : audit || '').trim();

    const matchedByAuditId = targetAuditId
        ? this.issueList.filter(i => String(i.auditId || '') === String(targetAuditId))
        : [];

    let issues = matchedByAuditId.length > 0
        ? matchedByAuditId
        : this.issueList.filter(i => String(i.storeCode || '').trim() === targetStoreCode);

    let total = issues.length;
    let open = issues.filter(i => i.status === 'Open Defect').length;
    let pending = issues.filter(i => i.status === 'Pending Verify' || i.status === 'Action Plan Submitted' || i.status === 'Resubmitted').length;
    let rejected = issues.filter(i => i.status === 'Rejected').length;
    let overdue = issues.filter(i => this.isIssueOverdue(i)).length;
    let escalated = issues.filter(i => i.status === 'Escalated').length;
    let closed = issues.filter(i => i.status === 'Closed').length;

    return { total, open, pending, rejected, overdue, escalated, closed };
},

                openInstantReport(audit) {
                    if (!audit) return;
                    if (!this.reportModal) {
                        this.reportModal = { open: false, audit: null };
                    }
                    this.reportModal.audit = audit;
                    this.reportModal.open = true;
                    if (typeof this.recordLog === 'function') {
                        this.recordLog('INSTANT_REPORT_VIEW', 'audit #' + audit.id, 'Opened instant assessment report modal view');
                    }
                },

reportItemFilterPassFail: 'ALL',     // ALL | PASS | FAIL | NA
                reportItemFilterDeduction: 'ALL',  // ALL | DEDUCTED | NO_DEDUCTION
                reportItemFilterScoring: 'ALL',    // ALL | SCORED | UNSCORED

                resetReportItemFilters() {
                    this.reportItemFilterPassFail = 'ALL';
                    this.reportItemFilterDeduction = 'ALL';
                    this.reportItemFilterScoring = 'ALL';
                },

                getModalAuditAllItems() {
                    const audit = this.reportModal?.audit;
                    if (!audit) return [];

                    const auditId = audit.id;
                    const storeCode = String(audit.storeCode || '').trim();
                    const linkedIssues = (this.issueList || []).filter(i =>
                        (i.auditId && String(i.auditId) === String(auditId)) ||
                        (i.assessmentId && String(i.assessmentId) === String(auditId)) ||
                        (!i.auditId && !i.assessmentId && String(i.storeCode || '').trim() === storeCode)
                    );

                    const rawItems = Array.isArray(audit.items) ? audit.items
                        : Array.isArray(audit.inspectionItems) ? audit.inspectionItems
                        : Array.isArray(audit.checklistItems) ? audit.checklistItems
                        : [];

                    if (rawItems.length > 0) {
                        return rawItems.map((it, idx) => {
                            const matchedIssue = linkedIssues.find(iss =>
                                (it.id !== undefined && iss.itemId !== undefined && String(it.id) === String(iss.itemId)) ||
                                (it.title && iss.title && String(it.title).trim() === String(iss.title).trim())
                            );

                            const explicitStatus = String(it.passStatus || '').toUpperCase();
                            const isNa = explicitStatus === 'NA' || Boolean(it.isNA) || ['na', 'n/a'].includes(String(it.status || '').toLowerCase());
                            const isFail = !isNa && (
                                explicitStatus === 'FAIL' ||
                                Boolean(matchedIssue) ||
                                ['fail', 'failed', 'ไม่ผ่าน'].includes(String(it.status || it.result || '').toLowerCase())
                            );
                            const evalStatus = isNa ? 'NA' : (isFail ? 'FAIL' : 'PASS');

                            const fullScore = Number(it.fullScore ?? it.maxScore ?? 10);
                            const earnedScore = isNa ? 0 : Number(it.score ?? it.earnedScore ?? (isFail ? 0 : fullScore));
                            const isScored = typeof it.isScored === 'boolean'
                                ? it.isScored
                                : (!isNa && it.countedInScore !== false && fullScore > 0);
                            const isDeducted = typeof it.isDeducted === 'boolean'
                                ? it.isDeducted
                                : (!isNa && (isFail || (isScored && earnedScore < fullScore)));

                            return {
                                ...(matchedIssue || {}),
                                ...it,
                                id: matchedIssue?.id ?? it.id ?? `item-${idx + 1}`,
                                title: it.title || matchedIssue?.title || `หัวข้อตรวจ #${idx + 1}`,
                                category: it.category || matchedIssue?.category || 'ทั่วไป',
                                severity: matchedIssue?.severity || it.severity || (isFail ? 'MEDIUM' : 'PASS'),
                                status: matchedIssue?.status || (isNa ? 'N/A' : (isFail ? 'Open Defect' : 'Passed')),
                                _evalStatus: evalStatus,
                                _isDeducted: isDeducted,
                                _isScored: isScored,
                                _earnedScore: earnedScore,
                                _fullScore: fullScore,
                                _isIssue: Boolean(matchedIssue || isFail)
                            };
                        });
                    }

                    return linkedIssues.map((iss, idx) => ({
                        ...iss,
                        id: iss.id ?? `issue-${idx + 1}`,
                        _evalStatus: 'FAIL',
                        _isDeducted: true,
                        _isScored: true,
                        _earnedScore: 0,
                        _fullScore: Number(iss.fullScore ?? 10),
                        _isIssue: true
                    }));
                },

                getFilteredModalAuditItems() {
                    const list = typeof this.getModalAuditAllItems === 'function'
                        ? this.getModalAuditAllItems()
                        : (typeof this.getModalAuditIssues === 'function' ? this.getModalAuditIssues() : []);

                    return list.filter(row => {
                        if (this.reportItemFilterPassFail && this.reportItemFilterPassFail !== 'ALL') {
                            if (String(row._evalStatus || '').toUpperCase() !== this.reportItemFilterPassFail) {
                                return false;
                            }
                        }
                        if (this.reportItemFilterDeduction === 'DEDUCTED' && !row._isDeducted) {
                            return false;
                        }
                        if (this.reportItemFilterDeduction === 'NO_DEDUCTION' && row._isDeducted) {
                            return false;
                        }
                        if (this.reportItemFilterScoring === 'SCORED' && !row._isScored) {
                            return false;
                        }
                        if (this.reportItemFilterScoring === 'UNSCORED' && row._isScored) {
                            return false;
                        }
                        return true;
                    });
                },

                getModalAuditIssues() {
    if (!this.reportModal.audit) return [];
    const auditId = this.reportModal.audit.id;
    const storeCode = String(this.reportModal.audit.storeCode || '').trim();

    const byAuditId = this.issueList.filter(i => i.auditId && String(i.auditId) === String(auditId));
    if (byAuditId.length > 0) {
        return byAuditId;
    }

    return this.issueList.filter(i => String(i.storeCode || '').trim() === storeCode);
},

                quickApproveFindingInReport(issue) {
                    this.showConfirmDialog('✅ Approve & Close Finding', `อนุมัติปิดเคส "${issue.title}":`, (comment) => {
                        const realIssue = (this.issueList || []).find(it => String(it.id) === String(issue.id)) || issue;
                        const cmt = comment || 'อนุมัติเรียบร้อยผ่าน Instant Assessment Report';
                        [issue, realIssue].forEach(target => {
                            target.verificationComment = cmt;
                            target.status = 'Closed';
                            target.approvalStatus = 'Approved';
                            target.reviewStatus = 'Approved';
                        });
                        if (typeof this.syncParentAuditStatus === 'function') this.syncParentAuditStatus(realIssue);
                        if (typeof this.saveState === 'function') this.saveState();
                        this.recordLog('ONE_STOP_APPROVE', 'Issue #' + realIssue.id, 'Approved finding inside Instant Assessment Report');
                        this.addToast('✅ อนุมัติปิดข้อบกพร่องเรียบร้อยแล้ว!', 'success');
                    }, true, 'ระบุ Verification Comment (ถ้ามี)...');
                },

                quickRejectFindingInReport(issue) {
                    this.showConfirmDialog('❌ Reject ตีกลับ Finding', `ระบุเหตุผล Reject ข้อบกพร่อง "${issue.title}":`, (comment) => {
                        if (!comment) {
                            this.addToast('กรุณาระบุเหตุผลการ Reject', 'warning');
                            return;
                        }
                        const realIssue = (this.issueList || []).find(it => String(it.id) === String(issue.id)) || issue;
                        const nextCount = (Number(realIssue.rejectCount || issue.rejectCount || 0)) + 1;
                        const entry = {
                            timestamp: new Date().toISOString().replace('T', ' ').substring(0, 16),
                            rejectedBy: this.currentUser.name + ' (' + this.currentRole.toUpperCase() + ')',
                            reason: comment
                        };
                        const nextStatus = nextCount >= 3 ? 'Escalated' : 'Rejected';
                        [issue, realIssue].forEach(target => {
                            target.verificationComment = comment;
                            target.rejectCount = nextCount;
                            if (!target.rejectionHistory) target.rejectionHistory = [];
                            target.rejectionHistory.push({ ...entry });
                            target.status = nextStatus;
                            target.reviewStatus = nextStatus;
                        });
                        if (nextCount >= 3) {
                            this.addToast('🚨 ตีกลับสะสมครบ 3 ครั้ง! ยกระดับเคสสู่ Escalated', 'error');
                        } else {
                            this.addToast(`ตีกลับข้อบกพร่องเรียบร้อย (ครั้งที่ ${nextCount}/3)`, 'warning');
                        }
                        if (typeof this.syncParentAuditStatus === 'function') this.syncParentAuditStatus(realIssue);
                        if (typeof this.saveState === 'function') this.saveState();
                        this.recordLog('ONE_STOP_REJECT', 'issue #' + realIssue.id, 'Rejected finding inside Instant Assessment Report');
                    }, true, 'เช่น รูปถ่ายหลักฐานหลังแก้ไขไม่ชัดเจน');
                },

                getPrintableReportItems() {
                    const items = typeof this.getFilteredModalAuditItems === 'function' ? this.getFilteredModalAuditItems() : [];
                    if (this.reportPrintScope === 'open') {
                        return items.filter(it => it && String(it.status || '') !== 'Closed' && it._evalStatus !== 'PASS' && it._evalStatus !== 'NA');
                    }
                    return items;
                },

                printModalReport() {
                    const mode = this.reportPrintOrientation === 'landscape' ? 'landscape' : 'portrait';
                    document.body.classList.remove('uwp-print-portrait', 'uwp-print-landscape');
                    const _wasDarkModal = document.body.classList.contains('uwp-theme-dark');
                    if (_wasDarkModal) {
                        document.body.classList.remove('uwp-theme-dark');
                        document.body.classList.add('uwp-theme-light');
                    }
                    document.body.classList.add('uwp-print-' + mode, 'uwp-printing-instant-report');

                    let dynPageStyle = document.getElementById('uwp-dynamic-page-orientation');
                    if (!dynPageStyle) {
                        dynPageStyle = document.createElement('style');
                        dynPageStyle.id = 'uwp-dynamic-page-orientation';
                        document.head.appendChild(dynPageStyle);
                    }
                    dynPageStyle.textContent = `@page { size: A4 ${mode}; margin: 10mm; }`;

                    const cleanup = () => {
                        document.body.classList.remove('uwp-printing-instant-report');
                        if (_wasDarkModal) {
                            document.body.classList.remove('uwp-theme-light');
                            document.body.classList.add('uwp-theme-dark');
                        }
                        window.removeEventListener('afterprint', cleanup);
                    };
                    window.addEventListener('afterprint', cleanup);
                    setTimeout(() => {
                        window.print();
                        setTimeout(cleanup, 1000);
                    }, 100);
                },

                isIssueOverdue(issue) {
                    if (!issue || issue.status === 'Closed') return false;
                    let due = issue.dueDate || issue.targetDate;
                    if (!due) return false;
                    let dueTime = new Date(due.replace(' ', 'T')).getTime();
                    return this.currentTimestamp > dueTime;
                },

                getOverdueIssuesCount() {
                    return this.getFilteredIssues().filter(i => this.isIssueOverdue(i)).length;
                },

                getUserNameById(userId) {
                    if (!userId) return 'รอสาขารับเรื่อง (Unassigned)';
                    let u = this.userList.find(x => x.id === userId);
                    return u ? u.name : 'User #' + userId;
                },

                getUserBranchDisplay(user) {
                    if (!user || !user.branchIds || user.branchIds.includes('ALL')) return 'ทุกสาขา (Global Scope)';
                    return user.branchIds.map(bId => this.getStoreName(bId)).join(', ');
                },

                getImageUrl(photoName) {
                    if (!photoName) return '';
                    if (photoName.startsWith('data:') || photoName.startsWith('blob:')) return photoName;

                    let label = photoName.includes('before') || photoName.includes('photo') ? 'BEFORE PHOTO' : 'AFTER PHOTO';
                    let bgColor = photoName.includes('before') || photoName.includes('photo') ? '%23fee2e2' : '%23d1fae5';
                    let textColor = photoName.includes('before') || photoName.includes('photo') ? '%23991b1b' : '%23065f46';
                    
                    return `data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400" viewBox="0 0 600 400"><rect width="600" height="400" fill="${bgColor}"/><circle cx="300" cy="180" r="50" fill="%23ffffff" opacity="0.6"/><text x="50%" y="45%" dominant-baseline="middle" text-anchor="middle" fill="${textColor}" font-family="sans-serif" font-size="22" font-weight="bold">${label}</text><text x="50%" y="60%" dominant-baseline="middle" text-anchor="middle" fill="${textColor}" font-family="monospace" font-size="14">${photoName}</text></svg>`;
                },

                openImagePreview(photoName, title) {
                    this.previewModal.url = this.getImageUrl(photoName);
                    this.previewModal.title = title || 'ตัวอย่างรูปภาพหลักฐาน';
                    this.previewModal.open = true;
                },

                onSelectUserChange() {
                    this.loginPass = '';
                    this.loginErrorMessage = '';
                },

                fillDefaultPassword() {
                    let u = this.userList.find(x => x.id === parseInt(this.selectedLoginUserId));
                    if (u) this.loginPass = u.password || '123';
                },

                getLoginErrorDisplay() {
                    let targetUser = this.userList.find(x => x.id === parseInt(this.selectedLoginUserId));
                    if (!targetUser) return this.loginErrorMessage;

                    // ตรวจสอบและปลดล็อกอัตโนมัติเมื่อครบเวลา
                    if (targetUser.isLocked && targetUser.lockedUntil) {
                        const diffMs = targetUser.lockedUntil - this.currentTimestamp;
                        if (diffMs <= 0) {
                            targetUser.isLocked = false;
                            targetUser.failCount = 0;
                            targetUser.lockedUntil = null;
                            this.loginErrorMessage = '';
                            this.userList = [...this.userList];
                            return '';
                        }
                        const lockMins = targetUser.lockDurationMins || this.lockoutDurationMinutes || 15;
                        const totalSecs = Math.ceil(diffMs / 1000);
                        const mins = String(Math.floor(totalSecs / 60)).padStart(2, '0');
                        const secs = String(totalSecs % 60).padStart(2, '0');
                        const unlockTimeStr = new Date(targetUser.lockedUntil).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' });
                        return `บัญชีถูกล็อก ${lockMins} นาที กรุณารออีก ${mins}:${secs} นาที (ปลดล็อกเวลา ${unlockTimeStr} น.)`;
                    }

                    if (targetUser.isLocked) {
                        return 'บัญชีถูกระงับการใช้งานโดยผู้ดูแลระบบ (ติดต่อ Admin เพื่อปลดล็อก)';
                    }

                    return this.loginErrorMessage;
                },

                handleLogin() {
                    const lockMinutes = 15; // กำหนดจำนวนนาทีที่ล็อกบัญชี (แก้ตัวเลขตรงนี้ได้ทันที)
                    const now = Date.now();
                    this.currentTimestamp = now;

                    // 1. ค้นหา User จาก Dropdown selectedLoginUserId
                    const targetUser = this.userList.find(x => x.id === parseInt(this.selectedLoginUserId));
                    if (!targetUser) {
                        this.loginErrorMessage = 'Account authentication failed. Please select a user.';
                        this.addToast('ไม่พบบัญชีผู้ใช้ที่เลือก', 'error');
                        return;
                    }

                    // 2. ตรวจสอบว่าหมดเวลาล็อกหรือยัง (ถ้าเลยเวลาปลดล็อกแล้ว ให้ปลดล็อกอัตโนมัติ)
                    if (targetUser.isLocked && targetUser.lockedUntil && now >= targetUser.lockedUntil) {
                        targetUser.isLocked = false;
                        targetUser.failCount = 0;
                        targetUser.lockedUntil = null;
                        targetUser.lockDurationMins = null;
                        this.userList = [...this.userList];
                        this.recordLog('USER_UNLOCKED', 'User #' + targetUser.id, 'Auto-unlocked after lockout duration expired');
                    }

                    // 3. ตรวจสอบสถานะการล็อกปัจจุบัน
                    if (targetUser.isLocked) {
                        if (targetUser.lockedUntil) {
                            const activeLockMins = targetUser.lockDurationMins || lockMinutes;
                            const totalSecs = Math.ceil((targetUser.lockedUntil - now) / 1000);
                            const mins = String(Math.floor(totalSecs / 60)).padStart(2, '0');
                            const secs = String(totalSecs % 60).padStart(2, '0');
                            const unlockTimeStr = new Date(targetUser.lockedUntil).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' });
                            this.loginErrorMessage = `บัญชีถูกล็อก ${activeLockMins} นาที กรุณารออีก ${mins}:${secs} นาที (ปลดล็อกเวลา ${unlockTimeStr} น.)`;
                        } else {
                            this.loginErrorMessage = 'บัญชีถูกระงับการใช้งานโดยผู้ดูแลระบบ (ติดต่อ Admin เพื่อปลดล็อก)';
                        }
                        this.addToast(`ไม่สามารถเข้าสู่ระบบได้ บัญชีถูกล็อก ${targetUser.lockDurationMins || lockMinutes} นาที`, 'error');
                        return;
                    }

                    // 4. ตรวจสอบรหัสผ่าน
                    if (String(this.loginPass) !== String(targetUser.password)) {
                        targetUser.failCount = (targetUser.failCount || 0) + 1;
                        if (targetUser.failCount >= 5) {
                            targetUser.isLocked = true;
                            targetUser.lockDurationMins = lockMinutes;
                            targetUser.lockedUntil = now + (lockMinutes * 60 * 1000);
                            const unlockTimeStr = new Date(targetUser.lockedUntil).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' });
                            this.userList = [...this.userList];
                            this.recordLog('USER_LOCKOUT', 'User #' + targetUser.id, `Locked user for ${lockMinutes} mins after 5 failed password attempts`);
                            this.loginErrorMessage = `บัญชีถูกล็อก ${lockMinutes} นาที กรุณารออีก ${lockMinutes}:00 นาที (ปลดล็อกเวลา ${unlockTimeStr} น.)`;
                            this.addToast(`🚨 บัญชีถูกล็อก ${lockMinutes} นาที เนื่องจากใส่รหัสผ่านผิดเกิน 5 ครั้ง!`, 'error');
                        } else {
                            this.loginErrorMessage = `รหัสผ่านไม่ถูกต้อง กรุณาตรวจสอบอีกครั้ง (ผิดครั้งที่ ${targetUser.failCount}/5)`;
                            this.addToast(`รหัสผ่านไม่ถูกต้อง (เหลือโอกาสอีก ${5 - targetUser.failCount} ครั้ง)`, 'warning');
                        }
                    } else {
                        // 5. เข้าสู่ระบบสำเร็จ
                        targetUser.failCount = 0;
                        targetUser.lockedUntil = null;
                        targetUser.lockDurationMins = null;
                        this.loginErrorMessage = '';
                        this.currentUser = targetUser;
                        this.currentRole = targetUser.role;
                        this.isLoggedIn = true;
                        this.loginPass = '';
                        this.selectedCompanyScope = targetUser.companyScope === 'ALL' ? 'ALL' : targetUser.companyScope;
                        this.reportFilterBranch = 'ALL';

                        // ป้องกันการค้างอยู่หน้า Reports & Export หากไม่มีสิทธิ์ export และไม่ใช่ auditee
                        if (this.activeTab === 'reports' && !this.currentUser.permissions.export && this.currentRole !== 'auditee') {
                            this.activeTab = 'dashboard';
                        }
                        // ป้องกันการค้างอยู่หน้าเฉพาะของ Admin หรือหน้าตรวจประเมินหากไม่มีสิทธิ์
                        if (['templates', 'users', 'logs', 'release_notes'].includes(this.activeTab) && this.currentRole !== 'admin') {
                            this.activeTab = 'dashboard';
                        }
                        if (this.activeTab === 'start_inspection' && !this.currentUser.permissions.inspect) {
                            this.activeTab = 'dashboard';
                        }

                        this.recordLog('LOGIN', 'users', 'Logged in successfully');
                        this.addToast(`ยินดีต้อนรับ ${targetUser.name}`, 'success');
                        setTimeout(() => { this.initCharts(); }, 150);
                    }
                },

                logout() {
                    this.isLoggedIn = false;
                    this.addToast('ออกจากระบบเรียบร้อยแล้ว', 'info');
                },

                onCompanyScopeChange() {
                    this.recordLog('SCOPE_SWITCH', 'company', 'Switched scope to ' + this.selectedCompanyScope);
                    this.addToast(`สลับ Scope เป็น: ${this.selectedCompanyScope}`, 'info');
                },

                recordLog(activity, reference, comments) {
                    const now = new Date();
                    const pad = (n) => String(n).padStart(2, '0');
                    const formattedDateTime = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;

                    this.logActivityList.unshift({
                        id: Date.now() + Math.floor(Math.random() * 1000),
                        dateTime: formattedDateTime,
                        user: `${this.currentUser.name} [${String(this.currentRole || '').toUpperCase()}]`,
                        activity: activity,
                        reference: reference,
                        comments: comments
                    });
                },

                getStoreName(branchId) {
                    if (branchId === 'ALL') return 'ทุกสาขา (All Stores)';
                    let store = this.locationList.find(l => l.id == branchId);
                    return store ? store.name : 'Branch #' + branchId;
                },

                getFilteredLocations() {
                    let locs = this.locationList;
                    if (this.selectedCompanyScope !== 'ALL') {
                        locs = locs.filter(l => l.companyId === this.selectedCompanyScope);
                    }
                    if (this.currentRole !== 'admin' && this.currentUser.branchIds && !this.currentUser.branchIds.includes('ALL')) {
                        locs = locs.filter(l => this.currentUser.branchIds.includes(l.id));
                    }
                    if (this.branchSearchQuery && this.branchSearchQuery.trim() !== '') {
                        let q = this.branchSearchQuery.toLowerCase().trim();
                        locs = locs.filter(l => l.id.toLowerCase().includes(q) || l.name.toLowerCase().includes(q) || (l.address && l.address.toLowerCase().includes(q)));
                    }
                    if (this.branchRegionFilter !== 'ALL') {
                        locs = locs.filter(l => l.region === this.branchRegionFilter);
                    }
                    return locs;
                },

               getInspectionLocations() {
                    return this.getFilteredLocations();
                },

                syncSelectedStoreToScope() {
                    const locs = this.getInspectionLocations();
                    if (locs.length > 0) {
                        if (!locs.some(l => l.id === this.selectedStoreCode)) {
                            this.selectedStoreCode = locs[0].id;
                        }
                    } else {
                        this.selectedStoreCode = '';
                    }
                },

getInspectionTemplates() {
    if (!this.selectedStoreCode) return [];

    return this.formTemplateHeaders.filter(t => {
        const isActive = (t.status === 'Active' || t.isActive);
        if (!isActive) return false;
        if (!t.assignedBranches || t.assignedBranches.length === 0) return true;
        return t.assignedBranches.includes('ALL') || t.assignedBranches.includes(this.selectedStoreCode);
    });
},

syncDefaultInspectionTemplate() {
    const tpls = this.getInspectionTemplates();
    if (tpls.length === 0) return;
    if (!tpls.some(t => t.id === parseInt(this.selectedInspectionTemplateId))) {
        this.selectedInspectionTemplateId = tpls[0].id;
    }
},

                getInspectionTargetTemplate() {
                    let tpl = this.formTemplateHeaders.find(t => t.id === parseInt(this.selectedInspectionTemplateId));
                    return tpl || { id: 1, title: 'Default Template', evaluationType: 'Checklist' };
                },

                getInspectionItems() {
    // ถ้าไม่มีสาขาในสิทธิ์ หรือไม่มี Template ให้เลือก ให้คืนค่าว่าง (ไม่แสดงข้อตรวจ)
    if (!this.selectedStoreCode || this.getInspectionTemplates().length === 0) {
        return [];
    }
    let tplId = parseInt(this.selectedInspectionTemplateId);
    return this.templateList.filter(i => i.templateId === tplId);
},

                calculateInspectionScore() {
                    const scoreKey = `${this.selectedStoreCode}|${this.selectedInspectionTemplateId}|${JSON.stringify(this.inspectionResults || {})}|${JSON.stringify(this.numericScores || {})}`;
                    if (this._scoreCacheKey === scoreKey && this._scoreCacheVal) {
                        return this._scoreCacheVal;
                    }
                    let items = this.getInspectionItems();
                    let targetTpl = this.getInspectionTargetTemplate();
                    
                    let rawTotalScore = 0;
                    let naDeductedScore = 0;
                    let achievedScore = 0;

                    items.forEach(item => {
                        let full = Number(item.fullScore) || 10;
                        rawTotalScore += full;

                        if (this.inspectionResults[item.id] === 'na') {
                            naDeductedScore += full;
                        } else {
                            if (targetTpl.evaluationType === 'Checklist') {
                                if (this.inspectionResults[item.id] === 'pass') {
                                    achievedScore += full;
                                }
                            } else if (targetTpl.evaluationType === 'Scorecard') {
                                let s = Number(this.numericScores[item.id]);
                                if (!isNaN(s) && s > 0) achievedScore += Math.min(s, full);
                            } else if (targetTpl.evaluationType === 'Hybrid') {
                                const rawNum = this.numericScores[item.id];
                                const hasNum = rawNum !== '' && rawNum !== null && rawNum !== undefined && !isNaN(rawNum);
                                if (hasNum) {
                                    const s = Number(rawNum);
                                    if (s > 0) achievedScore += Math.min(s, full);
                                } else if (this.inspectionResults[item.id] === 'pass') {
                                    achievedScore += full;
                                }
                            }
                        }
                    });

                    let maxPossibleScore = Math.max(0, rawTotalScore - naDeductedScore);
                    if (items.length > 0 && maxPossibleScore === 0) {
                        return {
                            rawTotalScore,
                            naDeductedScore,
                            maxPossibleScore: 0,
                            achievedScore: 0,
                            percentage: 0,
                            grade: 'N/A ทั้งหมด (ไม่คิดคะแนน)'
                        };
                    }

                    let percentage = maxPossibleScore > 0 ? Math.round((achievedScore / maxPossibleScore) * 100) : 0;
                    let hasAnyInput = items.some(i => this.inspectionResults[i.id] !== undefined || (this.numericScores[i.id] !== undefined && this.numericScores[i.id] !== ''));
                    
                    let grade = 'ยังไม่ประเมิน';
                    if (hasAnyInput) {
                        if (percentage >= 90) grade = 'Grade A (ผ่านเกณฑ์ดีเยี่ยม)';
                        else if (percentage >= 80) grade = 'Grade B (ดี)';
                        else if (percentage >= 70) grade = 'Grade C (ผ่าน)';
                        else if (percentage >= 50) grade = 'Grade D (ผ่านเกณฑ์ขั้นต่ำ)';
                        else grade = 'Grade F (ไม่ผ่านเกณฑ์)';
                    }

                    const result = { rawTotalScore, naDeductedScore, maxPossibleScore, achievedScore, percentage, grade };
                    this._scoreCacheKey = scoreKey;
                    this._scoreCacheVal = result;
                    return result;
                },

                handleInspectorPhotoUpload(event, itemId) {
                    const input = event?.target;
                    const file = input?.files?.[0];
                    if (!file) return;

                    const reader = new FileReader();
                    reader.onload = (e) => {
                        const img = new Image();
                        img.onload = () => {
                            const canvas = document.createElement('canvas');
                            const maxDim = 1024;
                            let w = img.width, h = img.height;
                            if (w > maxDim || h > maxDim) {
                                if (w > h) { h = Math.round(h * maxDim / w); w = maxDim; }
                                else { w = Math.round(w * maxDim / h); h = maxDim; }
                            }
                            canvas.width = w;
                            canvas.height = h;
                            const ctx = canvas.getContext('2d');
                            if (ctx) {
                                ctx.drawImage(img, 0, 0, w, h);
                            }
                            const compressedDataUrl = canvas.toDataURL('image/jpeg', 0.8);

                            this.inspectorPhotos = {
                                ...(this.inspectorPhotos || {}),
                                [itemId]: compressedDataUrl
                            };

                            if (typeof this.$nextTick === 'function') {
                                this.$nextTick(() => {
                                    this.inspectorPhotos = { ...(this.inspectorPhotos || {}) };
                                });
                            }

                            this.addToast('อัปโหลดและย่อขนาดรูปภาพสำเร็จ', 'success');
                        };
                        img.src = e.target?.result || '';
                    };
                    reader.readAsDataURL(file);
                    if (input) input.value = '';
                },

                removeInspectorPhoto(itemId) {
                    const updated = { ...(this.inspectorPhotos || {}) };
                    delete updated[itemId];
                    this.inspectorPhotos = updated;

                    if (typeof this.$nextTick === 'function') {
                        this.$nextTick(() => {
                            this.inspectorPhotos = { ...(this.inspectorPhotos || {}) };
                        });
                    }

                    const inputEl = document.getElementById('inspector-file-' + itemId);
                    if (inputEl) inputEl.value = '';
                    this.addToast('ลบรูปถ่ายเรียบร้อย', 'info');
                },

                resetAssessmentForm() {
                    this.inspectionSubmitted = false;
                    this.inspectionResults = {};
                    this.numericScores = {};
                    this.inspectionRemarks = {};
                    this.inspectionSubRemarks = {};
                    this.inspectionSeverities = {};
                    this.inspectorPhotos = {};
                    document.querySelectorAll('input[type="file"][id^="inspector-file-"]').forEach(el => el.value = '');
                    this.addToast('รีเซ็ตแบบฟอร์มประเมินเรียบร้อยแล้ว', 'info');
                },
                  openInlineActionPlanForm(issue) {
                    if (!issue) return;
                    this.activeActionPlanIssueId = issue.id;
                    this.actionPlanForm = {
                        rootCause: issue.rootCause || '',
                        actionPlan: issue.actionPlan || '',
                        afterPhotos: Array.isArray(issue.afterPhotos) ? [...issue.afterPhotos] : []
                    };
                },

                handleAfterPhotoFileUpload(event) {
                    const input = event?.target;
                    const file = input?.files?.[0];
                    if (!file) return;
                    if (!this.actionPlanForm.afterPhotos) {
                        this.actionPlanForm.afterPhotos = [];
                    }
                    if (this.actionPlanForm.afterPhotos.length >= 3) {
                        this.addToast('แนบรูปได้สูงสุด 3 รูป', 'warning');
                        if (input) input.value = '';
                        return;
                    }
                    const reader = new FileReader();
                    reader.onload = (e) => {
                        this.actionPlanForm.afterPhotos = [
                            ...this.actionPlanForm.afterPhotos,
                            e.target?.result || ''
                        ];
                        this.addToast('เพิ่มรูปหลักฐาน After Photo สำเร็จ', 'success');
                    };
                    reader.readAsDataURL(file);
                    if (input) input.value = '';
                },

                removeAfterPhoto(idx) {
                    this.actionPlanForm.afterPhotos = (this.actionPlanForm.afterPhotos || []).filter((_, i) => i !== idx);
                },

                submitInlineActionPlan(issue) {
                    if (!this.actionPlanForm.rootCause || this.actionPlanForm.rootCause.trim() === '') {
                        this.addToast('กรุณากรอก Root Cause Analysis', 'warning');
                        return;
                    }
                    if (!this.actionPlanForm.actionPlan || this.actionPlanForm.actionPlan.trim().length < 5) {
                        this.addToast('กรุณากรอก Action Plan อย่างน้อย 5 ตัวอักษร', 'warning');
                        return;
                    }
                    if (!this.actionPlanForm.afterPhotos || this.actionPlanForm.afterPhotos.length === 0) {
                        this.addToast('กรุณาแนบรูปถ่ายหลักฐานหลังแก้ไข (After Photo) อย่างน้อย 1 รูป', 'error');
                        return;
                    }

                    issue.rootCause = this.actionPlanForm.rootCause;
issue.actionPlan = this.actionPlanForm.actionPlan;
issue.afterPhotos = [...this.actionPlanForm.afterPhotos];
issue.status = (issue.rejectCount || 0) > 0 ? 'Resubmitted' : 'Pending Verify';
                    if (typeof this.syncParentAuditStatus === 'function') {
                        this.syncParentAuditStatus(issue);
                    }

                    if (this.currentRole === 'admin') {
                        // แอดมินทดสอบ/แก้ไขแทน: บันทึกเฉพาะ lastEditedByAdmin โดยไม่เขียนทับเจ้าของงานของสาขา
                        issue.lastEditedByAdmin = this.currentUser?.name || 'Admin';
                        if (!issue.actionOwnerId) {
                            const branchLoc = (Array.isArray(this.locationList) ? this.locationList : [])
                                .find(loc => String(loc.id) === String(issue.storeCode));
                            if (branchLoc?.managerUserId) {
                                issue.actionOwnerId = branchLoc.managerUserId;
                                const mgrUser = (Array.isArray(this.userList) ? this.userList : [])
                                    .find(u => u.id === branchLoc.managerUserId);
                                issue.actionOwnerName = mgrUser?.name || branchLoc.managerName || issue.actionOwnerName;
                            }
                        }
                    } else {
                        // ผู้ใช้ทั่วไป / ผู้ดูแลสาขา: กำหนดเจ้าของงานเฉพาะตอนยังไม่เคยมีเจ้าของ หรือเป็นของตัวเอง
                        if (!issue.actionOwnerId) {
                            issue.actionOwnerId = this.currentUser?.id ?? null;
                            issue.actionOwnerName = this.currentUser?.name || '';
                        } else if (String(issue.actionOwnerId) === String(this.currentUser?.id)) {
                            issue.actionOwnerName = this.currentUser?.name || issue.actionOwnerName;
                        }
                    }

                   this.activeActionPlanIssueId = null;
        if (typeof this.saveState === 'function') this.saveState();
        this.recordLog('SUBMIT_ACTION_PLAN', 'Issue #' + issue.id, `Submitted action plan (Status: ${issue.status})`);
        this.addToast('ส่ง Action Plan และหลักฐานเรียบร้อยแล้ว! สถานะเปลี่ยนเป็นรอดำเนินการตรวจสอบ', 'success');
                },

                getFilteredAudits() {
            const _ak = `${this.currentRole}|${this.selectedCompanyScope}|${(this.currentUser?.branchIds||[]).join(',')}|${this.auditFilterSearch}|${this.auditFilterStatus}|${this.auditFilterGrade}|${this.auditFilterDate}|${(this.auditList||[]).map(x => `${x.id}:${x.status}:${x.headerStatus||''}:${x.score}:${x.dueDate}`).join(';')}|${(this.issueList||[]).length}`;
            if (this._auditsCacheKey === _ak && Array.isArray(this._auditsCacheVal)) return this._auditsCacheVal;
            const roleLower = String(this.currentRole || '').toLowerCase();
            const canViewAllBranches =
                roleLower === 'admin' ||
                roleLower === 'super_admin' ||
                roleLower === 'verifier' ||
                roleLower === 'manager' ||
                this.currentUser?.permissions?.verify === true ||
                this.currentUser?.permissions?.viewAllBranches === true;

            const branchIds = Array.isArray(this.currentUser?.branchIds)
                ? this.currentUser.branchIds.map(id => String(id).trim())
                : [];
            const hasAllBranchIds =
                branchIds.includes('ALL') ||
                branchIds.includes('*') ||
                branchIds.length === 0;

            const _res = (this.auditList || []).filter(a => {
                if (this.selectedCompanyScope && this.selectedCompanyScope !== 'ALL' && String(a.companyId || '') !== String(this.selectedCompanyScope)) {
                    return false;
                }
                if (!canViewAllBranches && !hasAllBranchIds) {
                    if (!branchIds.includes(String(a.storeCode || '').trim())) {
                        return false;
                    }
                }
                if (this.auditFilterSearch && this.auditFilterSearch.trim() !== '') {
                    const q = this.auditFilterSearch.toLowerCase().trim();
                    const codeMatch = String(a.storeCode || '').toLowerCase().includes(q);
                    const nameMatch = String(a.storeName || '').toLowerCase().includes(q);
                    const idMatch = String(a.id || '').toLowerCase().includes(q);
                    if (!codeMatch && !nameMatch && !idMatch) return false;
                }
                if (this.auditFilterStatus && this.auditFilterStatus !== 'ALL') {
                    const rawFilter = String(this.auditFilterStatus).trim().toLowerCase();
                    const linkedIssues = (this.issueList || []).filter(it =>
                        (it.auditId && String(it.auditId) === String(a.id)) ||
                        (it.assessmentId && String(it.assessmentId) === String(a.id)) ||
                        (!it.auditId && !it.assessmentId && String(it.storeCode || '').trim() === String(a.storeCode || '').trim() &&
                         (!a.companyId || !it.companyId || String(it.companyId) === String(a.companyId)))
                    );

                    const issueRejects = linkedIssues.reduce((sum, it) => sum + Number(it.rejectCount || (['rejected', 'escalated'].includes(String(it.status || '').toLowerCase()) ? 1 : 0)), 0);
                    const rejectCountVal = Math.max(Number(a.rejectedCount ?? a.rejectCount ?? 0), issueRejects);

                    const hasRejectedIssue = linkedIssues.some(it =>
                        Number(it.rejectCount || 0) > 0 || ['rejected', 'escalated'].includes(String(it.status || '').toLowerCase())
                    );
                    const hasApprovedIssue = linkedIssues.length > 0 && linkedIssues.every(it =>
                        ['closed', 'approved', 'resolved', 'verified'].includes(String(it.status || '').toLowerCase())
                    );

                    const allStatusText = [
                        a.headerStatus,
                        a.status,
                        a.auditStatus,
                        a.reviewStatus,
                        a.approvalStatus,
                        a.inspectorStatus,
                        ...linkedIssues.map(it => it.status)
                    ].filter(Boolean).map(v => String(v).trim().toLowerCase());

                    let matchedStatus = false;
                    if (rawFilter === 'reject' || rawFilter === 'rejected') {
                        matchedStatus = rejectCountVal > 0 || hasRejectedIssue || allStatusText.some(s =>
                            ['reject', 'rejected', 'rework', 'return', 'returned', 'escalated'].includes(s)
                        );
                    } else if (rawFilter === 'approve' || rawFilter === 'approved' || rawFilter === 'closed') {
                        matchedStatus = !hasRejectedIssue && (hasApprovedIssue || allStatusText.some(s =>
                            ['approve', 'approved', 'close', 'closed', 'verified', 'pass', 'passed'].includes(s)
                        ));
                    } else {
                        matchedStatus = allStatusText.some(s => s === rawFilter || s.includes(rawFilter));
                    }

                    if (!matchedStatus) return false;
                }
                if (this.auditFilterGrade && this.auditFilterGrade !== 'ALL' && !String(a.grade || '').includes(this.auditFilterGrade)) {
                    return false;
                }
                if (this.auditFilterDate) {
                    const targetDate = String(a.auditDate || a.dueDate || a.createdAt || '');
                    if (!targetDate.startsWith(this.auditFilterDate)) return false;
                }
                return true;
            });
            this._auditsCacheKey = _ak;
            this._auditsCacheVal = _res;
            return _res;
        },

syncParentAuditStatus(issueOrAudit) {
            if (!Array.isArray(this.auditList)) return;

            const targetAuditId = issueOrAudit?.auditId || issueOrAudit?.assessmentId || null;
            const targetStoreCode = String(issueOrAudit?.storeCode || '').trim();
            const targetCompanyId = issueOrAudit?.companyId ? String(issueOrAudit.companyId).trim() : '';

            const parentAudits = this.auditList.filter(a => {
                if (targetAuditId) return String(a.id) === String(targetAuditId);
                const sameStore = String(a.storeCode || '').trim() === targetStoreCode;
                const sameCompany = !targetCompanyId || !a.companyId || String(a.companyId).trim() === targetCompanyId;
                return Boolean(targetStoreCode) && sameStore && sameCompany;
            });

            const allIssues = Array.isArray(this.issueList) ? this.issueList : [];

            parentAudits.forEach(audit => {
                const linked = allIssues.filter(it =>
                    (it.auditId && String(it.auditId) === String(audit.id)) ||
                    (it.assessmentId && String(it.assessmentId) === String(audit.id)) ||
                    (!it.auditId && !it.assessmentId && String(it.storeCode || '').trim() === String(audit.storeCode || '').trim() &&
                     (!audit.companyId || !it.companyId || String(it.companyId).trim() === String(audit.companyId).trim()))
                );

                const activeRejected = linked.some(it => {
                    const st = String(it.status || '').toLowerCase();
                    const isClosedOrApproved = ['closed', 'approved', 'resolved', 'verified', 'resubmitted', 'pending verify', 'action plan submitted'].includes(st);
                    return !isClosedOrApproved && (Number(it.rejectCount || 0) > 0 || ['rejected', 'escalated'].includes(st));
                });

                const totalRejects = linked.reduce((sum, it) => sum + Number(it.rejectCount || 0), 0);
                const allClosed = linked.length > 0 && linked.every(it =>
                    ['closed', 'approved', 'resolved', 'verified'].includes(String(it.status || '').toLowerCase())
                );

                if (activeRejected) {
                    audit.rejectedCount = Math.max(Number(audit.rejectedCount || 0), totalRejects, 1);
                    audit.inspectorStatus = 'Rejected';
                    audit.reviewStatus = 'Rejected';
                    audit.headerStatus = totalRejects >= 3 ? 'Escalated' : 'Rejected';
                    audit.status = totalRejects >= 3 ? 'Escalated' : 'Rejected';
                } else if (allClosed) {
                    audit.rejectedCount = 0;
                    audit.inspectorStatus = 'Approved';
                    audit.reviewStatus = 'Approved';
                    audit.approvalStatus = 'Approved';
                    audit.headerStatus = 'Closed';
                    audit.status = 'Closed';
                } else if (linked.length > 0) {
                    const hasOpen = linked.some(it => String(it.status || '') === 'Open Defect');
                    const hasPending = linked.some(it => ['Pending Verify', 'Action Plan Submitted', 'Resubmitted'].includes(String(it.status || '')));
                    audit.rejectedCount = 0;
                    if (hasOpen) {
                        audit.headerStatus = 'Open Defect';
                        audit.status = 'Open Defect';
                    } else if (hasPending) {
                        audit.headerStatus = 'Pending Verify';
                        audit.status = 'Pending Verify';
                    }
                }
            });

            this.auditList = [...this.auditList];
            if (typeof this.saveState === 'function') this.saveState();
        },

                resetAuditFilters() {
                    this.auditFilterSearch = '';
                    this.auditFilterStatus = 'ALL';
                    this.auditFilterGrade = 'ALL';
                    this.auditFilterDate = '';
                },

                getFilteredIssues() {
                    const _ik = `${this.selectedCompanyScope}|${this.filterIssueCategory}|${this.currentRole}|${this.currentUser?.permissions?.verify}|${(this.currentUser?.branchIds||[]).join(',')}|${this.filterIssueStatus}|${this.filterIssueSeverity}|${this.filterIssueCompany}|${this.filterIssueStore}|${(this.issueList||[]).map(x => `${x.id}:${x.status}:${x.severity}:${x.rejectCount||0}`).join(';')}`;
                    if (this._issuesCacheKey === _ik && Array.isArray(this._issuesCacheVal)) return this._issuesCacheVal;

                    const roleLower = String(this.currentRole || '').toLowerCase();
                    const canViewAllBranches =
                        roleLower === 'admin' ||
                        roleLower === 'super_admin' ||
                        roleLower === 'verifier' ||
                        roleLower === 'manager' ||
                        this.currentUser?.permissions?.verify === true ||
                        this.currentUser?.permissions?.viewAllBranches === true;

                    const branchIds = Array.isArray(this.currentUser?.branchIds)
                        ? this.currentUser.branchIds.map(id => String(id).trim())
                        : [];
                    const hasAllBranchIds =
                        branchIds.includes('ALL') ||
                        branchIds.includes('*') ||
                        branchIds.length === 0;

                    const _res = (this.issueList || []).filter(i => {
                        if (this.selectedCompanyScope && this.selectedCompanyScope !== 'ALL' && String(i.companyId || '') !== String(this.selectedCompanyScope)) return false;
                        if (!canViewAllBranches && !hasAllBranchIds) {
                            if (!branchIds.includes(String(i.storeCode || '').trim())) return false;
                        }
                        if (this.filterIssueStatus !== 'ALL' && String(i.status || '') !== String(this.filterIssueStatus)) return false;
                        if (this.filterIssueSeverity !== 'ALL' && String(i.severity || '') !== String(this.filterIssueSeverity)) return false;
                        if (this.filterIssueCompany !== 'ALL' && String(i.companyId || '') !== String(this.filterIssueCompany)) return false;
                        if (this.filterIssueStore !== 'ALL' && String(i.storeCode || '').trim() !== String(this.filterIssueStore).trim()) return false;
                        if (this.filterIssueCategory !== 'ALL' && String(i.category || '').trim() !== String(this.filterIssueCategory).trim()) return false;
                        return true;
                    });
                    this._issuesCacheKey = _ik;
                    this._issuesCacheVal = _res;
                    return _res;
                },

                getFilteredTemplates() {
                    return this.formTemplateHeaders.filter(t => {
                        if (this.selectedCompanyScope !== 'ALL' && t.companyId !== this.selectedCompanyScope) return false;
                        return true;
                    });
                },

        submitAuditForStore(payload = {}) {
                    if (!Array.isArray(this.auditList)) this.auditList = [];
                    const rawLocations = Array.isArray(this.locationList) ? this.locationList : [];

                    const storeCode = String(
                        payload.storeCode ||
                        this.selectedStoreCode ||
                        this.currentStoreCode ||
                        this.activeStoreCode ||
                        ''
                    ).trim();

                    if (!storeCode || storeCode === 'ALL') return null;

                    const matchedLoc = rawLocations.find(
                        loc => String(loc.id || loc.storeCode || loc.code || '').trim() === storeCode
                    );

                    const companyId = String(
                        payload.companyId ||
                        matchedLoc?.companyId ||
                        (this.selectedCompanyScope && this.selectedCompanyScope !== 'ALL' ? this.selectedCompanyScope : 'COMP_01')
                    ).trim();

                    const storeName = String(
                        payload.storeName ||
                        matchedLoc?.name ||
                        matchedLoc?.storeName ||
                        `Store ${storeCode}`
                    ).trim();

                    const auditId = payload.id || Date.now();
                    const existingIndex = this.auditList.findIndex(
                        item => String(item.id) === String(auditId)
                    );

                    const storeIssues = Array.isArray(this.issueList)
                        ? this.issueList.filter(iss => String(iss.storeCode || '').trim() === storeCode)
                        : [];
                    const findingsCount = typeof payload.findingsCount === 'number'
                        ? payload.findingsCount
                        : storeIssues.length;

                    const computedScore = typeof payload.score === 'number'
                        ? payload.score
                        : Math.max(0, 100 - (findingsCount * 10));

                    const computedGrade = payload.grade || (
                        computedScore >= 90
                            ? 'Grade A (ผ่านเกณฑ์ดีเยี่ยม)'
                            : computedScore >= 80
                                ? 'Grade B (ดี)'
                                : computedScore >= 70
                                    ? 'Grade C (ผ่าน)'
                                    : 'Grade F (ไม่ผ่านเกณฑ์)'
                    );

                    const pendingVerifyCount = storeIssues.filter(iss =>
                        iss.status === 'Pending Verify' ||
                        iss.status === 'Action Plan Submitted' ||
                        iss.status === 'Resubmitted'
                    ).length;

                    const resolvedStatus = payload.status || (
                        pendingVerifyCount > 0
                            ? 'Pending Verify'
                            : (findingsCount > 0 ? 'Open Defect' : 'Submitted')
                    );

                    const record = {
                        ...(existingIndex >= 0 ? this.auditList[existingIndex] : {}),
                        id: auditId,
items: Array.isArray(payload.items)
                            ? payload.items
                            : (existingIndex >= 0 && Array.isArray(this.auditList[existingIndex].items)
                                ? this.auditList[existingIndex].items
                                : []),
                        companyId: companyId,
                        storeCode: storeCode,
                        storeName: storeName,
                        inspectorStatus: payload.inspectorStatus || 'Submitted',
                        status: resolvedStatus,
                        score: computedScore,
                        grade: computedGrade,
                        findingsCount: findingsCount,
                        auditDate: payload.auditDate || new Date().toISOString().substring(0, 10),
                        dueDate: payload.dueDate || new Date().toISOString().replace('T', ' ').substring(0, 16)
                    };

                    if (existingIndex >= 0) {
                        this.auditList[existingIndex] = record;
                    } else {
                        this.auditList.unshift(record);
                    }

                    if (typeof this.saveState === 'function') this.saveState();
                    // ปิดการเด้งอัตโนมัติไปหน้า Assessments & Reviews ตอนประเมินเสร็จ
                    // this.activeTab = 'audits';
                    return record;
                },

                // === [START] UNIVERSAL SEARCH ENGINE LAYER V2.79 ===
                buildSearchIndexText(fields = []) {
                    return fields
                        .map(val => (val ?? '').toString().toLowerCase().trim())
                        .filter(Boolean)
                        .join(' ');
                },

                async searchRecords(rawQuery = '', options = {}) {
                    const query = (rawQuery ?? '').toString().toLowerCase().trim();
                    const scope = options.companyScope ?? this.selectedCompanyScope ?? 'ALL';
                    const limit = options.limit ?? 30;

                    if (!query) {
                        return { audits: [], issues: [], branches: [], users: [], templates: [], totalHits: 0 };
                    }

                    const keywords = query.split(/\s+/).filter(Boolean);
                    const matchAllKeywords = (indexText) => keywords.every(kw => indexText.includes(kw));

                    const audits = (this.auditList ?? []).filter(a => {
                        if (scope !== 'ALL' && a?.companyId !== scope) return false;
                        const idx = this.buildSearchIndexText([
                            '#' + (a?.id ?? ''), a?.storeCode, a?.storeName, a?.status, a?.grade, a?.dueDate
                        ]);
                        return matchAllKeywords(idx);
                    }).slice(0, limit);

                    const issues = (this.issueList ?? []).filter(i => {
                        if (scope !== 'ALL' && i?.companyId !== scope) return false;
                        const idx = this.buildSearchIndexText([
                            '#' + (i?.id ?? ''), i?.storeCode, this.getStoreName?.(i?.storeCode),
                            i?.category, i?.title, i?.severity, i?.status,
                            i?.inspectorRemark, i?.subRemark, i?.rootCause, i?.actionPlan
                        ]);
                        return matchAllKeywords(idx);
                    }).slice(0, limit);

                    const branches = (this.locationList ?? []).filter(l => {
                        if (scope !== 'ALL' && l?.companyId !== scope) return false;
                        const idx = this.buildSearchIndexText([
                            l?.id, l?.name, l?.zone, l?.province, l?.address
                        ]);
                        return matchAllKeywords(idx);
                    }).slice(0, limit);

                    const users = (this.currentRole === 'admin' ? (this.userList ?? []) : []).filter(u => {
                        if (scope !== 'ALL' && u?.companyScope !== 'ALL' && u?.companyScope !== scope) return false;
                        const idx = this.buildSearchIndexText([
                            u?.name, u?.role, u?.companyScope, ...(u?.branchIds ?? [])
                        ]);
                        return matchAllKeywords(idx);
                    }).slice(0, limit);

                    const templates = (this.formTemplateHeaders ?? []).filter(t => {
                        if (scope !== 'ALL' && t?.companyId !== scope) return false;
                        const idx = this.buildSearchIndexText([
                            t?.id, t?.name, t?.title, t?.evaluationType, t?.category
                        ]);
                        return matchAllKeywords(idx);
                    }).slice(0, limit);

                    const totalHits = audits.length + issues.length + branches.length + users.length + templates.length;
                    return { audits, issues, branches, users, templates, totalHits };
                },
                // === [END] UNIVERSAL SEARCH ENGINE LAYER V2.79 ===

                // === [START] SEARCH HIGHLIGHT & NAVIGATION ENGINE V2.80 ===
                searchEngineResults: { audits: [], issues: [], branches: [], users: [], templates: [], totalHits: 0 },
                isSearchingEngine: false,

                async runUniversalSearch(queryText) {
                    this.globalSearchQuery = queryText;
                    this.isSearchingEngine = true;
                    try {
                        this.searchEngineResults = await this.searchRecords(queryText);
                    } finally {
                        this.isSearchingEngine = false;
                    }
                },

                highlightSearchMatch(text, rawQuery) {
                    const safeText = (text ?? '').toString()
                        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
                    const query = (rawQuery ?? '').toString().trim();
                    if (!query) return safeText;

                    const keywords = query.split(/\s+/).filter(Boolean)
                        .map(k => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
                    if (keywords.length === 0) return safeText;

                    const regex = new RegExp(`(${keywords.join('|')})`, 'gi');
                    return safeText.replace(regex, '<mark class="bg-amber-200 text-slate-900 font-bold px-0.5 rounded">$1</mark>');
                },

                jumpToSearchResult(type, item) {
                    this.closeGlobalSearchModal?.();
                    if (type === 'audit') {
                        this.activeTab = 'audits';
                        this.auditFilterSearch = item?.storeCode ?? '';
                    } else if (type === 'issue') {
                        this.activeTab = 'issues';
                        this.filterIssueStore = item?.storeCode ?? 'ALL';
                    } else if (type === 'branch') {
                        this.activeTab = 'locations';
                        // 1. ใส่รหัสโรงงาน/สาขาลงช่องค้นหาของหน้า Locations (ถ้ามีตัวแปรค้นหา)
                        if ('locationSearchQuery' in this) this.locationSearchQuery = item?.id ?? item?.name ?? '';
                        if ('branchFilterSearch' in this) this.branchFilterSearch = item?.id ?? item?.name ?? '';
                        // 2. เลื่อนหน้าจอและกระพริบกรอบชี้เป้าที่รายการนั้นทันที
                        this.$nextTick(() => {
                            const targetId = item?.id ?? '';
                            const targetName = item?.name ?? '';
                            const cards = Array.from(document.querySelectorAll('main div, main tr, main li'));
                            const matchEl = cards.find(el =>
                                (targetId && el.textContent.includes(targetId) && el.offsetHeight > 40 && el.offsetHeight < 400) ||
                                (targetName && el.textContent.includes(targetName) && el.offsetHeight > 40 && el.offsetHeight < 400)
                            );
                            if (matchEl) {
                                matchEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
                                matchEl.classList.add('ring-4', 'ring-amber-400', 'bg-amber-50', 'transition-all');
                                setTimeout(() => {
                                    matchEl.classList.remove('ring-4', 'ring-amber-400', 'bg-amber-50');
                                }, 2500);
                            }
                        });
                    } else if (type === 'user') {
                        this.activeTab = 'users';
                        this.userSearchQuery = item?.name ?? '';
                    } else if (type === 'template') {
                        this.activeTab = 'templates';
                    }
                    this.addToast?.(`เปิดรายการ "${item?.name ?? item?.id ?? 'ที่ค้นหา'}" เรียบร้อย`, 'info');
                }
                // === [END] SEARCH HIGHLIGHT & NAVIGATION ENGINE V2.80 ===
            };
        }

        window.uwpSetChecklistOrientation = function(orientation) {
    const mode = orientation === 'landscape' ? 'landscape' : 'portrait';
    document.body.dataset.checklistOrientation = mode;
    document.body.classList.remove('uwp-print-portrait', 'uwp-print-landscape');
    document.body.classList.add('uwp-print-' + mode);

    let dynPageStyle = document.getElementById('uwp-dynamic-page-orientation');
    if (!dynPageStyle) {
        dynPageStyle = document.createElement('style');
        dynPageStyle.id = 'uwp-dynamic-page-orientation';
        document.head.appendChild(dynPageStyle);
    }
    dynPageStyle.textContent = `@page { size: A4 ${mode}; margin: 10mm; }`;
};

window.uwpPrintChecklist = function() {
    const orientSelect = document.querySelector('select[onchange*="uwpSetChecklistOrientation"]');
    const mode = orientSelect
        ? (orientSelect.value === 'landscape' ? 'landscape' : 'portrait')
        : (document.body.dataset.checklistOrientation || (document.body.classList.contains('uwp-print-landscape') ? 'landscape' : 'portrait'));

    window.uwpSetChecklistOrientation(mode);
    document.body.classList.add('uwp-printing-checklist');

    const hiddenBoxes = [];
    const shownChecklistBoxes = [];
    const unlockedNodes = [];

    document.querySelectorAll('[x-show*="inspectionSubmitted"]:not([x-show="!inspectionSubmitted"]), .bg-emerald-50.border-emerald-200').forEach((el) => {
        hiddenBoxes.push({ el, prevDisplay: el.style.display });
        el.style.setProperty('display', 'none', 'important');
    });

    document.querySelectorAll('[x-show="!inspectionSubmitted"]').forEach((el) => {
        if (el.classList.contains('no-print')) return;
        shownChecklistBoxes.push({ el, prevDisplay: el.style.display });
        el.style.setProperty('display', 'block', 'important');

        let cur = el;
        let depth = 0;
        while (cur && cur !== document.documentElement && depth < 12) {
            unlockedNodes.push({
                el: cur,
                prevHeight: cur.style.height,
                prevMaxHeight: cur.style.maxHeight,
                prevOverflow: cur.style.overflow,
                prevOverflowY: cur.style.overflowY,
                prevBreakInside: cur.style.breakInside
            });
            cur.style.setProperty('height', 'auto', 'important');
            cur.style.setProperty('max-height', 'none', 'important');
            cur.style.setProperty('overflow', 'visible', 'important');
            cur.style.setProperty('overflow-y', 'visible', 'important');
            cur.style.setProperty('break-inside', 'auto', 'important');
            cur = cur.parentElement;
            depth++;
        }
    });

    let restored = false;
    const restoreAfterPrint = () => {
        if (restored) return;
        restored = true;

        hiddenBoxes.forEach((item) => {
            if (item.prevDisplay) item.el.style.display = item.prevDisplay;
            else item.el.style.removeProperty('display');
        });
        shownChecklistBoxes.forEach((item) => {
            if (item.prevDisplay) item.el.style.display = item.prevDisplay;
            else item.el.style.removeProperty('display');
        });
        unlockedNodes.forEach((item) => {
            if (item.prevHeight) item.el.style.height = item.prevHeight;
            else item.el.style.removeProperty('height');
            if (item.prevMaxHeight) item.el.style.maxHeight = item.prevMaxHeight;
            else item.el.style.removeProperty('max-height');
            if (item.prevOverflow) item.el.style.overflow = item.prevOverflow;
            else item.el.style.removeProperty('overflow');
            if (item.prevOverflowY) item.el.style.overflowY = item.prevOverflowY;
            else item.el.style.removeProperty('overflow-y');
            if (item.prevBreakInside) item.el.style.breakInside = item.prevBreakInside;
            else item.el.style.removeProperty('break-inside');
        });
        document.body.classList.remove('uwp-printing-checklist');
    };

    window.addEventListener('afterprint', restoreAfterPrint, { once: true });
    setTimeout(() => {
        window.print();
        setTimeout(restoreAfterPrint, 500);
    }, 120);
};

       window.uwpSetReportOrientation = function(orientation) {
    const mode = orientation === 'landscape' ? 'landscape' : 'portrait';
    document.body.classList.remove('uwp-print-portrait', 'uwp-print-landscape');
    document.body.classList.add('uwp-print-' + mode);

    let dynPageStyle = document.getElementById('uwp-dynamic-page-orientation');
    if (!dynPageStyle) {
        dynPageStyle = document.createElement('style');
        dynPageStyle.id = 'uwp-dynamic-page-orientation';
        document.head.appendChild(dynPageStyle);
    }
    dynPageStyle.textContent = `@page { size: A4 ${mode}; margin: 10mm; }`;
};

window.uwpPrintExportReport = function() {
    const oldLayer = document.getElementById('uwp-export-print-layer');
    if (oldLayer) oldLayer.remove();
    const oldStyle = document.getElementById('uwp-export-print-style');
    if (oldStyle) oldStyle.remove();

    const esc = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const rootEl = document.querySelector('[x-data]');
    const appData = (rootEl && window.Alpine && typeof Alpine.$data === 'function')
        ? Alpine.$data(rootEl)
        : null;

    const rows = (appData && typeof appData.getReportFilteredIssues === 'function')
        ? appData.getReportFilteredIssues()
        : [];

    const storeLabel = (issue) => {
        if (appData && typeof appData.getStoreName === 'function') {
            return `${issue.storeCode || ''} - ${appData.getStoreName(issue.storeCode)}`;
        }
        return issue.storeCode || '-';
    };

    const rowsHtml = rows.map((issue) => `
        <tr>
            <td>#${esc(issue.id)}</td>
            <td>${esc(storeLabel(issue))}</td>
            <td><strong>${esc(issue.category)}</strong><br>${esc(issue.title)}</td>
            <td>${esc(issue.severity)}</td>
            <td>แจ้ง: ${esc(issue.createdTime || '-')}<br>กำหนด: ${esc(issue.dueDate || issue.targetDate || '-')}</td>
            <td>${esc(issue.rootCause || '-')}</td>
            <td>${esc(issue.actionPlan || '-')}</td>
            <td>${esc(issue.status)}</td>
        </tr>
    `).join('');

    const style = document.createElement('style');
    style.id = 'uwp-export-print-style';
    style.textContent = `
        @media print {
            body > *:not(#uwp-export-print-layer) {
                display: none !important;
            }
            #uwp-export-print-layer {
                display: block !important;
                position: static !important;
                width: 100% !important;
                background: #ffffff !important;
                color: #0f172a !important;
            }
            #uwp-export-print-layer h4 {
                font-size: 13px !important;
                font-weight: 700 !important;
                margin: 0 0 8px 0 !important;
            }
            #uwp-export-print-layer table {
                width: 100% !important;
                border-collapse: collapse !important;
                font-size: 9.5px !important;
            }
            #uwp-export-print-layer th,
            #uwp-export-print-layer td {
                border: 1px solid #cbd5e1 !important;
                padding: 5px 6px !important;
                text-align: left !important;
                vertical-align: top !important;
                word-break: break-word !important;
            }
            #uwp-export-print-layer thead th {
                background: #f1f5f9 !important;
                font-weight: 700 !important;
            }
        }
    `;

    const layer = document.createElement('div');
    layer.id = 'uwp-export-print-layer';
    layer.style.display = 'none';
    layer.innerHTML = `
        <h4>📊 ตัวอย่างรายงานสรุปประจำรอบ (Real-time Filtered Preview - ${rows.length} รายการ)</h4>
        <table>
            <thead>
                <tr>
                    <th>Issue ID</th>
                    <th>Branch / Location</th>
                    <th>Category & Title</th>
                    <th>Severity</th>
                    <th>วันที่แจ้ง / SLA Due Date</th>
                    <th>Root Cause</th>
                    <th>Action Plan</th>
                    <th>Status</th>
                </tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
        </table>
    `;

    document.head.appendChild(style);
    document.body.appendChild(layer);

    let cleaned = false;
    const cleanup = () => {
        if (cleaned) return;
        cleaned = true;
        const s = document.getElementById('uwp-export-print-style');
        if (s) s.remove();
        const l = document.getElementById('uwp-export-print-layer');
        if (l) l.remove();
        window.removeEventListener('afterprint', cleanup);
    };

    window.addEventListener('afterprint', cleanup, { once: true });
    setTimeout(() => {
        window.print();
        setTimeout(cleanup, 600);
    }, 100);
};



// ==================== UWP RELEASE WIDGET ====================
(function () {

  // ข้อมูล Release Notes ครบทุกเวอร์ชัน ตั้งแต่ Phototype V1 จนถึงอัปเดตล่าสุด (เรียงจากใหม่ไปเก่า)
  const RELEASE_NOTES_DATA = [
    {
      version: 'V3.00.1 (Build 48)',
      builds: 'Hotfix: Grouped Navbar Dropdown (Issues & Investigation) & Zero-Overlap Alignment',
      date: '7 ธันวาคม 2026 (Latest)',
      scope: 'Navbar Layout, Dropdown Grouping & Non-Clipped Menu',
      added: [],
      fixed: [
        'รวมแท็บ Action & Issue Tracker และ ใบสอบสวน (Investigation) เป็น Dropdown เดียว (ติดตาม & สอบสวน) แก้ปัญหาแถบเมนูซ้อนทับหรือโดนตัดขอบกับเมนูฝั่งขวา'
      ],
      improved: [
        'ใช้ Fixed Anchor Dropdown ป้องกันเมนูดรอปดาวน์โดนตัดขอบในแถบ Scroll และจัดระยะปุ่มฝั่งขวา (🎯, ⚙️ ตั้งค่าระบบ, 🔔, ⬆️) ให้รองรับทุกขนาดหน้าจอและ Dark Mode'
      ]
    },
    {
      version: 'V3.00 (Build 47)',
      builds: 'Major Milestone: Investigation Module (5-Why RCA & A4 Print) + Full Activity Audit Trail',
      date: '6 ธันวาคม 2026',
      scope: 'Confidential Investigation Module, 5-Why RCA & Complete Activity Logging',
      added: [
        'เพิ่มแท็บ 🔍 Investigation (ซ่อนจาก Auditee อัตโนมัติ, คุมสิทธิ์ใน Role Matrix) รองรับการเปิดใบสอบสวนจากเคสใน TAB 4 หรือสร้างเคสใหม่, 5-Why RCA, มูลค่าความเสียหาย, Timeline หลักฐาน, มาตรการ CAPA, แจ้งเตือน 🔔 และพิมพ์ใบสอบสวน A4',
        'เพิ่มบันทึก Activity Log ในจุดที่ขาดอยู่ครบถ้วน (SUBMIT_INSPECTION, CREATE_BRANCH, EDIT_BRANCH, TOGGLE_ROLE_TAB, PRINT_DASHBOARD_SUMMARY และเหตุการณ์ Investigation)'
      ],
      fixed: [],
      improved: []
    },
    {
      version: 'V2.95 (Build 46)',
      builds: 'Fix Dark Mode Contrast on Language Tone Switcher',
      date: '6 ธันวาคม 2026 (Latest)',
      scope: 'Dark Mode UI Contrast Fix',
      added: [],
      fixed: [
        'ปรับสีพื้นหลังกล่องสลับระดับภาษา (.uwp-tone-switch) และปุ่มที่ไม่ได้เลือกในเมนู 🎯 ให้คมชัดอ่านง่ายใน Dark Mode'
      ],
      improved: []
    },
    {
      version: 'V2.94 (Build 45)',
      builds: 'Dual Language Tone Switch (ทั่วไป ↔ ทางการ/สากล) & Centralized Terminology Engine',
      date: '6 ธันวาคม 2026 (Latest)',
      scope: 'Formal Enterprise Terminology, Tone Switch & Role Title Localization',
      added: [
        'เพิ่มสวิตช์สลับระดับภาษา (💬 ทั่วไป ↔ 🏛️ ทางการ / สากล) ภายในเมนู 🎯 เลือกโหมดคำศัพท์',
        'เพิ่มพจนานุกรมคำศัพท์ทางการ TH/EN (รอบระยะเวลาการรายงาน, รายการรอดำเนินการ, Executive Summary, เกณฑ์การประเมินระดับคะแนน) และชื่อ Role แบบทางการทั้ง 4 สายงาน'
      ],
      fixed: [],
      improved: []
    },
    {
      version: 'V2.93 (Build 44)',
      builds: 'Clarify Grade F Range (0–49%) & Sync TAB 4 Drill-down Filter Counter',
      date: '6 ธันวาคม 2026 (Latest)',
      scope: 'Grade F Label Clarity & Filter Counter Sync',
      added: [],
      fixed: [
        'อัปเดต getActiveIssueFilterCount() ให้นับรวมตัวกรองหมวดหมู่จากการคลิกกราฟ Drill-down ใน TAB 4'
      ],
      improved: [
        'ปรับป้ายช่วงคะแนนเกรด F ใน TAB 2 และ TAB 3 เป็น 0% – 49% (< 50%) เพื่อความชัดเจน'
      ]
    },
    {
      version: 'V2.92 (Build 43)',
      builds: '5-Tier Grade Scale Legend in TAB 3 & Grade Guide Popover in TAB 2',
      date: '6 ธันวาคม 2026 (Latest)',
      scope: 'Scoring Transparency & Grade Reference UI',
      added: [
        'เพิ่มแถบบอกเกณฑ์ตัดเกรด 5 ระดับ (A ≥ 90%, B 80–89%, C 70–79%, D 50–69%, F < 50%) ในแถบคะแนนเรียลไทม์ TAB 3',
        'เพิ่มปุ่ม ℹ️ เกณฑ์เกรด (A–F) ในหน้า Workflow Reviews (TAB 2) สำหรับเปิดดูช่วงคะแนนได้ทันที'
      ],
      fixed: [],
      improved: []
    },
    {
      version: 'V2.91 (Build 42)',
      builds: '1-Page Executive Dashboard Print, Branch Filter, Drill-down & Dark Mode Polish',
      date: '6 ธันวาคม 2026 (Latest)',
      scope: 'Executive Dashboard Export, Branch Filtering, Chart Drill-down & Dark Mode Fix',
      added: [
        'เพิ่มปุ่ม พิมพ์สรุป Dashboard (1 หน้า A4) ดึง KPI, ภาพกราฟจริง, Top 3 สาขา, Top 5 หมวดหมู่ Defect และตารางแนวโน้ม Q1–Q4 สำหรับเข้าประชุมผู้บริหาร',
        'เพิ่มตัวกรองเจาะรายสาขาบน Dashboard, แถบสรุป KPI ตามตัวกรอง และคลิกกราฟเพื่อ Drill-down ไปยัง TAB 4'
      ],
      fixed: [
        'เพิ่มกฎ Dark Mode สำหรับการ์ด bg-cyan-50/70 ใน Release Notes และปุ่มตั้งค่าระบบขณะ Active ให้อ่านง่ายคมชัด',
        'ลบเศษตัวแปร issue?.storeCode ใน submitInspectionAssessment()'
      ],
      improved: []
    },
    {
      version: 'V2.90 (Build 41)',
      builds: 'Dynamic Role Labels by Industry Preset, Viewer Read-Only Role & Clean Checklist Print',
      date: '6 ธันวาคม 2026 (Latest)',
      scope: 'RBAC Viewer Role, Preset-Aware Role Terminology & Print Polish',
      added: [
        'เพิ่มบทบาท Viewer / Executive (Read-Only) สำหรับดู Dashboard และ Reports/Export อย่างเดียว พร้อมผู้ใช้ทดสอบในระบบ',
        'เพิ่ม getRoleLabel(role, withBaseHint) ปรับชื่อ Role ทั้ง 5 บทบาทตาม 4 โหมดคำศัพท์สายงาน (Universal, Audit & Retail, Factory & ช่าง, HR & Talent) พร้อมวงเล็บสิทธิ์หลักในหน้าตั้งค่า TAB 7'
      ],
      fixed: [],
      improved: [
        'ซ่อนป้าย * Required เฉพาะตอนพิมพ์กระดาษเช็กลิสต์ (print:hidden) เพื่อความสะอาดตา'
      ]
    },
    {
      version: 'V2.89 (Build 40)',
      builds: 'Check-Sword Shield SVG Logo, Dynamic Current Year & Compact A4 Checklist Print',
      date: '5 ธันวาคม 2026 (Latest)',
      scope: 'Brand Identity SVG Logo, Dynamic Year Engine & Print Layout Optimization',
      added: [
        'เพิ่มโลโก้ SVG Check-Sword Shield ประจำระบบบน Header, แถบย่อ Nav, Browser Favicon, หัวกระดาษ Print พร้อมไฟล์ภาพโลโก้ทั้ง 3 แบบในโฟลเดอร์ assets/',
        'เพิ่มช่องจดหมายเหตุหน้างาน และกล่องสรุปผล + ช่องเซ็นชื่อผู้ตรวจ/ผู้รับการตรวจ (Sign-off Footer) ท้ายแบบฟอร์มพิมพ์เช็กลิสต์'
      ],
      fixed: [],
      improved: [
        'ปรับ getAvailablePeriodYears() ให้สร้างช่วง ปีปัจจุบัน - 1 ถึง ปีปัจจุบัน + 1 อัตโนมัติจาก new Date().getFullYear() และตั้งปี/เดือน/ไตรมาสเริ่มต้นตามวันปัจจุบัน',
        'บีบระยะห่างและตัดชื่อหมวดหมู่ 1 บรรทัดตอนพิมพ์แบบฟอร์มเช็กลิสต์ให้ประหยัดกระดาษและจบหน้าได้พอดีขึ้น'
      ]
    },
    {
      version: 'V2.88 (Build 39)',
      builds: 'Fix Chart Pass/Fail Counting for Scorecard/Hybrid & Add 5-Tier Grade D (50–69%)',
      date: '5 ธันวาคม 2026 (Latest)',
      scope: 'Scoring Grade Alignment & Chart Pass/Fail Accuracy',
      added: [
        'เพิ่มระดับ Grade D (ผ่านเกณฑ์ขั้นต่ำ) ช่วง 50%–69% ในการคำนวณเกรดรวม บันทึกผลประเมิน ตัวกรอง TAB 2 และป้ายสีเกรด TAB 2 / TAB 3'
      ],
      fixed: [
        'นำ isDeducted ออกจากเงื่อนไขนับ Fail ใน initCharts() และ getCategoryHierarchyStats() ทำให้ข้อที่กรอกคะแนนผ่านเกณฑ์ขั้นต่ำแต่ไม่เต็ม (Scorecard/Hybrid เช่น 13/20) ถูกนับเป็น Pass ถูกต้อง'
      ],
      improved: []
    },
    {
      version: 'V2.87 (Build 38)',
      builds: 'Remove Demo Fallback Charts & Auto-Refresh All Charts on Scope Switch',
      date: '4 ธันวาคม 2026 (Latest)',
      scope: 'Dashboard Chart Accuracy & Scope Reactivity',
      added: [],
      fixed: [
        'ถอดข้อมูลจำลองสำรอง (ความสะอาด, ป้ายราคา, คลังสินค้า) ออกจากกราฟใหญ่บน Dashboard เพื่อไม่ให้แสดงข้อมูลหลอกตาเมื่อบริษัทหรือช่วงเวลามี 0 รายการ'
      ],
      improved: [
        'รีเฟรชกราฟหลัก, กราฟ L1/L2 และกราฟแนวโน้มรายเดือน/ไตรมาสอัตโนมัติทันทีเมื่อสลับบริษัทหรือเปลี่ยนแปลงข้อมูล Issue'
      ]
    },
    {
      version: 'V2.86 (Build 37)',
      builds: 'Monthly / Q1–Q4 / Yearly Analytics, Fix Double-Counted F & CSS Deduplication',
      date: '4 ธันวาคม 2026 (Latest)',
      scope: 'Period Analytics (Monthly/Q1–Q4/Yearly), Chart Accuracy & CSS Cleanup',
      added: [
        'เพิ่มแถบกรองช่วงเวลา (ทั้งหมด / รายเดือน / รายไตรมาส Q1–Q4 / รายปี) และแผงแนวโน้มแบบพับเปิด-ปิดได้ใน Dashboard พร้อมปุ่มลัดช่วงเวลาใน TAB 9'
      ],
      fixed: [
        'แก้ initCharts() ไม่ให้นับ Fail ซ้ำระหว่าง audit.items กับ issueList (แก้ F เบิ้ล 2 เท่า) และปรับโหมด เฉพาะ Defect ให้แสดงเฉพาะ Defect ชัดเจน',
        'ยุบรวมบล็อก body.uwp-printing-checklist, body.uwp-printing-release-notes และ .uwp-header-bar ที่ซ้ำซ้อนใน styles.css (CSS-01/02/03)'
      ],
      improved: []
    },
    {
      version: 'V2.85 (Build 36)',
      builds: 'Fix Alpine <template x-if> Release Widget Leak & Chart.js ctx.save Null Error',
      date: '4 ธันวาคม 2026 (Latest)',
      scope: 'Release Widget HTML Escaping & Chart.js Lifecycle Hardening',
      added: [],
      fixed: [
        'เข้ารหัส HTML (&lt; / &gt;) ใน initReleaseWidget() ป้องกัน <template x-if> ในประวัติเวอร์ชันรั่วเข้าสู่ DOM ของ Alpine',
        'สั่ง stop() ก่อน destroy() ทุกกราฟ ตรวจ canvas.isConnected และปิด Animation บนกราฟ L1/L2 แก้อาการกราฟหายและ ctx.save null error'
      ],
      improved: []
    },
    {
      version: 'V2.84 (Build 35)',
      builds: 'Zero-Flicker Frosted Sticky Nav, Dark Mode Bell Contrast & Rock-Solid L1/L2 Charts',
      date: '4 ธันวาคม 2026',
      scope: 'Sticky Nav Architecture, Frosted Glass UI & Dark Mode Notification Bell',
      added: [
        'เพิ่มแถบย่อบน Sticky Nav พร้อมปุ่ม 🔔 กระดิ่ง และ ⬆️ กลับด้านบนสุดอัตโนมัติเมื่อเลื่อนหน้าจอลง'
      ],
      fixed: [
        'ย้าย openNotiMenu ไป root state และแยกให้ <header> เลื่อนตามปกติ ให้ <nav> เกาะ sticky top-0 ตัวเดียวผ่าน IntersectionObserver แก้อาการกระพริบขาด 100%',
        'ปรับสีตัวอักษรและเส้นคั่นในเมนู 🔔 งานค้างของคุณ ในโหมดมืดให้อ่านง่ายคมชัด'
      ],
      improved: [
        'ตกแต่ง Header และ Nav ด้วย Frosted Glass (backdrop-blur-md), เงาซ้อนมีมิติ และปุ่ม Active Tab แบบ 3D Glow'
      ]
    },
    {
      version: 'V2.83 (Build 34)',
      builds: 'Compact Sticky Nav, L1/L2 % & Pass/Fail Charts, Collapsible Filters & Pagination',
      date: '4 ธันวาคม 2026',
      scope: 'Navigation Shortcuts, Category Analytics & Table Performance',
      added: [
        'เพิ่มคีย์ลัด Alt+1–Alt+6 สลับแท็บหลัก และสวิตช์สลับโหมดกราฟ L1/L2 (สัดส่วนข้อผิด ↔ เทียบ Pass/Fail)'
      ],
      fixed: [
        'ตัดทอนชื่อหมวดย่อยที่ยาวเกินไปบนแกน Y ของกราฟ L2 ไม่ให้ล้นขอบซ้าย พร้อมแสดงชื่อเต็มใน Tooltip'
      ],
      improved: [
        'พับเก็บแผงตัวกรอง (TAB 2, 4, 7) เป็นค่าเริ่มต้น และแบ่งหน้าตารางละ 20 รายการ (TAB 2, 4, 8)'
      ]
    },
    {
      version: 'V2.82 (Build 33)',
      builds: 'In-App Notification Bell, User Branch Search, L1/L2 Category Charts & 2-Way Directory',
      date: '4 ธันวาคม 2026 (Latest)',
      scope: 'Notification Bell, Branch Search in User Modal, L1/L2 Charts & 2-Way User-Branch Lookup',
      added: [
        'เพิ่มกระดิ่งแจ้งเตือนงานค้างราย User บน Header (🔔) คำนวณตามสิทธิ์และสาขาที่ดูแล คลิกเพื่อกระโดดไปเคสนั้นได้ทันที',
        'เพิ่มช่องค้นหาสาขา, ปุ่มเลือกทั้งหมดที่กรอง และตัวกรองเฉพาะสาขาที่เลือกใน Modal แก้ไข/สร้าง User',
        'เพิ่มแผงสรุปและกราฟหมวดหลัก (L1) + หมวดย่อย (L2) แบบ Lazy-mount เปิด–ปิดได้บน Dashboard (รวมหมวดที่พิมพ์เอง)'
      ],
      fixed: [],
      improved: [
        'พับเก็บ Company Master Management ใน TAB 6 เป็นค่าเริ่มต้น เพื่อดันตารางสาขาขึ้นมาด้านบน',
        'รองรับการค้นหาผู้ดูแล–สาขา 2 ทิศทาง: แสดงผู้มีสิทธิ์ดูแลใน TAB 6, ค้นหา User ด้วยรหัส/ชื่อสาขาใน TAB 7 และแสดงสาขาที่ดูแลใต้ชื่อ User ใน Global Search'
      ]
    },
    {
      version: 'V2.82 (Build 32)',
      builds: 'Real-World 4-Tier SLA Scale (8h/24h/3d/7d), Search Preset Labels & Dark Metric Contrast',
      date: '4 ธันวาคม 2026 (Latest)',
      scope: 'SLA Severity Scale, Global Search Terminology & Dark Mode Metrics',
      added: [
        'ปรับสเกล SLA 4 ระดับใหม่ให้ตรงหน้างานจริง: CRITICAL (8 ชม.), HIGH (24 ชม.), MEDIUM (3 วัน / 72 ชม.), LOW (7 วัน / 168 ชม.) ครบทั้ง Dropdown, สูตรคำนวณ และป้ายแสดงผล'
      ],
      fixed: [
        'ผูกปุ่มหมวดหมู่ใน Global Search (Locations, Assessments, Issues) ให้เปลี่ยนคำตาม Terminology Preset และปรับพื้นหลัง/ตัวอักษร Dark Mode ของ Modal Search',
        'แก้ไขสีตัวเลขแถบสถานะบนการ์ด TAB 2 (Pending Verify, Rejected, Overdue, Escalated) ในโหมดมืดให้สว่างคมชัด ไม่กลืนพื้นหลัง'
      ],
      improved: []
    },
    {
      version: 'V2.82 (Build 31)',
      builds: 'Unified Multi-Company/New-Store Visibility Across All Roles (TAB 4 & Filter Reset)',
      date: '4 ธันวาคม 2026 (Latest)',
      scope: 'getFilteredIssues Scope Parity, Filter Auto-Reset & Default ALL Scope',
      added: [],
      fixed: [
        'ปรับ getFilteredIssues() ใน TAB 4 ให้ใช้กฎ canViewAllBranches และ branchIds ที่เป็น ALL/*/[] เช่นเดียวกับ TAB 2 เพื่อให้ Verifier และทุก Role เห็นข้อมูลบริษัท/สาขาที่สร้างใหม่ได้ทันที',
        'รีเซ็ตตัวกรอง TAB 4 (Company/Store/Status) เป็น ALL อัตโนมัติเมื่อสลับ Role ป้องกันตัวกรองค้างบังรายการใหม่',
        'ตั้งค่าเริ่มต้น User ทดสอบทั้ง 4 Role ให้เป็น companyScope: ALL และ branchIds: ["ALL"] พร้อมทดสอบทุกบริษัท/สาขา'
      ],
      improved: []
    },
    {
      version: 'V2.82 (Build 30)',
      builds: 'Permission-Based RBAC Action Plan, Verifier Access & Full Workflow Status Sync',
      date: '4 ธันวาคม 2026 (Latest)',
      scope: 'Action Plan RBAC, Verifier Approval Controls & Cross-Tab Status Sync',
      added: [
        'เพิ่มฟังก์ชันกลาง canEditIssueAction(issue) และ canVerifyIssues() ให้ทุก Role ทำงานตามสิทธิ์จริง (editAction, verify, branchIds) โดยไม่ผูกติดกับชื่อผู้ใช้'
      ],
      fixed: [
        'เปิดสิทธิ์ให้ Verifier และผู้ที่มีสิทธิ์ verify: true เห็นและกดปุ่ม Approve / Reject ใน TAB 4 ได้ พร้อมซ่อนปุ่มใน Instant Report Modal จากผู้ที่ไม่มีสิทธิ์ verify',
        'เรียก syncParentAuditStatus() ทันทีเมื่อส่ง Action Plan และซิงก์การ Approve/Reject จาก Instant Report Modal กลับไปยัง issueList ตัวจริง',
        'ปรับ syncParentAuditStatus() ให้อัปเดตสถานะหัวใบตรวจครบทุกช่วง (Open Defect, Pending Verify, Rejected, Escalated, Closed)'
      ],
      improved: []
    },
    {
      version: 'V2.82 (Build 29)',
      builds: 'Dimensional Header/Nav Bar, Dark Mode Chart Text, TAB 9 Pill Fix & Lazy Dashboard Insights',
      date: '4 ธันวาคม 2026 (Latest)',
      scope: 'Header/Nav UI Polish, Chart.js Dark Contrast, TAB 9 Status Pill & Executive Insights',
      added: [
        'เพิ่มแผง Executive Insights บน Dashboard แบบพับเก็บ/เปิดดูได้ด้วย <template x-if> (Top 3 สาขาคะแนนสูงสุด/ต่ำสุด, ภาพรวมรายบริษัท+รวมทั้งหมด, ข้อที่ผิดบ่อยที่สุด และเคสผิดซ้ำ/ตีกลับ)'
      ],
      fixed: [
        'แก้ไขป้าย STATUS ใน TAB 9 (inline-block whitespace-nowrap) และ .bg-red-100 ใน Dark Mode ไม่ให้กรอบสีซ้อนทับกัน 2 บรรทัด',
        'แก้ไขสี Legend ใต้กราฟ Doughnut (fontColor) และตัวเลข P/F ข้างแท่งกราฟให้สว่างคมชัดใน Dark Mode'
      ],
      improved: [
        'อัปเกรด Header เป็น Deep Sapphire Gradient + Glassmorphism และแถบ Navigation Tabs เป็นปุ่มแคปซูลไล่เฉดมีมิติสำหรับการพรีเซนต์ Workflow'
      ]
    },
    {
      version: 'V2.82 (Build 28)',
      builds: 'TAB 9 Print Orientation Sync (Portrait / Landscape)',
      date: '4 ธันวาคม 2026 (Latest)',
      scope: 'TAB 9 PDF Export Orientation',
      added: [],
      fixed: [
        'ให้ exportReports("PDF") อ่านค่าแนวกระดาษจาก Dropdown (#uwp-tab9-print-orientation) และอัปเดต @page ทุกครั้งก่อนสั่งพิมพ์ ทำให้สลับแนวตั้ง / แนวนอนได้จริง'
      ],
      improved: []
    },
    {
      version: 'V2.82 (Build 27)',
      builds: 'Clean Light-Mode Print Switch, Single-Page TAB 9 Table & Dark Button Fixes',
      date: '4 ธันวาคม 2026 (Latest)',
      scope: 'Print Engine, TAB 9 Single-Page Table Formatting & Dark Mode Buttons',
      added: [],
      fixed: [
        'ถอดคลาส uwp-theme-dark ชั่วคราวระหว่างสั่งพิมพ์ (beforeprint / afterprint) ให้ทุกหน้าพิมพ์ใช้ Light Mode แท้ ๆ ตัวหนังสือดำคมชัด 100%',
        'ซ่อนหน้าหลักตอนพิมพ์จาก TAB 9 ให้เหลือเฉพาะรายงานตารางล่างหน้าเดียวจบ ไม่ซ้ำ 2 หน้า พร้อมจัด white-space: nowrap ไม่ให้สถานะและวันที่ถูกตัดกลางคำ',
        'แก้ไขสีปุ่ม ✕ ปิดหน้าต่าง (.bg-gray-100) และเมนู Release Notes ใน Dropdown ตั้งค่าระบบไม่ให้กลืนใน Dark Mode'
      ],
      improved: []
    },
    {
      version: 'V2.82 (Build 26)',
      builds: 'Guaranteed White Print CSS Order, Full Modal Dark Mode & Clickable Date Picker',
      date: '4 ธันวาคม 2026 (Latest)',
      scope: 'Print Cascade Order, Modal Dark Mode Contrast & Date Picker UX',
      added: [],
      fixed: [
        'ย้าย @media print ไปท้ายสุดของ styles.css และเพิ่มกฎสากล .no-print { display: none !important; } ให้หน้าพิมพ์ Instant Report, Checklist และ TAB 9 ขาวสะอาดและซ่อนส่วนเกินทั้งหมด',
        'ขยายกฎ Dark Mode ครอบคลุม .bg-white และข้อความ/Badge ทุกชั้นใน Modal แก้ปัญหาตัวหนังสือขาวบนพื้นขาว',
        'เอา filter: invert(1) ออกจากไอคอนปฏิทิน Dark Mode และอัปเดตป้าย Header เป็น V2.82 (Build 26)'
      ],
      improved: [
        'เพิ่ม showPicker() บน <input type="date"> ให้คลิกเปิดปฏิทินเลือกวันเดือนปีได้ทันที'
      ]
    },
    {
      version: 'V2.82 (Build 25)',
      builds: 'Clean TAB 9 Print, Dark Mode Badges & Date Picker, Chart Colors & Preset Position',
      date: '4 ธันวาคม 2026 (Latest)',
      scope: 'Print Cleanup (TAB 9 & Header), Dark Mode Contrast, Date Picker & Chart.js',
      added: [],
      fixed: [
        'ซ่อน Header แอป, แถวปุ่ม Export และกล่องตัวกรองวันที่ใน TAB 9 ตอนสั่งพิมพ์ พร้อมเพิ่มหัวรายงานสะอาดสำหรับพิมพ์',
        'แก้ไข Dropdown โหมดคำศัพท์สายงาน (Preset) ไม่ให้ล้นตัดขอบซ้ายเมื่อขึ้นบรรทัดใหม่',
        'แก้ไขสีป้าย Badge กลุ่ม -100 และไอคอนปฏิทินในช่องเลือกวันที่ (<input type="date">) ให้มองเห็นและกดเลือกได้ชัดใน Dark Mode'
      ],
      improved: [
        'ปรับสีตัวอักษร Legend และเส้นกริดของกราฟ Chart.js ให้อ่านชัดเจนทั้งโหมดสว่างและโหมดมืด'
      ]
    },
    {
      version: 'V2.82 (Build 24)',
      builds: 'Executive White Print Fix, Full Dark Mode Contrast & All-Role Preset Switcher',
      date: '4 ธันวาคม 2026 (Latest)',
      scope: 'Print Stylesheet, Dark Mode Readability & All-Role Terminology Switcher',
      added: [],
      fixed: [
        'แก้ไข @media print ให้ทั้ง Instant Report และ Checklist Sheet พิมพ์เป็นกระดาษขาวสะอาดคมชัด ไม่ติดพื้นดำและไม่โดนตัดขอบแม้เปิด Dark Mode อยู่',
        'แก้ไขความคมชัดของสีตัวอักษรและการ์ดสีพาสเทลใน Dark Mode ทั้งแอป และคืนเลขป้าย Build 21–22 ในหน้า Timeline ให้ถูกต้อง'
      ],
      improved: [
        'ย้ายปุ่มเลือกโหมดคำศัพท์สายงาน (Terminology Preset) มาไว้บนแถบเมนูขวาให้ทุก Role ปรับเองได้ทันทีพร้อมแสดงชื่อเต็มไม่ตัดคำ'
      ]
    },
    {
      version: 'V2.82 (Build 23)',
      builds: 'Espada : Excalibur (UWP) Rebrand, Blue Light/Dark Theme & Terminology Preset',
      date: '3 ธันวาคม 2026 (Latest)',
      scope: 'Brand Identity, Blue-Blended Light/Dark UI & Multi-Department Terminology',
      added: [
        'เปลี่ยนชื่อแอปพลิเคชันอย่างเป็นทางการเป็น "Espada : Excalibur (UWP)" ครบทุกหน้าจอ',
        'เพิ่มระบบสลับโหมดสว่าง / มืด (Light & Dark Mode) โทนสีน้ำเงิน–คราม พร้อมปุ่มสลับบน Header และระบบบังคับพื้นขาวอัตโนมัติตอนพิมพ์',
        'เพิ่ม Terminology Preset (Universal Workflow, Audit & Retail, Factory & Engineering, HR & Talent) ให้สลับชุดคำศัพท์ตามสายงานได้ทันทีโดยไม่กระทบ Logic'
      ],
      fixed: [],
      improved: [
        'ปรับโฉมหน้า Login, Header และการ์ดด้วยโทนสีน้ำเงินผสมให้ดูทันสมัยและอ่านง่ายขึ้นทั้งกลางวันและกลางคืน'
      ]
    },
    {
      version: 'V2.82 (Build 23)',
      builds: 'Per-Audit Status Isolation (All 5 Sync Points) & Smooth Score Input',
      date: '3 ธันวาคม 2026 (Latest)',
      scope: 'Audit-Issue Linking, Header/Inspector Status Sync & Debounced Score Input',
      added: [],
      fixed: [
        'แก้ไขการจับคู่ auditId / assessmentId ครบทั้ง 5 จุด (สถานะผู้ตรวจ, getResolvedHeaderStatus, getFilteredAudits, syncParentAuditStatus, rejectIssue/verifyIssueAction) ไม่ให้ดึง Issue ของใบตรวจเก่าในสาขาเดียวกันมาทำให้ใบตรวจใหม่ขึ้น Rejected หรือ Closed ผิดพลาด'
      ],
      improved: [
        'เพิ่ม .debounce.250ms และ @blur ในช่องกรอกคะแนนหน้าตรวจประเมิน ลดการกระตุกของกล่อง Defect ขณะพิมพ์ตัวเลขหลายหลัก'
      ]
    },
    {
      version: 'V2.82 (Build 23)',
      builds: 'Unified 2-Way Score Sync & Pass Threshold Across All 3 Modes',
      date: '3 ธันวาคม 2026 (Latest)',
      scope: 'Checklist, Scorecard, Hybrid Scoring Engine & N/A Handling',
      added: [],
      fixed: [
        'ซิงก์ปุ่ม Pass/Fail กับช่องกรอกคะแนนแบบ 2 ทางในโหมด Hybrid ตามเกณฑ์ผ่านรายข้อ (getItemPassThreshold เช่น >= 5/10): พิมพ์ต่ำกว่าเกณฑ์สลับเป็น Fail อัตโนมัติ และกด Pass/Fail จะปรับคะแนนให้สอดคล้องกัน',
        'ปรับสูตร calculateInspectionScore() โหมด Hybrid ให้นำคะแนนจริงที่กรอกมาคำนวณ (เช่น 3/10 แม้ติด Fail) ให้สอดคล้องกับโหมด Scorecard พร้อมรองรับ N/A ตัดตัวหารครบทั้ง 3 โหมด'
      ],
      improved: []
    },
    {
      version: 'V2.82 (Build 19 – Build 20)',
      builds: 'Role Tab Visibility Matrix & Complete Release Notes Sync',
      date: '3 ธันวาคม 2026 (Latest)',
      scope: 'RBAC Tab Visibility, QA Banner Permission & Release Notes',
      added: [
        'เพิ่ม Role Tab Visibility Matrix ในหน้า User Scope & Access สำหรับเปิด–ปิดการแสดงผลรายแท็บและแถบ QA Banner แยกตาม Role (ADMIN, VERIFIER, INSPECTOR, AUDITEE)',
        'แนบไฟล์ RELEASE_NOTES.md รวมประวัติการพัฒนาตั้งแต่ Day 1 (Phototype V1) จนถึง Build ปัจจุบันครบถ้วนในแพ็กเกจ .zip'
      ],
      fixed: [
        'ล็อกแท็บ User Scope ของ ADMIN กันเผลอปิดสิทธิ์ตัวเอง พร้อมดีดกลับหน้าแรกที่มีสิทธิ์อัตโนมัติเมื่อแท็บปัจจุบันถูกปิด'
      ],
      improved: [
        'ซิงก์ประวัติการพัฒนาให้ตรงกันทั้งหน้า Release Notes Timeline, Release Widget และ RELEASE_NOTES.md'
      ]
    },
    {
      version: 'V2.82 (Build 17 – Build 18)',
      builds: 'Compact 1-Row Header, Admin Dropdown & Toggleable QA Banner',
      date: '3 ธันวาคม 2026',
      scope: 'Navigation UX, Header Layout & QA Banner Control',
      added: [
        'ยุบ 4 แท็บตั้งค่าระบบของ Admin (Template Builder, User Scope, Activity Logs, Release Notes) เข้า Dropdown "ตั้งค่าระบบ" โดยคงแท็บหน้างานจริงไว้บนแถบหลัก',
        'ซ่อนแถบ QA Sandbox Banner เป็นค่าเริ่มต้น พร้อมปุ่มเปิด–ปิดบน Header สำหรับ Admin'
      ],
      fixed: [
        'เอา sticky top-[61px] และ custom-scroll ออกจากแถบแท็บ แก้ปัญหา Header บังเมนูและ Dropdown โดนตัด'
      ],
      improved: [
        'จัด Header ให้กระชับพอดีใน 1 แถวบนหน้าจอ Desktop'
      ]
    },
    {
      version: 'V2.82 (Build 14 – Build 16)',
      builds: '3-File Modular Split Architecture & Level 1 Performance Optimization',
      date: '3 ธันวาคม 2026',
      scope: 'Code Modularity, Lazy Modals, Debounce & Memoization',
      added: [
        'แยกโค้ดจากไฟล์ HTML เดี่ยว (~580 KB) ออกเป็น index.html + styles.css + app.js พร้อมใช้งานใน .zip'
      ],
      fixed: [
        'เติมแท็กปิด </template> ของ TAB 3 ที่หายไปใน Build 13 ซึ่งเคยทำให้ <script> ถูกกลืนและเกิด workflowApp is not defined',
        'แก้ไขการคืนค่าของ getFilteredAudits() หลังเพิ่มระบบ Cache'
      ],
      improved: [
        'เปลี่ยน 9 Modal ขนาดใหญ่เป็น Lazy-mount (<template x-if>), ใส่ .debounce.250ms ในช่องค้นหา และเพิ่ม Memoization Cache ใน getFilteredAudits() / getFilteredIssues()'
      ]
    },
    {
      version: 'V2.82 (Build 13)',
      builds: 'Instant Report Print Toolbar & Lazy Tab Performance',
      date: '3 ธันวาคม 2026',
      scope: 'Instant Assessment Report Print & Lazy-Mounted Tabs',
      added: [
        'เพิ่มตัวเลือกสลับรูปแบบพิมพ์ การ์ดกระชับ / ตารางสรุป 1 บรรทัดต่อข้อ, สลับ Portrait / Landscape และขอบเขตการพิมพ์ (ทั้งหมด / เฉพาะยังไม่ปิด)'
      ],
      fixed: [
        'แก้ไขป้ายปิดแท็ก Dashboard, ปุ่มปิด Instant Report, เกณฑ์ผ่านตอนส่งผลตรวจ, คีย์บอร์ดนำทาง Global Search และรวมระบบ Export PDF'
      ],
      improved: [
        'เปลี่ยน TAB 2–10 จาก x-show เป็น <template x-if> และลดการคำนวณซ้ำของคะแนนประเมินและ Global Search'
      ]
    },
    {
      version: 'V2.81 (Build 1 – Build 39)',
      builds: 'P4 Printable Checklist, Pass/Fail Chart & Enterprise Search',
      date: '26 พฤศจิกายน 2026',
      scope: 'Inspection Checklist Print, Dashboard Analytics & Search UX',
      added: [
        'เพิ่มระบบพิมพ์แบบฟอร์มกระดาษเช็กลิสต์หน้างาน (FORM-AUDIT-P4) และปุ่มพิมพ์ 2 รูปแบบจาก TAB 3 & TAB 9',
        'เพิ่มกราฟเปรียบเทียบ Pass / Fail Ratio by Category และแถบสรุปผลรวมบน Dashboard'
      ],
      fixed: [
        'ปรับปรุงความแม่นยำของการซิงก์สถานะ Rejection Log, SLA Overdue และตัวกรอง Global Search'
      ],
      improved: [
        'เพิ่มการนำทางด้วยคีย์บอร์ดใน Global Search และปรับแต่ง UI การแสดงผลบนมือถือ/แท็บเล็ต'
      ]
    },
    {
      version: 'V2.80 (Build 71+)',
      builds: 'Header Status Sync, Instant Report Print & In-App Release Notes',
      date: '24 – 25 พฤศจิกายน 2026 (Latest)',
      scope: 'Card Header Status Badge, Instant Audit Report Print Layout & Release Notes Widget',
      added: [
        'เพิ่มระบบ Release Notes ในแอป (In-App Release Notes Report) รวบรวมประวัติการพัฒนาครบทุกเวอร์ชัน พร้อมปุ่มคัดลอกรายงานและปริ้นแยกหน้าต่างสำหรับพรีเซนต์งาน'
      ],
      fixed: [
        'ปรับลำดับการเรียก syncParentAuditStatus(issue) ใน rejectIssue ให้ทำงานหลังอัปเดตค่าบน parentAudit เสร็จก่อนแล้วค่อยเรียก saveState() เพื่อให้สถานะและการนับยอดตีกลับซิงก์ครบถ้วนในครั้งเดียว',
        'แก้ไขป้าย Header Status บนการ์ดหน้า Assessments & Reviews ให้คำนวณสถานะจากรายการข้อบกพร่องที่ผูกอยู่จริง (issueList) และสถานะใบตรวจหลัก แสดงผล Rejected / Escalated และ Closed พร้อมสีสถานะที่สอดคล้องกับสถานะผู้ตรวจ',
        'ปรับปรุงการตั้งค่าหน้าพิมพ์ (@media print และการจัดเลย์เอาต์) เพื่อแก้ปัญหาหน้าพรีวิว Instant Audit Report ขึ้นหน้าขาวว่างเปล่าและปรับขนาด/แนวหน้ากระดาษไม่ได้'
      ],
      improved: [
        'จัดรูปแบบรายงานการพิมพ์ Release Notes ให้แสดงหัวรายงาน วันที่พิมพ์ และแบ่งการ์ดแต่ละเวอร์ชันอย่างเป็นระเบียบไม่ขาดกลางหน้า'
      ]
    },
    {
      version: 'V2.80 (Build 65 – Build 70)',
      builds: 'Inspector Status Sync, Reject/Approve Flow & Filter Refinement',
      date: '23 พฤศจิกายน 2026',
      scope: 'Assessments & Reviews Card, Approve/Reject Workflow & Status Filter',
      added: [],
      fixed: [
        'Inspector Status Expression: ปรับนิพจน์ x-text ในลูป getFilteredAudits() ให้ตรวจสอบยอดตีกลับ (rejectedCount / rejectCount) และฟิลด์สถานะ (inspectorStatus, reviewStatus, approvalStatus, headerStatus, status) ก่อนแสดงผล',
        'verifyIssueAction (APPROVE): ตั้งค่า issue.approvalStatus = \'Approved\' และ issue.reviewStatus = \'Approved\' ร่วมกับ issue.status = \'Closed\' พร้อมซิงก์สถานะกลับไปยัง parentAudit เมื่อไม่มีรายการตีกลับค้างอยู่และเรียก saveState()',
        'rejectIssue: ตั้งค่า issue.reviewStatus = issue.status และซิงก์ยอดตีกลับ/สถานะ (Rejected / Escalated) ไปยัง parentAudit พร้อมเรียก saveState()',
        'auditFilterStatus: ผูกข้อมูล issues เข้ากับใบตรวจเพื่อรวมยอดตีกลับและสถานะเคสย่อยในการกรอง Rejected และ Approved'
      ],
      improved: [
        'Status Display Mapping: แยกการแสดงผล Rejected, Approved, Draft, Submitted และค่าเริ่มต้นตามข้อมูลรายการ'
      ]
    },
    {
      version: 'V2.80 (Build 48 – Build 64)',
      builds: 'Parent Audit Sync, Approve/Reject & Status Filter',
      date: '23 พฤศจิกายน 2026',
      scope: 'Parent Audit & Issue Synchronization',
      added: [
        'syncParentAuditStatus: เพิ่มฟังก์ชันกลางซิงก์สถานะและยอดตีกลับ (rejectedCount) ระหว่าง issueList กับ auditList โดยจับคู่ผ่าน auditId / assessmentId หรือ storeCode + companyId'
      ],
      fixed: [
        'verifyIssueAction & rejectIssue: เชื่อมต่อการซิงก์สถานะใบตรวจหลักเข้ากับขั้นตอน Approve & Close และ Reject พร้อมบันทึกลง saveState()',
        'Card Inspector Status & Filter: แก้การแสดงผลสถานะผู้ตรวจบนการ์ดและเงื่อนไขการกรองใน getFilteredAudits() ให้สอดคล้องกับสถานะล่าสุด (Rejected / Escalated เมื่อครบ 3 ครั้ง และ Approved / Closed เมื่อปิดครบ)'
      ],
      improved: []
    },
    {
      version: 'V2.80 (Build 1 – Build 12.2)',
      builds: 'Next Phase: Enterprise Global Search Engine, Print Orientation Control & UI Stability',
      date: '21 พฤศจิกายน 2026 (Current Production Build)',
      scope: 'Global Search Engine, Print Orientation Control & Dashboard Charts',
      added: [
        'Ranked Search Result Grouping: จัดกลุ่มผลการค้นหาออกเป็น 3 ระดับความแม่นยำอัตโนมัติ ได้แก่ Best Match (คะแนน ≥ 80), Related Results (50–79) และ Other Results (< 50) พร้อมระบบไฮไลต์คำค้นหา (highlightSearchMatch) บนหัวข้อและรายละเอียด',
        'Bilingual Smart Search & Synonym Mapping: รองรับการค้นหาข้ามภาษา (ไทย ↔ อังกฤษ) และคำพ้องความหมายอัตโนมัติ เช่น สาขา / Branch / Store, ข้อบกพร่อง / Issue / Defect, ประเมิน / Audit / Inspection รวมถึงรองรับการค้นหาแบบแยกคำ (Multi-token)',
        'Search Category Filter & Recent History Bar: เพิ่มแถบตัวกรองหมวดหมู่ 7 กลุ่ม (All, Companies, Locations, Users, Templates, Assessments, Issues) และแถบประวัติคำค้นหาล่าสุด 10 รายการ (localStorage) พร้อมปุ่มล้างประวัติ',
        'Print Orientation Selector: เพิ่มตัวเลือกแนวกระดาษ แนวตั้ง (Portrait) และ แนวนอน (Landscape) ทั้งในหน้า Assessment Workspace (ค่าเริ่มต้น: แนวตั้ง) และหน้า Reports & Export (ค่าเริ่มต้น: แนวนอน)'
      ],
      fixed: [
        'Chart.js Lifecycle & Re-rendering: ปรับปรุงการสร้างและทำลายกราฟ Top Defect Categories และ Pass / Fail Ratio by Category เมื่อสลับแท็บหรือเปลี่ยน Company Scope ป้องกันปัญหา Canvas ซ้อนทับหรือกราฟค้าง'
      ],
      improved: [
        'V2.43 – V2.79 (Continuous Bug Fixes & Stability): ทยอยแก้ไขบั๊กและจุดบกพร่องต่าง ๆ ของระบบอย่างต่อเนื่อง รวมถึงการจัดการสถานะการแสดงผล การทำงานของปุ่ม/หน้าจอ และการป้องกันข้อผิดพลาดระหว่างใช้งาน (ขนาดไฟล์ขยายต่อเนื่องจาก ~418.0 KB ใน Build 1 จนถึง ~441.1 KB ใน Build 12.2)',
        'Shortcut & Input Binding (Alt+K): ปรับปรุงช่องค้นหาบน Header Bar และ System Banner ให้เรียกหน้าต่างค้นหาหลักได้ทันที ป้องกัน Event ชนกันขณะปิด Modal (ESC / คลิกพื้นที่ภายนอก) และเพิ่มปุ่ม ล้าง คำค้นหา',
        'Isolated Print Layout (@media print): แยกโหมดการพิมพ์ระหว่าง กระดาษเช็กลิสต์หน้างาน (uwp-printing-checklist) และ รายงานสรุปข้อบกพร่อง (#uwp-print-report-area) ซ่อนแถบเมนู, Modal และคะแนนรวมขณะสั่งพิมพ์อย่างสมบูรณ์',
        'Header & Activity Log Layout: จัดระเบียบแถบ Header Bar ให้รองรับหน้าจอกว้างโดยไม่ตกบรรทัด และแยกการ์ดแถบค้นหาออกจากตาราง System Activity Logs เพื่อความชัดเจน'
      ]
    },
    {
      version: 'V2.44 – V2.78 (2.57+ Track)',
      builds: 'Activity Log Expansion, Feature Control Blueprint & Pre-Next Phase Stabilization',
      date: '19 – 21 พฤศจิกายน 2026',
      scope: '5-Column Activity Log & Feature Toggle Blueprint',
      added: [
        '5-Column Activity Log Architecture: ปรับแต่งตาราง System Activity Logs เป็น 5 คอลัมน์มาตรฐาน ได้แก่ DATE & TIME, USER, ACTIVITY, REFERENCE และ COMMENTS เพื่อการตรวจสอบย้อนหลังที่ครบถ้วน',
        'Feature Toggle & Commercial Licensing Blueprint: ขยายแนวคิดและวางโครงสร้างระบบเปิด-ปิดฟีเจอร์ (Feature Flags) รวมถึงระบบ License / Serial Key สำหรับรองรับการแจกจ่ายหรือแยกแพ็กเกจการใช้งานในอนาคต'
      ],
      fixed: [],
      improved: [
        'Iterative Stabilization (~383 KB → ~416.2 KB): พัฒนาต่อเนื่องผ่านรุ่นย่อย V2.44–V2.57 และโฟลเดอร์ 2.57+ ไล่ตั้งแต่ V2.57 จนถึง V2.77(Work), V2.78 Build 1 และ V2.78 เพื่อทดสอบความเสถียรของทุกโมดูลก่อนขึ้นสาย V2.80'
      ]
    },
    {
      version: 'V2.43',
      builds: 'Per-Item Pass Threshold & Real-time Threshold Validation',
      date: '19 พฤศจิกายน 2026',
      scope: 'Scorecard & Hybrid Pass Threshold Validation',
      added: [
        'Per-Item Pass Threshold (passThreshold): เพิ่มช่องกำหนดเกณฑ์ผ่านขั้นต่ำรายข้อ (เกณฑ์ผ่าน >=) สำหรับโหมด Scorecard และ Hybrid พร้อม fallback คำนวณเกณฑ์เริ่มต้นอัตโนมัติที่ 50% ของคะแนนเต็มหากเว้นว่าง',
        'Threshold Badge & Failure Detection Sync: แสดงเกณฑ์ผ่านในรายการข้อตรวจของ Item Builder และเพิ่มป้ายสถานะผ่าน/ไม่ผ่าน (✅ ผ่านเกณฑ์ / ⚠️ ต่ำกว่าเกณฑ์) เหนือกล่อง Remark & Before Photo ในหน้า Assessment Workspace'
      ],
      fixed: [],
      improved: [
        'Dynamic Threshold Evaluation: เพิ่มฟังก์ชัน getItemPassThreshold(item) และอัปเดต isInspectionItemFailed(item) ให้เปรียบเทียบคะแนนจริงกับเกณฑ์ผ่านรายข้ออย่างแม่นยำ'
      ]
    },
    {
      version: 'V2.40 - Phase 9',
      builds: 'Form State Reset, Template Header Sync & UI Lock Indicators',
      date: '18 พฤศจิกายน 2026',
      scope: 'Upload Reset, Reject Lock Badge & Template Status Init',
      added: [
        'Issue Management Reject Lock Badge: แสดงป้ายแจ้งเตือนชัดเจนในหน้าจัดการปัญหา เมื่อปุ่ม Reject ถูกล็อกถาวรจากการตีกลับครบ 3 ครั้ง (อ้างอิงรุ่นฐาน V2.40.Build 5 Lock Minute)'
      ],
      fixed: [
        'File Input Auto-Clear on Submit: ล้างชื่อไฟล์รูปภาพในช่องอัปโหลด <input type="file"> อัตโนมัติหลังกดส่งผลประเมิน ป้องกันชื่อไฟล์เก่าค้างเมื่อเปิดหน้าประเมินรอบถัดไป',
        'Template Header Initialization Sync: ปรับโครงสร้างตัวแปรเริ่มต้นของฟอร์มสร้าง Master Template ให้รองรับค่า Status (Draft / Published) อย่างสมบูรณ์'
      ],
      improved: []
    },
    {
      version: 'V2.39 (Build 0 – Build 5)',
      builds: 'Phase 8 Final Polish, N/A Safety, Image Input Reset & Workflow Gating',
      date: '17 พฤศจิกายน 2026',
      scope: 'N/A Grade Safety, Photo State, 3x Escalation Cap & Image Compression',
      added: [
        'Assessment Review Gate & 3x Auto-Escalated Cap: ล็อกปุ่ม Approve/Reject จนกว่า Auditee จะส่ง Action Plan และล็อกทันทีหลังกด Reject (ปลดล็อกเมื่อ Resubmitted) รวมถึงซ่อนปุ่ม Reject ถาวรเมื่อตีกลับสะสมครบ 3 ครั้ง (Escalated) เหลือเฉพาะปุ่ม Approve & Close'
      ],
      fixed: [
        'N/A Toggle & All-N/A Grade Protection: ล้างค่าคะแนนอัตโนมัติเมื่อยกเลิก N/A พร้อมแจ้งเตือนให้กรอกคะแนนใหม่ และแสดงสถานะ N/A ทั้งหมด (ไม่คิดคะแนน) เมื่อทุกข้อถูกเลือกเป็น N/A แทนการปัดคะแนนเป็น 100%',
        'Photo State Reactivity & File Input Auto-Reset: อัปเดตการจัดการ State รูปถ่าย Before/After และรีเซ็ตค่า <input type="file"> อัตโนมัติหลังอัปโหลด ลบรูป หรือรีเซ็ตฟอร์ม เพื่อรองรับการเลือกไฟล์เดิมซ้ำได้ทันที'
      ],
      improved: [
        'Print Checklist Sheet & Client Image Compression: ซ่อนคะแนนรวมและช่องกรอก Defect ขณะสั่งพิมพ์ (no-print) และย่อขนาดรูปภาพอัตโนมัติด้วย HTML5 Canvas (สูงสุด 1024px) พร้อมปรับรอบการอัปเดต SLA Timer เป็นทุก 30 วินาที'
      ]
    },
    {
      version: 'V2.37 – V2.38 (Build V1 – V53_2)',
      builds: 'Phase 5–8 Global Search (Alt+K), Activity Logs & QA Test Workbench',
      date: '13 – 16 พฤศจิกายน 2026',
      scope: 'Global Search Shortcut, Expanded Logs & QA Workbench',
      added: [
        '20 Business Industries & QA Sandbox: เพิ่ม Dropdown หมวดธุรกิจมาตรฐาน 20 อุตสาหกรรม และแถบ QA Test Workbench สำหรับสลับ Role และจำลองสถานการณ์ทดสอบ (พัฒนาต่อเนื่องทีละขั้นตั้งแต่ Build V1 จนถึง V53_2 ขนาด ~359 KB)'
      ],
      fixed: [],
      improved: [
        'Global Search & Alt+K Upgrade: ปรับช่องค้นหาบน Header Bar และแถบ Banner ให้เรียกหน้าต่างค้นหาหลักได้โดยตรง รองรับคีย์ลัด Alt+K และป้องกัน Event ชนกันขณะปิด Modal',
        'Expanded System Activity Logs: บันทึกประวัติการใช้งานครอบคลุมทุก Action สำคัญ (Export CSV/Excel/PDF, จัดการบริษัท/สาขา, จัดการผู้ใช้, รีเซ็ตรหัสผ่าน, ล็อกบัญชี และเปิด QA Workbench)'
      ]
    },
    {
      version: 'V2.35 – V2.36 (Phase 3 – 4)',
      builds: 'Master Categories, All Stores Assignment, Code Hardening & Modular Trial',
      date: '7 – 13 พฤศจิกายน 2026',
      scope: 'Master Categories, Multi-Branch Dropdown & Code Hardening',
      added: [
        'P3 Level 1 Master Categories: จัดหมวดหมู่หลักของ Master Template เป็น 3 หมวดมาตรฐานองค์กร ได้แก่ Operations & Business Process, Quality, Safety & Compliance และ Resources & Support Functions พร้อมไอคอน ℹ️ อธิบายขอบเขตอัตโนมัติ',
        'All Stores Multi-Branch Option: เพิ่มตัวเลือก 🌐 All Stores (ทุกสาขา) ในการกำหนดสาขาของ Master Template และแสดงผลแบบ Chip อ่านง่ายโดยตัดป้าย (assignedBranches[]) ออก'
      ],
      fixed: [],
      improved: [
        'Clean Checklist Print Layout: ปรับรูปแบบการพิมพ์หน้ากระดาษเช็กลิสต์ใน Assessment Workspace ให้แสดงเฉพาะหัวข้อตรวจ ชื่อสาขา และชื่อ Template โดยไม่แสดงคะแนนรวมและช่องกรอก Defect',
        'Code Hardening & Modular Architecture Trial: เสริมความปลอดภัยของโค้ดด้วย Safe Optional Chaining และ Try-Catch เพื่อลดโอกาสแอปแครช พร้อมทดลองแยกโครงสร้างไฟล์ HTML/CSS/JS (uwp_v2_35_refactored แยก css/, js/core/, js/modules/)'
      ]
    },
    {
      version: 'V2.32 – V2.34',
      builds: 'Enterprise Search, Dynamic SLA Engine & Rejection Audit Trail',
      date: '4 – 6 พฤศจิกายน 2026',
      scope: 'CR-009 to CR-012 Core Engines',
      added: [
        'CR-009 Rejection Audit Trail: บันทึกประวัติการตีกลับงานแบบ Timeline แยกตามรายข้อบกพร่อง เพื่อตรวจสอบรอบการแก้ไขงานย้อนหลังได้ชัดเจน',
        'CR-010 Real-time SLA Engine: คำนวณและนับถอยหลัง SLA อัตโนมัติตามระดับความรุนแรง (LOW 72h / MEDIUM 48h / HIGH & CRITICAL 24h)',
        'CR-011 & CR-012 Global Search & Multi-Condition User Filter: วางรากฐานระบบค้นหาข้ามโมดูล (Global Universal Search) และตัวกรองผู้ใช้งานหลายเงื่อนไข (ขนาดไฟล์ขยายสู่ ~278 KB)'
      ],
      fixed: [],
      improved: []
    },
    {
      version: 'V2.22 – V2.31',
      builds: 'Master Release, Export Engine & Validation Suite',
      date: '3 – 4 พฤศจิกายน 2026',
      scope: 'Thai Export Engine, Photo Validation & Z-Index Fixes',
      added: [
        'CSV / Excel / PDF Export Engine: ส่งออกรายงานที่รองรับภาษาไทย (UTF-8 BOM) ทั้งรูปแบบ CSV, Excel (.xls) และ PDF/Print พร้อมกรองข้อมูลตามช่วงวันที่และสาขา'
      ],
      fixed: [
        'Mandatory After Photo & Z-Index Fix: บังคับแนบ After Photo อย่างน้อย 1 รูปก่อนส่ง Action Plan และแก้ไขลำดับชั้น Pop-up (z-[10010]) ไม่ให้บังกัน',
        'Grade Logic & Auto Branch Scope: แก้ไขเกณฑ์ตัดเกรดเมื่อพบ 0 Findings และผูกสิทธิ์สาขาอัตโนมัติเมื่อเพิ่มสาขาใหม่'
      ],
      improved: []
    },
    {
      version: 'V2.18 – V2.21',
      builds: 'Multi-Company Tenant & Report Filters',
      date: '2 พฤศจิกายน 2026',
      scope: 'Multi-Company Architecture & Location Statuses',
      added: [
        'Company Master Management: รองรับการบริหารจัดการหลายบริษัทในเครือ (Multi-Company Scope) พร้อมข้อมูล Tax ID และที่อยู่จดทะเบียน',
        'Location Status & Date Range Filters: เพิ่มสถานะสาขา 5 รูปแบบ (Active, Renovate, Temp Closed, Perm Closed, Opening Soon) และตัวกรองช่วงวันที่รายงาน'
      ],
      fixed: [],
      improved: []
    },
    {
      version: 'Phototype V1 → V1.0 – V2.17',
      builds: 'Core Platform Foundation, Master Template Builder & CAP Loop',
      date: '28 ตุลาคม – 1 พฤศจิกายน 2026',
      scope: 'Genesis Architecture, Inspection Engine, CAP Loop & RBAC',
      added: [
        '[GENESIS] Prototype to Single-File Architecture (~6 KB → ~137.5 KB): เริ่มต้นจากหน้าต้นแบบ Phototype V1–V2 และสายทดลอง workflow_platform v2–v10 พัฒนาสู่โครงสร้างไฟล์ HTML เดี่ยวผสาน Alpine.js และ Tailwind CSS',
        '3-Mode Inspection Engine & Master Template Builder: รองรับการตรวจประเมิน 3 โหมด ได้แก่ Checklist, Scorecard และ Hybrid พร้อมการแนบรูปหลักฐาน Before Photo การสร้าง/แก้ไข Master Template การกำหนดหลายสาขา และการตั้งค่าข้อตรวจย่อย (Full Score, Required, Require Photo, N/A)',
        'CAP Loop, RBAC Security & KPI Dashboard: วงจรจัดการข้อบกพร่องครบวงจร (Defect → Action Plan → Verify), ระบบสิทธิ์ผู้ใช้งาน 4 บทบาท (RBAC), ระบบล็อกบัญชีเมื่อใส่รหัสผ่านผิดเกินกำหนด และกราฟสรุปผลภาพรวมด้วย Chart.js'
      ],
      fixed: [],
      improved: []
    }
  ];

  // แปลงข้อมูลทุกเวอร์ชันเป็นข้อความธรรมดาสำหรับปุ่ม "คัดลอกรายงาน"
  function buildPlainText() {
    const header = [
      '========================================================================',
      'รายงานสรุปประวัติการพัฒนา (RELEASE NOTES REPORT)',
      'ระบบ: Espada : Excalibur (UWP) (UWP)',
      `จำนวนเวอร์ชันที่บันทึกทั้งหมด: ${RELEASE_NOTES_DATA.length} รุ่น/รอบการพัฒนา`,
      '========================================================================',
      ''
    ].join('\n');

    const body = RELEASE_NOTES_DATA.map((r, idx) => {
      const lines = [
        `[${idx + 1}] ${escRn(r.version)} — ${escRn(r.builds)}`,
        `วันที่อัปเดต: ${escRn(r.date)}`,
        `ขอบเขต: ${escRn(r.scope)}`,
        '------------------------------------------------------------------------'
      ];
      if (r.added && r.added.length) {
        lines.push('[ADDED]');
        r.added.forEach(x => lines.push(`  - ${x}`));
      }
      if (r.fixed && r.fixed.length) {
        lines.push('[FIXED]');
        r.fixed.forEach(x => lines.push(`  - ${x}`));
      }
      if (r.improved && r.improved.length) {
        lines.push('[IMPROVED]');
        r.improved.forEach(x => lines.push(`  - ${x}`));
      }
      return lines.join('\n');
    }).join('\n\n');

    return header + body;
  }

  function escRn(s) {
    return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  // สร้าง HTML การ์ดทุกเวอร์ชันเพื่อแสดงในหน้าต่างโมดอลและหน้าพิมพ์รายงาน
  function renderCardsHtml() {
    return RELEASE_NOTES_DATA.map((r, idx) => `
      <div class="rn-card" style="border:1px solid #cbd5e1;border-radius:12px;padding:16px;margin-bottom:14px;background:#f8fafc;break-inside:avoid;page-break-inside:avoid;">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;flex-wrap:wrap;">
          <div>
            <div style="font-weight:700;font-size:15px;color:#0f172a;">
              #${idx + 1} ${escRn(r.version)}
            </div>
            <div style="font-weight:600;font-size:13px;color:#334155;margin-top:2px;">
              ${escRn(r.builds)}
            </div>
          </div>
          <span style="background:#e0e7ff;color:#3730a3;font-size:12px;font-weight:700;padding:4px 10px;border-radius:999px;white-space:nowrap;">
            ${escRn(r.date)}
          </span>
        </div>
        <div style="font-size:12px;color:#64748b;margin:6px 0 12px;">ขอบเขต: ${escRn(r.scope)}</div>
        ${r.added && r.added.length ? `
          <div style="margin-bottom:10px;">
            <div style="font-size:12px;font-weight:700;color:#047857;margin-bottom:4px;">[ADDED]</div>
            <ul style="margin:0;padding-left:20px;font-size:13px;color:#1e293b;line-height:1.55;">
              ${r.added.map(x => `<li style="margin-bottom:3px;">${escRn(x)}</li>`).join('')}
            </ul>
          </div>` : ''}
        ${r.fixed && r.fixed.length ? `
          <div style="margin-bottom:10px;">
            <div style="font-size:12px;font-weight:700;color:#be123c;margin-bottom:4px;">[FIXED]</div>
            <ul style="margin:0;padding-left:20px;font-size:13px;color:#1e293b;line-height:1.55;">
              ${r.fixed.map(x => `<li style="margin-bottom:3px;">${escRn(x)}</li>`).join('')}
            </ul>
          </div>` : ''}
        ${r.improved && r.improved.length ? `
          <div>
            <div style="font-size:12px;font-weight:700;color:#4338ca;margin-bottom:4px;">[IMPROVED]</div>
            <ul style="margin:0;padding-left:20px;font-size:13px;color:#1e293b;line-height:1.55;">
              ${r.improved.map(x => `<li style="margin-bottom:3px;">${escRn(x)}</li>`).join('')}
            </ul>
          </div>` : ''}
      </div>
    `).join('');
  }

  // สร้างปุ่มเปิดหน้าต่าง โมดอล และผูกปุ่ม คัดลอก / ปริ้นรายงาน / ปิด
  function initReleaseWidget() {
    if (document.getElementById('uwp-rn-fab')) return;

    const btn = document.createElement('button');
    btn.id = 'uwp-rn-fab';
    btn.type = 'button';
    btn.innerHTML = '📋 Release Notes';
    btn.style.cssText = 'position:fixed;right:18px;bottom:18px;z-index:99990;background:#4f46e5;color:#fff;border:none;border-radius:999px;padding:10px 16px;font-size:13px;font-weight:700;box-shadow:0 8px 20px rgba(79,70,229,0.35);cursor:pointer;';

    const modal = document.createElement('div');
    modal.id = 'uwp-rn-modal';
    modal.style.cssText = 'display:none;position:fixed;inset:0;z-index:99999;background:rgba(15,23,42,0.55);align-items:center;justify-content:center;padding:16px;';
    modal.innerHTML = `
      <div style="background:#ffffff;border-radius:16px;max-width:860px;width:100%;max-height:88vh;display:flex;flex-direction:column;box-shadow:0 20px 45px rgba(0,0,0,0.25);overflow:hidden;">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:14px 20px;border-bottom:1px solid #e2e8f0;flex-wrap:wrap;">
          <div>
            <div style="font-size:16px;font-weight:700;color:#0f172a;">Release Notes Report — UWP (${RELEASE_NOTES_DATA.length} เวอร์ชัน)</div>
            <div style="font-size:12px;color:#64748b;">รวมประวัติการพัฒนาทั้งหมดตั้งแต่ Phototype V1 จนถึงเวอร์ชันล่าสุด</div>
          </div>
          <div style="display:flex;gap:8px;align-items:center;">
            <button id="uwp-rn-copy" type="button" style="background:#f1f5f9;color:#0f172a;border:1px solid #cbd5e1;border-radius:8px;padding:6px 12px;font-size:12px;font-weight:600;cursor:pointer;">คัดลอก</button>
            <button id="uwp-rn-print" type="button" style="background:#059669;color:#fff;border:none;border-radius:8px;padding:6px 12px;font-size:12px;font-weight:600;cursor:pointer;">ปริ้นรายงาน</button>
            <button id="uwp-rn-close" type="button" style="background:#ffe4e6;color:#be123c;border:none;border-radius:8px;padding:6px 12px;font-size:12px;font-weight:600;cursor:pointer;">ปิด</button>
          </div>
        </div>
        <div id="uwp-rn-body" style="padding:18px 20px;overflow-y:auto;">${renderCardsHtml()}</div>
      </div>
    `;

    document.body.appendChild(btn);
    document.body.appendChild(modal);

    btn.addEventListener('click', () => {
      modal.style.display = 'flex';
    });
    modal.addEventListener('click', (e) => {
      if (e.target === modal) modal.style.display = 'none';
    });
    document.getElementById('uwp-rn-close').addEventListener('click', () => {
      modal.style.display = 'none';
    });

    document.getElementById('uwp-rn-copy').addEventListener('click', () => {
      const text = buildPlainText();
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(() => {
          alert('คัดลอกรายงาน Release Notes ทุกเวอร์ชันแล้วครับ');
        });
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
        alert('คัดลอกรายงาน Release Notes ทุกเวอร์ชันแล้วครับ');
      }
    });

    document.getElementById('uwp-rn-print').addEventListener('click', () => {
      const contentHtml = document.getElementById('uwp-rn-body').innerHTML;
      const printedAt = new Date().toLocaleString('th-TH');
      const win = window.open('', '_blank', 'width=980,height=780');
      if (!win) {
        alert('กรุณาอนุญาต Pop-up สำหรับหน้าต่างพิมพ์รายงานครับ');
        return;
      }
      win.document.write(`
        <!doctype html>
        <html>
        <head>
          <meta charset="utf-8">
          <title>รายงาน Release Notes — Espada : Excalibur (UWP)</title>
          <style>
            @page { size: A4 portrait; margin: 12mm; }
            body { font-family: 'Segoe UI', Tahoma, sans-serif; padding: 16px; color: #0f172a; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
            .report-header { border-bottom: 2px solid #1e293b; padding-bottom: 10px; margin-bottom: 16px; }
            .report-title { margin: 0 0 4px; font-size: 20px; font-weight: 700; }
            .report-meta { font-size: 12px; color: #475569; }
            .rn-card { break-inside: avoid; page-break-inside: avoid; }
          </style>
        </head>
        <body>
          <div class="report-header">
            <div class="report-title">รายงานสรุปการพัฒนา (Release Notes) — Espada : Excalibur (UWP)</div>
            <div class="report-meta">รวมทั้งหมด ${RELEASE_NOTES_DATA.length} รุ่น/รอบการพัฒนา | วันที่พิมพ์รายงาน: ${printedAt}</div>
          </div>
          ${contentHtml}
        </body>
        </html>
      `);
      win.document.close();
      win.focus();
      setTimeout(() => {
        win.print();
        win.close();
      }, 250);
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initReleaseWidget);
  } else {
    initReleaseWidget();
  }

})();


// ==================== INSTANT AUDIT REPORT ====================
(function () {
  function findInstantReportElement() {
    const candidates = Array.from(document.querySelectorAll('div, section, article, main'));
    return candidates.find(el => {
      if (el.id === 'uwp-rn-modal' || el.closest('#uwp-rn-modal')) return false;
      const rect = el.getBoundingClientRect();
      const text = (el.innerText || '').trim();
      const hasReportKeyword = text.includes('Instant Assessment Report') || text.includes('Instant Audit Report') || text.includes('One-Stop Action Hub');
      const isVisibleBox = rect.width > 300 && rect.height > 150 && text.length > 80;
      return hasReportKeyword && isVisibleBox;
    }) || null;
  }

  let printClone = null;

  function preparePrintView() {
    cleanupPrintView();
    if (
      document.body.classList.contains('uwp-printing-release-notes') ||
      document.body.classList.contains('uwp-printing-checklist') ||
      document.body.classList.contains('uwp-printing-instant-report') ||
      document.getElementById('uwp-print-report-area')
    ) {
      return;
    }
    const target = findInstantReportElement();
    if (!target) return;

    const isLandscape = document.body.classList.contains('uwp-print-landscape');
    const pageSize = isLandscape ? 'A4 landscape' : 'A4 portrait';

    const style = document.createElement('style');
    style.id = 'uwp-instant-print-style';
    style.textContent = `
      @media print {
        body > *:not(#uwp-instant-print-layer):not(#uwp-instant-print-style) {
          display: none !important;
        }
        #uwp-instant-print-layer {
          display: block !important;
          position: static !important;
          width: 100% !important;
          max-height: none !important;
          overflow: visible !important;
          background: #ffffff !important;
          color: #0f172a !important;
          padding: 0 !important;
          margin: 0 !important;
        }
        #uwp-instant-print-layer * {
          visibility: visible !important;
          max-height: none !important;
          overflow: visible !important;
          box-shadow: none !important;
        }
        button, .no-print {
          display: none !important;
        }
      }
    `;

    const layer = document.createElement('div');
    layer.id = 'uwp-instant-print-layer';
    layer.style.display = 'none';
    layer.innerHTML = target.outerHTML;

    document.head.appendChild(style);
    document.body.appendChild(layer);
    printClone = layer;
  }

  function cleanupPrintView() {
    const style = document.getElementById('uwp-instant-print-style');
    if (style) style.remove();
    if (printClone) {
      printClone.remove();
      printClone = null;
    }
    const leftover = document.getElementById('uwp-instant-print-layer');
    if (leftover) leftover.remove();
  }

  window.addEventListener('beforeprint', preparePrintView);
  window.addEventListener('afterprint', cleanupPrintView);
})();
