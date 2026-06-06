import { dbService, tryAutoInitFirebase, initFirebase } from "./firebase-db.js";
import { sendMessage, getApiKey, saveApiKey, hasApiKey, clearChatHistory, QUICK_ACTIONS } from "./chatbot.js";

// Global Application State
let currentUser = null;
let currentRunnerId = "";
let currentRunnerHistory = [];
let chartInstance = null;
let activeChartTab = "recovery";
let chatPanelOpen = false;

// --- UTILITY FUNCTIONS ---

// Show toast notifications
function showToast(message, type = "success") {
  const container = document.getElementById("toastContainer");
  const toast = document.createElement("div");
  toast.className = `toast ${type}`;
  toast.innerHTML = `
    <span>${message}</span>
  `;
  container.appendChild(toast);

  // Fade out and remove
  setTimeout(() => {
    toast.style.opacity = "0";
    toast.style.transform = "translateY(20px)";
    setTimeout(() => toast.remove(), 300);
  }, 3000);
}

// Convert MM:SS pace string to decimal minutes
function paceToFloat(paceStr) {
  if (!paceStr || typeof paceStr !== 'string') return 0;
  const parts = paceStr.split(':');
  if (parts.length !== 2) return 0;
  const min = parseInt(parts[0], 10);
  const sec = parseInt(parts[1], 10);
  if (isNaN(min) || isNaN(sec)) return 0;
  return min + sec / 60;
}

// Calculate Recovery Score based on the specified formula
function calculateRecoveryScore(workout) {
  let score = 100;

  // Fatigue Penalty: - (Fatigue Score * 5)
  const fatigue = parseFloat(workout.Fatigue_Score) || 0;
  score -= fatigue * 5;

  // Sleep Adjustment
  const sleep = parseFloat(workout.Sleep_Hours) || 0;
  if (sleep > 8.0) {
    score += 5;
  } else if (sleep < 6.0) {
    score -= 10;
  }

  // Workout Adjustment
  const type = workout.Workout_Type;
  if (type === "Easy Run") score -= 5;
  else if (type === "Long Run") score -= 10;
  else if (type === "Tempo Run") score -= 12;
  else if (type === "Interval Run") score -= 15;

  // Injury Penalty
  if (workout.Injury_Flag === "Yes") {
    score -= 20;
  }

  // Clamp between 0 and 100
  return Math.max(0, Math.min(100, score));
}

// Map Recovery Score to Status and CSS Class
function getRecoveryStatus(score) {
  if (score >= 80) return { label: "Fully Recovered", class: "status-recovered", desc: "Excellent condition. Body is fully recovered and prepared for optimal performance." };
  if (score >= 60) return { label: "Good Recovery", class: "status-good", desc: "Good condition. Ready for aerobic runs. Limit high-intensity workouts if fatigue is felt." };
  if (score >= 40) return { label: "Moderate Fatigue", class: "status-moderate", desc: "Accumulated load detected. Prioritize easy recovery runs and focus on stretching." };
  if (score >= 20) return { label: "Recovery Needed", class: "status-needed", desc: "Soreness/fatigue present. Rest day or active recovery highly recommended." };
  return { label: "High Fatigue", class: "status-fatigue", desc: "Physiological exhaustion. Rest immediately to prevent chronic overtraining or injury." };
}

// --- VIEW NAVIGATION CONTROLLER ---

function showView(viewId) {
  document.querySelectorAll(".view-section").forEach(section => {
    section.classList.remove("active");
  });
  const activeSection = document.getElementById(viewId);
  if (activeSection) {
    activeSection.classList.add("active");
  }

  // Update nav link active state
  document.querySelectorAll(".nav-link").forEach(link => {
    link.classList.remove("active");
  });
  if (viewId === "dashboardView") {
    document.getElementById("navDashboard").classList.add("active");
  } else if (viewId === "logWorkoutView") {
    document.getElementById("navLogWorkout").classList.add("active");
  }
}

// Update authentication visibility
function updateAuthUI() {
  const authContainer = document.getElementById("authContainer");
  const appLayout = document.getElementById("appLayout");
  const modeText = document.getElementById("currentModeText");
  const chatBubble = document.getElementById("chatBubbleBtn");

  // Update mode badge in sidebar
  const currentMode = dbService.getMode();
  modeText.textContent = currentMode;
  modeText.className = `mode-badge ${currentMode.toLowerCase().includes('firebase') ? 'firebase' : 'mock'}`;

  if (currentUser) {
    authContainer.style.display = "none";
    appLayout.style.display = "flex";

    // Set user profile in sidebar
    document.getElementById("sidebarAvatar").textContent = currentUser.name.charAt(0).toUpperCase();
    document.getElementById("sidebarName").textContent = currentUser.name;
    document.getElementById("sidebarLevel").textContent = currentUser.level;

    // Show chat bubble
    if (chatBubble) chatBubble.style.display = "flex";
  } else {
    authContainer.style.display = "flex";
    appLayout.style.display = "none";

    // Hide chat bubble and close panel on logout
    if (chatBubble) chatBubble.style.display = "none";
    const chatPanel = document.getElementById("chatPanel");
    if (chatPanel) { chatPanel.classList.remove("open"); chatPanelOpen = false; }
  }
}

// --- CORE DASHBOARD PROCESSING LOGIC ---

// Render table list of workouts
function renderWorkoutHistory(records) {
  const tbody = document.getElementById("workoutHistoryTableBody");
  tbody.innerHTML = "";

  if (records.length === 0) {
    tbody.innerHTML = `<tr><td colspan="10" style="text-align: center; color: var(--text-muted);">No workouts logged.</td></tr>`;
    return;
  }

  records.forEach(row => {
    const fatigue = parseFloat(row.Fatigue_Score) || 0;
    const score = parseInt(row.Perceived_Recovery_Score) || 0;
    const status = getRecoveryStatus(score);

    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>${row.Date}</td>
      <td style="font-weight: 600;">${row.Workout_Type}</td>
      <td>${row.Distance_km ? parseFloat(row.Distance_km).toFixed(1) : "-"}</td>
      <td>${row.Actual_Pace_min_per_km || "-"}</td>
      <td style="color: var(--text-muted);">${row.Suggested_Pace_min_per_km || "-"}</td>
      <td>${row.Sleep_Hours}h</td>
      <td>
        <span style="color: ${fatigue > 7 ? 'var(--status-fatigue-text)' : 'inherit'}; font-weight: 500;">
          ${fatigue}
        </span>
      </td>
      <td>
        <span class="status-text-${status.class.split('-')[1]}" style="font-weight: 700;">
          ${score}
        </span>
      </td>
      <td>
        <span style="color: ${row.Injury_Flag === 'Yes' ? 'var(--status-fatigue-text)' : 'inherit'}; font-weight: 500;">
          ${row.Injury_Flag === 'Yes' ? row.Injury_Type : 'No'}
        </span>
      </td>
      <td style="font-size: 0.8rem; max-width: 250px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;" title="${row.Runner_Notes || ''}">
        ${row.Runner_Notes || "-"}
      </td>
    `;
    tbody.appendChild(tr);
  });
}

// Render the visual timeline chart (Chart.js)
function renderTimelineChart(records) {
  const ctx = document.getElementById("timelineChart").getContext("2d");

  // Sort ascending by date for timeline graphing
  const sortedRecords = [...records].sort((a, b) => new Date(a.Date) - new Date(b.Date));

  const labels = sortedRecords.map(r => {
    // Format YYYY-MM-DD to MM/DD for visual aesthetics
    const d = new Date(r.Date);
    return isNaN(d.getTime()) ? r.Date : `${d.getMonth() + 1}/${d.getDate()}`;
  });

  if (chartInstance) {
    chartInstance.destroy();
  }

  let dataset = {};

  if (activeChartTab === "recovery") {
    const data = sortedRecords.map(r => parseInt(r.Perceived_Recovery_Score) || 0);
    dataset = {
      label: "Perceived Recovery Score (1-100)",
      data: data,
      borderColor: "#8b5cf6",
      backgroundColor: "rgba(139, 92, 246, 0.1)",
      borderWidth: 3,
      fill: true,
      tension: 0.3,
      pointRadius: 4,
      pointBackgroundColor: "#a78bfa"
    };
  } else if (activeChartTab === "fatigue") {
    const data = sortedRecords.map(r => parseFloat(r.Fatigue_Score) || 0);
    dataset = {
      label: "Fatigue Score (1-10)",
      data: data,
      borderColor: "#ef4444",
      backgroundColor: "rgba(239, 68, 68, 0.1)",
      borderWidth: 3,
      fill: true,
      tension: 0.3,
      pointRadius: 4,
      pointBackgroundColor: "#f87171"
    };
  } else if (activeChartTab === "sleep") {
    const data = sortedRecords.map(r => parseFloat(r.Sleep_Hours) || 0);
    dataset = {
      label: "Sleep Hours (h)",
      data: data,
      borderColor: "#06b6d4",
      backgroundColor: "rgba(6, 182, 212, 0.3)",
      borderWidth: 1,
      type: "bar",
      borderRadius: 4
    };
  } else if (activeChartTab === "mileage") {
    const data = sortedRecords.map(r => r.Distance_km ? parseFloat(r.Distance_km) : 0.0);
    dataset = {
      label: "Running Distance (km)",
      data: data,
      borderColor: "#10b981",
      backgroundColor: "rgba(16, 185, 129, 0.3)",
      borderWidth: 1,
      type: "bar",
      borderRadius: 4
    };
  }

  chartInstance = new Chart(ctx, {
    type: activeChartTab === "sleep" || activeChartTab === "mileage" ? "bar" : "line",
    data: {
      labels: labels,
      datasets: [dataset]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          display: true,
          labels: {
            color: "#f3f4f6",
            font: { family: "Inter", size: 11 }
          }
        }
      },
      scales: {
        x: {
          grid: { color: "rgba(255,255,255,0.03)" },
          ticks: { color: "#9ca3af", font: { family: "Inter", size: 10 } }
        },
        y: {
          grid: { color: "rgba(255,255,255,0.03)" },
          ticks: { color: "#9ca3af", font: { family: "Inter", size: 10 } },
          min: 0,
          max: activeChartTab === "recovery" ? 100 : (activeChartTab === "fatigue" ? 10 : (activeChartTab === "sleep" ? 12 : undefined))
        }
      }
    }
  });
}

// Calculate and render all dashboard metrics cards & alerts
function processDashboardData() {
  const runnerId = currentRunnerId;
  const startDateStr = document.getElementById("filterStartDate").value;
  const endDateStr = document.getElementById("filterEndDate").value;

  if (!runnerId) return;

  const start = new Date(startDateStr).getTime();
  const end = new Date(endDateStr).getTime();

  // Helper inside so chart filtering handles DD-MM-YYYY formats correctly
  const parseLocalDate = (dateStr) => {
    if (!dateStr) return 0;
    const parts = dateStr.split('-');
    if (parts.length === 3 && parts[2].length === 4) {
      return new Date(`${parts[2]}-${parts[1]}-${parts[0]}`).getTime();
    }
    return new Date(dateStr).getTime();
  };

  // Filter history by dates (only for chart + metric cards, not the history table)
  const filteredHistory = currentRunnerHistory.filter(row => {
    const rowTime = parseLocalDate(row.Date);
    return rowTime >= start && rowTime <= end;
  });

  // History table always shows ALL records for this runner (no date filter)
  renderWorkoutHistory(currentRunnerHistory);
  // Chart uses the date-filtered slice
  renderTimelineChart(filteredHistory);

  // Get most recent logged record overall (first in history since sorted desc)
  const mostRecentRecord = currentRunnerHistory[0];

  if (!mostRecentRecord) {
    // Empty state
    document.getElementById("recentWorkoutEmpty").style.display = "block";
    document.getElementById("recentWorkoutDetails").style.display = "none";
    document.getElementById("scoreNumber").textContent = "--";
    document.getElementById("statusLabel").textContent = "No Data";
    document.getElementById("statusLabel").className = "recovery-status-label status-moderate";
    document.getElementById("statusDesc").textContent = "Please log a workout or adjust filters to display metrics.";
    document.getElementById("summarySleep").textContent = "--";
    document.getElementById("summaryFatigue").textContent = "--";
    document.getElementById("summaryInjury").textContent = "--";
    document.getElementById("overtrainingAlert").style.display = "none";
    document.getElementById("injuryAlert").style.display = "none";
    document.getElementById("paceComplianceBox").className = "insight-card card";
    document.getElementById("paceComplianceText").textContent = "No recent training records to analyze.";
    document.getElementById("recommendationText").textContent = "Log workouts daily to generate AI recovery insights.";
    return;
  }

  // --- 1. Recent Activity Card ---
  if (mostRecentRecord.Workout_Type === "Rest") {
    document.getElementById("recentWorkoutType").textContent = "Rest Day";
    document.getElementById("recentWorkoutDist").innerHTML = `0 <span style="font-size: 0.75rem; font-weight: 500;">km</span>`;
    document.getElementById("recentWorkoutCompleted").textContent = "Yes";
    document.getElementById("recentWorkoutPace").textContent = "-";
    document.getElementById("recentWorkoutSuggested").textContent = "-";
  } else {
    document.getElementById("recentWorkoutType").textContent = mostRecentRecord.Workout_Type;
    document.getElementById("recentWorkoutDist").innerHTML = `${parseFloat(mostRecentRecord.Distance_km).toFixed(1)} <span style="font-size: 0.75rem; font-weight: 500;">km</span>`;
    document.getElementById("recentWorkoutCompleted").textContent = mostRecentRecord.Workout_Completed;
    document.getElementById("recentWorkoutPace").textContent = `${mostRecentRecord.Actual_Pace_min_per_km} min/km`;
    document.getElementById("recentWorkoutSuggested").textContent = `${mostRecentRecord.Suggested_Pace_min_per_km} min/km`;
  }
  document.getElementById("recentWorkoutDate").textContent = mostRecentRecord.Date;
  document.getElementById("recentWorkoutEmpty").style.display = "none";
  document.getElementById("recentWorkoutDetails").style.display = "block";

  // --- 2. Recovery Score Card ---
  const score = parseInt(mostRecentRecord.Perceived_Recovery_Score) || 0;
  document.getElementById("scoreNumber").textContent = score;

  const status = getRecoveryStatus(score);
  const statusLbl = document.getElementById("statusLabel");
  statusLbl.textContent = status.label;
  statusLbl.className = `recovery-status-label ${status.class}`;
  document.getElementById("statusDesc").textContent = status.desc;

  // Update SVG Ring animation (circumference is 2 * PI * r = 2 * 3.14159 * 52 = 326.7)
  const offset = 326.7 - (score / 100) * 326.7;
  const scoreRing = document.getElementById("scoreRing");
  scoreRing.style.strokeDashoffset = offset;

  // Set ring color matches level status
  let ringColor = "#8b5cf6"; // base accent
  if (score >= 80) ringColor = "#10b981";
  else if (score >= 60) ringColor = "#06b6d4";
  else if (score >= 40) ringColor = "#f59e0b";
  else if (score >= 20) ringColor = "#f97316";
  else ringColor = "#ef4444";
  scoreRing.style.stroke = ringColor;

  // --- 3. Indicators Summary & Rule Recommendation ---
  document.getElementById("summarySleep").textContent = `${mostRecentRecord.Sleep_Hours}h`;
  document.getElementById("summaryFatigue").textContent = mostRecentRecord.Fatigue_Score;
  document.getElementById("summaryInjury").textContent = mostRecentRecord.Injury_Flag === "Yes" ? mostRecentRecord.Injury_Type : "No";

  // Simple rule recommendation
  const recText = document.getElementById("recommendationText");
  const recCard = document.getElementById("recommendationCard");

  if (mostRecentRecord.Injury_Flag === "Yes") {
    recText.textContent = `Rest completely. Focus on recovery and physical therapy for your ${mostRecentRecord.Injury_Type}.`;
    recCard.className = "insight-card card danger-border";
  } else if (score < 40) {
    recText.textContent = "High training load detected. Rest today or perform a very short, slow active recovery run.";
    recCard.className = "insight-card card warning-border";
  } else if (parseFloat(mostRecentRecord.Sleep_Hours) < 6.5) {
    recText.textContent = "Your sleep was insufficient. Keep intensity low today and focus on getting 8+ hours tonight.";
    recCard.className = "insight-card card warning-border";
  } else {
    recText.textContent = "Physiological markers are stable. You are clear to perform scheduled training sessions.";
    recCard.className = "insight-card card";
  }

  // --- 4. Pace Adherence Analysis ---
  const paceBox = document.getElementById("paceComplianceBox");
  const paceText = document.getElementById("paceComplianceText");

  if (mostRecentRecord.Workout_Type !== "Rest" && mostRecentRecord.Actual_Pace_min_per_km && mostRecentRecord.Suggested_Pace_min_per_km) {
    const actFloat = paceToFloat(mostRecentRecord.Actual_Pace_min_per_km);
    const sugFloat = paceToFloat(mostRecentRecord.Suggested_Pace_min_per_km);

    // Check if actual pace is significantly faster (lower numeric value)
    // Threshold: 0.3 minutes per km (about 18 seconds faster)
    if (actFloat < sugFloat - 0.3) {
      paceBox.className = "insight-card card danger-border";
      paceText.innerHTML = `<span style="color: var(--status-fatigue-text); font-weight: 600;">Workout intensity exceeded recommendation.</span> Actual pace (${mostRecentRecord.Actual_Pace_min_per_km}) was significantly faster than suggested (${mostRecentRecord.Suggested_Pace_min_per_km}). Increased injury & fatigue risk.`;
    } else {
      paceBox.className = "insight-card card";
      paceText.textContent = `Excellent pacing discipline. Actual pace (${mostRecentRecord.Actual_Pace_min_per_km}) matched the suggested coach guidelines of ${mostRecentRecord.Suggested_Pace_min_per_km} min/km safely.`;
    }
  } else {
    paceBox.className = "insight-card card";
    paceText.textContent = "Active Rest Day. No pace analysis is required today.";
  }

  // --- 5. Overtraining Detection ---
  // Criteria:
  // - Fatigue > 7 for multiple consecutive workouts (last 2 workouts in history having fatigue > 7)
  // - OR Sleep Hours < 6 repeatedly (2 or more times in last 5 records)
  // - OR Consecutive Tempo/Interval/Long Runs (2 hard workouts stacked back-to-back in recent logs)
  // - OR Recovery Score trending downward (3 consecutive drops in score)
  let overtrainingDetected = false;
  let overtrainingReason = "";

  if (currentRunnerHistory.length >= 2) {
    // check fatigue
    const fat0 = parseFloat(currentRunnerHistory[0].Fatigue_Score) || 0;
    const fat1 = parseFloat(currentRunnerHistory[1].Fatigue_Score) || 0;
    if (fat0 > 7 && fat1 > 7) {
      overtrainingDetected = true;
      overtrainingReason = "Fatigue Score > 7 for multiple consecutive workouts.";
    }
  }

  if (!overtrainingDetected && currentRunnerHistory.length >= 4) {
    // check sleep
    const recentSleeps = currentRunnerHistory.slice(0, 5).map(r => parseFloat(r.Sleep_Hours) || 0);
    const poorSleepCount = recentSleeps.filter(s => s < 6.0).length;
    if (poorSleepCount >= 2) {
      overtrainingDetected = true;
      overtrainingReason = "Sleep hours have dropped below 6.0 hours repeatedly in recent days.";
    }
  }

  if (!overtrainingDetected && currentRunnerHistory.length >= 2) {
    // Check back to back hard runs
    const t0 = currentRunnerHistory[0].Workout_Type;
    const t1 = currentRunnerHistory[1].Workout_Type;
    const hardTypes = ["Tempo Run", "Interval Run", "Long Run"];
    if (hardTypes.includes(t0) && hardTypes.includes(t1)) {
      overtrainingDetected = true;
      overtrainingReason = "High intensity workouts (Tempo/Interval/Long Run) logged consecutively without a rest recovery day.";
    }
  }

  if (!overtrainingDetected && currentRunnerHistory.length >= 3) {
    // check downward trend
    const s0 = parseInt(currentRunnerHistory[0].Perceived_Recovery_Score) || 0;
    const s1 = parseInt(currentRunnerHistory[1].Perceived_Recovery_Score) || 0;
    const s2 = parseInt(currentRunnerHistory[2].Perceived_Recovery_Score) || 0;
    if (s0 < s1 && s1 < s2) {
      overtrainingDetected = true;
      overtrainingReason = "Perceived Recovery Score is trending steadily downward over consecutive sessions.";
    }
  }

  const otBanner = document.getElementById("overtrainingAlert");
  if (overtrainingDetected) {
    otBanner.style.display = "flex";
    otBanner.querySelector("span").textContent = `Warning: ${overtrainingReason} Please incorporate active rest and recovery protocols.`;
  } else {
    otBanner.style.display = "none";
  }

  // --- 6. Injury Monitoring ---
  const injBanner = document.getElementById("injuryAlert");
  if (mostRecentRecord.Injury_Flag === "Yes") {
    injBanner.style.display = "block";
    document.getElementById("injuryTypeLabel").textContent = mostRecentRecord.Injury_Type;

    // Find all previous dates they were injured in history
    const historicalInjuries = currentRunnerHistory
      .filter(r => r.Injury_Flag === "Yes" && r.Injury_Type !== "None")
      .map(r => r.Date);
    const uniqueDates = [...new Set(historicalInjuries)].slice(1, 4); // get past 3 unique dates

    if (uniqueDates.length > 0) {
      document.getElementById("injuryDetailsText").textContent = `Athlete is sidelined with a ${mostRecentRecord.Injury_Type} injury. Past sidelined logs: ${uniqueDates.join(', ')}.`;
    } else {
      document.getElementById("injuryDetailsText").textContent = `First occurrence of ${mostRecentRecord.Injury_Type} injury logged today. Running restricted.`;
    }

    // Customize recommendations
    const rehab = document.getElementById("injuryRecommendationText");
    if (mostRecentRecord.Injury_Type === "Calf" || mostRecentRecord.Injury_Type === "Shin") {
      rehab.innerHTML = `<strong>Calf/Shin Rehab Plan:</strong> Zero impact running. Apply ice for 15 mins. Focus on gentle straight-leg calf stretches, foam rolling, and low-intensity ankle mobility exercises.`;
    } else if (mostRecentRecord.Injury_Type === "Knee") {
      rehab.innerHTML = `<strong>Knee Rehab Plan:</strong> Complete rest. Avoid deep squats or lunges. Perform isometric quadriceps contractions and light hamstring stretches. Seek coach/physio consult.`;
    } else if (mostRecentRecord.Injury_Type === "Ankle") {
      rehab.innerHTML = `<strong>Ankle Rehab Plan:</strong> R.I.C.E. protocol (Rest, Ice, Compression, Elevation). Focus on gentle spelling of the alphabet with toes to maintain mobility.`;
    } else {
      rehab.innerHTML = `<strong>General Rehab Plan:</strong> Sidelined. Complete rest from running. Focus on soft tissue massage, light hydration, stretching, and active mobility.`;
    }
  } else {
    injBanner.style.display = "none";
  }

  // Populate dynamic dashboard insights list
  const insights = [];
  if (parseFloat(mostRecentRecord.Sleep_Hours) < 7.0) {
    insights.push({ icon: "alert", text: "Sleep debt is high. Prioritize sleep extension to 8h." });
  } else {
    insights.push({ icon: "info", text: "Excellent sleep quality logged recently." });
  }

  if (score < 40) {
    insights.push({ icon: "danger", text: "Critical recovery deficit. Reschedule any planned hard speed sessions." });
  } else if (score >= 80) {
    insights.push({ icon: "info", text: "High adaptive capacity. Body is ready for hard efforts." });
  }

  if (mostRecentRecord.Workout_Type === "Long Run" && completed === "No") {
    insights.push({ icon: "danger", text: "Abandoned workout. Fatigue build-up was too excessive." });
  }

  const listContainer = document.getElementById("insightsList");
  listContainer.innerHTML = "";
  insights.forEach(ins => {
    listContainer.innerHTML += `
      <div class="insight-item">
        <span class="insight-icon ${ins.icon}">${ins.icon === 'info' ? 'i' : '!'}</span>
        <span class="insight-text">${ins.text}</span>
      </div>
    `;
  });
}

// Fetch history of current runner and update
async function updateActiveRunnerData() {
  // Always show the logged-in runner's own data
  const runnerId = currentUser ? currentUser.runnerId : "";
  if (!runnerId) return;

  currentRunnerId = runnerId;
  const history = await dbService.getRunnerHistory(runnerId);
  currentRunnerHistory = history;

  // Auto-set date range to the full span of the runner's data
  if (history.length > 0) {
    const dates = history.map(r => r.Date).sort();
    const earliest = dates[0];
    const latest = dates[dates.length - 1];
    document.getElementById("filterStartDate").value = earliest;
    document.getElementById("filterEndDate").value = latest;
  }

  // Update sidebar level
  document.getElementById("sidebarLevel").textContent = history[0] ? history[0].Runner_Level : currentUser.level;

  processDashboardData();
}

// --- WORKOUT LOGGER FORM HANDLERS ---

// Trigger real-time calculation preview in the form
function updateLoggerPreview() {
  const workoutType = document.getElementById("logWorkoutType").value;
  const sleep = parseFloat(document.getElementById("logSleep").value) || 7.5;
  const fatigue = parseFloat(document.getElementById("logFatigue").value) || 1.0;
  const injury = document.getElementById("logInjuryFlag").value;

  const mockWorkout = {
    Workout_Type: workoutType,
    Sleep_Hours: sleep,
    Fatigue_Score: fatigue,
    Injury_Flag: injury
  };

  const score = calculateRecoveryScore(mockWorkout);
  document.getElementById("previewScore").textContent = score;

  const status = getRecoveryStatus(score);
  const statusLbl = document.getElementById("previewStatus");
  statusLbl.textContent = status.label;
  statusLbl.className = `recovery-status-label ${status.class}`;

  // Preview breakdown details
  const fatigueFactor = fatigue * 5;
  let sleepFactor = 0;
  if (sleep > 8.0) sleepFactor = 5;
  else if (sleep < 6.0) sleepFactor = -10;

  let workoutFactor = 0;
  if (workoutType === "Easy Run") workoutFactor = -5;
  else if (workoutType === "Long Run") workoutFactor = -10;
  else if (workoutType === "Tempo Run") workoutFactor = -12;
  else if (workoutType === "Interval Run") workoutFactor = -15;

  const injuryFactor = injury === "Yes" ? -20 : 0;

  document.getElementById("previewFatigueFactor").textContent = `-${fatigueFactor}`;
  document.getElementById("previewSleepFactor").textContent = sleepFactor >= 0 ? `+${sleepFactor}` : `${sleepFactor}`;
  document.getElementById("previewWorkoutFactor").textContent = `${workoutFactor}`;
  document.getElementById("previewInjuryFactor").textContent = `${injuryFactor}`;
}

// --- DYNAMIC RUNNER FILTER LIST SEEDING ---

async function populateRunnersDropdown() {
  const dropdown = document.getElementById("filterRunnerId");
  const selectedLevel = document.getElementById("filterRunnerLevel").value;

  dropdown.innerHTML = "";

  const runners = await dbService.getAllRunners();

  // Filter runners by level if selected
  const filteredRunners = runners.filter(r => {
    if (selectedLevel === "All") return true;
    return r.level === selectedLevel;
  });

  filteredRunners.forEach(r => {
    const opt = document.createElement("option");
    opt.value = r.id;
    opt.textContent = `${r.id} - ${r.name} (${r.level})`;
    dropdown.appendChild(opt);
  });

  // Default select current logged in user if they are in the list
  if (currentUser && filteredRunners.some(r => r.id === currentUser.runnerId)) {
    dropdown.value = currentUser.runnerId;
  } else if (filteredRunners.length > 0) {
    dropdown.selectedIndex = 0;
  }

  // Update data
  updateActiveRunnerData();
}

// --- APP INITIALIZATION ---

document.addEventListener("DOMContentLoaded", async () => {

  // Set default logging date to today
  document.getElementById("logDate").value = new Date().toISOString().split('T')[0];

  // Try auto init firebase config or seed mock database
  const loaderText = document.getElementById("loadingText");
  try {
    const result = await tryAutoInitFirebase();
    if (result.success) {
      showToast("Connected to Firebase Firestore");
    } else {
      showToast("Running in Mock Mode. CSV preloaded.", "info");
    }
  } catch (e) {
    showToast("Error starting database: " + e.message, "error");
  } finally {
    // Hide loader
    document.getElementById("loadingOverlay").style.opacity = "0";
    setTimeout(() => {
      document.getElementById("loadingOverlay").style.display = "none";
    }, 500);
  }

  // Load configuration inputs if any saved config exists
  const savedConfig = localStorage.getItem("athlete_recovery_firebase_config");
  if (savedConfig) {
    document.getElementById("configJson").value = JSON.stringify(JSON.parse(savedConfig), null, 2);
  }

  // Always show the login page on start (no auto-login)

  // --- BIND AUTH FORM SUBMISSIONS ---

  // Login Form
  document.getElementById("loginForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const runnerId = document.getElementById("loginRunnerId").value.trim().toUpperCase();
    const password = document.getElementById("loginPassword").value;

    const btn = e.target.querySelector("button");
    btn.disabled = true;

    const res = await dbService.login(runnerId, password);
    btn.disabled = false;

    if (res.success) {
      currentUser = res.user;
      showToast(`Welcome back, ${currentUser.name}!`);
      updateAuthUI();
      await updateActiveRunnerData();
      showView("dashboardView");
    } else {
      showToast(res.error, "error");
    }
  });

  // Registration Form
  document.getElementById("registerForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = document.getElementById("registerName").value.trim();
    const runnerId = document.getElementById("registerRunnerId").value.trim().toUpperCase();
    const password = document.getElementById("registerPassword").value;
    const level = document.getElementById("registerLevel").value;
    const age = parseInt(document.getElementById("registerAge").value);
    const weight = parseInt(document.getElementById("registerWeight").value);

    const btn = e.target.querySelector("button");
    btn.disabled = true;

    const res = await dbService.register({
      runnerId, password, name, level, age, weight
    });
    btn.disabled = false;

    if (res.success) {
      currentUser = res.user;
      showToast("Account created successfully!");
      updateAuthUI();
      await updateActiveRunnerData();
      showView("dashboardView");
    } else {
      showToast(res.error, "error");
    }
  });

  // Log Out
  document.getElementById("logoutBtn").addEventListener("click", () => {
    currentUser = null;
    currentRunnerId = "";
    currentRunnerHistory = [];
    clearChatHistory();
    updateAuthUI();
    showToast("Logged out successfully");
  });

  // Toggle Login/Register Panels
  document.getElementById("toRegisterLink").addEventListener("click", (e) => {
    e.preventDefault();
    document.getElementById("loginCard").style.display = "none";
    document.getElementById("registerCard").style.display = "block";
  });

  document.getElementById("toLoginLink").addEventListener("click", (e) => {
    e.preventDefault();
    document.getElementById("registerCard").style.display = "none";
    document.getElementById("loginCard").style.display = "block";
  });

  // --- BIND INTERACTION / FILTER FILTERS ---

  document.getElementById("filterStartDate").addEventListener("change", processDashboardData);
  document.getElementById("filterEndDate").addEventListener("change", processDashboardData);

  // --- BIND NAVIGATION TABS ---

  document.getElementById("navDashboard").addEventListener("click", (e) => {
    e.preventDefault();
    showView("dashboardView");
    if (currentUser) updateActiveRunnerData();
  });

  document.getElementById("navLogWorkout").addEventListener("click", (e) => {
    e.preventDefault();
    showView("logWorkoutView");
    updateLoggerPreview();
  });

  // --- BIND CHART TABS ---

  document.querySelectorAll(".chart-tab-btn").forEach(btn => {
    btn.addEventListener("click", (e) => {
      document.querySelectorAll(".chart-tab-btn").forEach(b => b.classList.remove("active"));
      e.target.classList.add("active");
      activeChartTab = e.target.getAttribute("data-chart");
      renderTimelineChart(currentRunnerHistory);
    });
  });

  // --- BIND WORKOUT LOGGER LIVE PREVIEWS ---

  // Rest day toggles run fields visibility
  document.getElementById("logWorkoutType").addEventListener("change", (e) => {
    const fields = document.getElementById("runSpecificsFields");
    if (e.target.value === "Rest") {
      fields.style.display = "none";
      document.getElementById("logDistance").value = "";
      document.getElementById("logActualPace").value = "";
      document.getElementById("logSuggestedPace").value = "";
    } else {
      fields.style.display = "grid";
    }
    updateLoggerPreview();
  });

  document.getElementById("logSleep").addEventListener("input", updateLoggerPreview);
  document.getElementById("logFatigue").addEventListener("input", updateLoggerPreview);
  document.getElementById("logInjuryFlag").addEventListener("change", (e) => {
    const typeGroup = document.getElementById("injuryTypeGroup");
    if (e.target.value === "Yes") {
      typeGroup.style.display = "block";
    } else {
      typeGroup.style.display = "none";
      document.getElementById("logInjuryType").value = "None";
    }
    updateLoggerPreview();
  });

  // Submit Workout Log
  document.getElementById("workoutLogForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!currentUser) return;

    const type = document.getElementById("logWorkoutType").value;
    const distance = document.getElementById("logDistance").value;
    const actPace = document.getElementById("logActualPace").value;
    const sugPace = document.getElementById("logSuggestedPace").value;
    const sleep = parseFloat(document.getElementById("logSleep").value);
    const fatigue = parseInt(document.getElementById("logFatigue").value);
    const injFlag = document.getElementById("logInjuryFlag").value;
    const injType = document.getElementById("logInjuryType").value;
    const notes = document.getElementById("logNotes").value.trim();
    const date = document.getElementById("logDate").value;

    const score = calculateRecoveryScore({
      Workout_Type: type,
      Sleep_Hours: sleep,
      Fatigue_Score: fatigue,
      Injury_Flag: injFlag
    });

    const workoutData = {
      Date: date,
      Workout_Type: type,
      Distance_km: distance || "",
      Actual_Pace_min_per_km: actPace || "",
      Suggested_Pace_min_per_km: sugPace || "",
      Workout_Completed: type === "Rest" ? "Yes" : "Yes",
      Fatigue_Score: fatigue,
      Sleep_Hours: sleep,
      Perceived_Recovery_Score: score,
      Injury_Flag: injFlag,
      Injury_Type: injFlag === "Yes" ? injType : "None",
      Runner_Notes: notes
    };

    const btn = e.target.querySelector("button[type='submit']");
    btn.disabled = true;

    const res = await dbService.saveWorkout(currentUser.runnerId, workoutData);
    btn.disabled = false;

    if (res.success) {
      showToast("Activity successfully logged!");
      // Reset form and view
      e.target.reset();
      document.getElementById("logDate").value = new Date().toISOString().split('T')[0];
      document.getElementById("runSpecificsFields").style.display = "none";
      document.getElementById("injuryTypeGroup").style.display = "none";

      // Navigate to Dashboard and refresh runner data
      showView("dashboardView");
      await updateActiveRunnerData();
    } else {
      showToast("Error saving workout: " + res.error, "error");
    }
  });

  // --- BIND CONFIG MODAL ACTION ACTIONS ---

  document.getElementById("openConfigBtn").addEventListener("click", () => {
    document.getElementById("configModal").classList.add("active");
  });

  document.getElementById("closeConfigBtn").addEventListener("click", () => {
    document.getElementById("configModal").classList.remove("active");
  });

  document.getElementById("useMockModeBtn").addEventListener("click", () => {
    dbService.setMockMode();
    document.getElementById("configModal").classList.remove("active");
    updateAuthUI();
    populateRunnersDropdown();
    showToast("Reverted to Mock local storage database.", "info");
  });

  document.getElementById("firebaseConfigForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const configStr = document.getElementById("configJson").value.trim();
    if (!configStr) {
      showToast("Please enter a valid Firebase configuration JSON object.", "error");
      return;
    }

    try {
      const config = JSON.parse(configStr);
      const loader = document.getElementById("loadingOverlay");
      loader.style.display = "flex";
      loader.style.opacity = "1";
      document.getElementById("loadingText").textContent = "Connecting to your Firebase project...";

      const res = await initFirebase(config);

      loader.style.opacity = "0";
      setTimeout(() => loader.style.display = "none", 500);
      document.getElementById("configModal").classList.remove("active");

      if (res.success) {
        showToast("Connected to Firebase live database!");
        updateAuthUI();
        await populateRunnersDropdown();
      } else {
        showToast("Firebase connection failed: " + res.error, "error");
      }
    } catch (err) {
      showToast("Invalid JSON formatting: " + err.message, "error");
    }
  });

  // ─── AI CHAT WIRING ────────────────────────────

  const chatBubbleBtn = document.getElementById("chatBubbleBtn");
  const chatPanel = document.getElementById("chatPanel");
  const chatMessages = document.getElementById("chatMessages");
  const chatInput = document.getElementById("chatInput");
  const chatSendBtn = document.getElementById("chatSendBtn");
  const chatApiKeyBanner = document.getElementById("chatApiKeyBanner");
  const chatApiKeyInput = document.getElementById("chatApiKeyInput");
  const chatApiKeySaveBtn = document.getElementById("chatApiKeySaveBtn");
  const chatClearBtn = document.getElementById("chatClearBtn");
  const chatSettingsBtn = document.getElementById("chatSettingsBtn");
  const chatUnreadBadge = document.getElementById("chatUnreadBadge");

  // Build runner context from current live state
  function getRunnerContext() {
    const latest = currentRunnerHistory[0] || null;
    return {
      name: currentUser?.name || "",
      runnerId: currentUser?.runnerId || "",
      level: currentUser?.level || "Beginner",
      recoveryScore: latest ? parseInt(latest.Perceived_Recovery_Score) : null,
      sleepHours: latest ? latest.Sleep_Hours : null,
      fatigueScore: latest ? latest.Fatigue_Score : null,
      injuryFlag: latest ? latest.Injury_Flag : "No",
      injuryType: latest ? latest.Injury_Type : "None",
      lastWorkout: latest ? {
        type: latest.Workout_Type,
        date: latest.Date,
        distance: latest.Distance_km ? `${parseFloat(latest.Distance_km).toFixed(1)} km` : null
      } : null
    };
  }

  // Render a single message bubble
  function appendChatMessage(role, text) {
    const isBot = role === "bot";
    const initials = isBot ? "AI" : (currentUser?.name?.[0] || "U");
    const div = document.createElement("div");
    div.className = `chat-msg ${isBot ? "bot" : "user"}`;
    div.innerHTML = `
      <div class="chat-msg-avatar">${initials}</div>
      <div class="chat-msg-bubble">${text}</div>
    `;
    chatMessages.appendChild(div);
    chatMessages.scrollTop = chatMessages.scrollHeight;
  }

  // Typing indicator
  let typingEl = null;
  function showTyping() {
    typingEl = document.createElement("div");
    typingEl.className = "chat-typing";
    typingEl.innerHTML = `
      <div class="chat-msg-avatar" style="background:linear-gradient(135deg,#8b5cf6,#4f46e5);color:white;width:28px;height:28px;border-radius:8px;display:flex;align-items:center;justify-content:center;font-size:0.75rem;font-weight:700">AI</div>
      <div class="chat-typing-dots"><span></span><span></span><span></span></div>
    `;
    chatMessages.appendChild(typingEl);
    chatMessages.scrollTop = chatMessages.scrollHeight;
  }
  function hideTyping() { if (typingEl) { typingEl.remove(); typingEl = null; } }

  // API key banner visibility
  function refreshApiKeyBanner() {
    chatApiKeyBanner.style.display = hasApiKey() ? "none" : "block";
  }

  // Welcome state
  function showChatWelcome() {
    chatMessages.innerHTML = `
      <div class="chat-welcome">
        <span class="chat-welcome-icon">🤖</span>
        <strong>RecoverAI Coach</strong>
        Ask me anything about nutrition, recovery, injury rehab, or your training. I already know your current stats!
      </div>
    `;
  }

  showChatWelcome();
  refreshApiKeyBanner();

  // Toggle chat panel
  chatBubbleBtn.addEventListener("click", () => {
    chatPanelOpen = !chatPanelOpen;
    chatPanel.classList.toggle("open", chatPanelOpen);
    chatBubbleBtn.classList.toggle("open", chatPanelOpen);
    document.getElementById("chatBubbleIcon").style.display = chatPanelOpen ? "none" : "block";
    document.getElementById("chatCloseIcon").style.display = chatPanelOpen ? "block" : "none";
    chatUnreadBadge.style.display = "none";
    refreshApiKeyBanner();
    if (chatPanelOpen) chatInput.focus();
  });

  // Save API key
  chatApiKeySaveBtn.addEventListener("click", () => {
    const key = chatApiKeyInput.value.trim();
    if (!key || !key.startsWith("sk-")) {
      showToast("Enter a valid OpenAI key (starts with sk-)", "error");
      return;
    }
    saveApiKey(key);
    chatApiKeyInput.value = "";
    refreshApiKeyBanner();
    showToast("API key saved! AI Coach is ready. 🚀");
  });

  // Toggle key banner from settings icon
  chatSettingsBtn.addEventListener("click", () => {
    chatApiKeyBanner.style.display =
      chatApiKeyBanner.style.display === "none" || chatApiKeyBanner.style.display === "" ? "block" : "none";
  });

  // Clear chat button
  chatClearBtn.addEventListener("click", () => {
    clearChatHistory();
    showChatWelcome();
    showToast("Chat history cleared", "info");
  });

  // Core send handler
  async function handleSend(messageText) {
    const text = messageText || chatInput.value.trim();
    if (!text) return;

    if (!hasApiKey()) {
      chatApiKeyBanner.style.display = "block";
      showToast("Add your OpenAI key first", "error");
      return;
    }

    // Remove welcome card
    const welcome = chatMessages.querySelector(".chat-welcome");
    if (welcome) welcome.remove();

    appendChatMessage("user", text);
    chatInput.value = "";
    chatInput.style.height = "auto";
    chatSendBtn.disabled = true;
    showTyping();

    try {
      const reply = await sendMessage(text, getRunnerContext());
      hideTyping();
      appendChatMessage("bot", reply);
      if (!chatPanelOpen) chatUnreadBadge.style.display = "flex";
    } catch (err) {
      hideTyping();
      if (err.message === "NO_API_KEY") {
        chatApiKeyBanner.style.display = "block";
        appendChatMessage("bot", "⚠️ Please enter your OpenAI API key above to activate me!");
      } else {
        appendChatMessage("bot", `❌ Error: ${err.message}`);
        showToast("AI error: " + err.message, "error");
      }
    } finally {
      chatSendBtn.disabled = false;
    }
  }

  // Send via button
  chatSendBtn.addEventListener("click", () => handleSend());

  // Send on Enter (Shift+Enter = newline)
  chatInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); handleSend(); }
  });

  // Auto-resize textarea
  chatInput.addEventListener("input", () => {
    chatInput.style.height = "auto";
    chatInput.style.height = Math.min(chatInput.scrollHeight, 100) + "px";
  });

  // Quick action chips
  document.querySelectorAll(".chat-quick-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      const action = QUICK_ACTIONS.find(a => a.id === btn.dataset.action);
      if (!action) return;
      if (!chatPanelOpen) {
        chatPanelOpen = true;
        chatPanel.classList.add("open");
        chatBubbleBtn.classList.add("open");
        document.getElementById("chatBubbleIcon").style.display = "none";
        document.getElementById("chatCloseIcon").style.display = "block";
      }
      handleSend(action.prompt);
    });
  });

});
