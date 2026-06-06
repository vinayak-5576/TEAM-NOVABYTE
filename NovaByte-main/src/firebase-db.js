/**
 * LocalStorage Database Service for athlete recovery (CSV backed MVP)
 */

function parseSortDate(dateStr) {
  if (!dateStr) return 0;
  const parts = dateStr.split('-');
  if (parts.length === 3 && parts[2].length === 4) {
    return new Date(`${parts[2]}-${parts[1]}-${parts[0]}`).getTime();
  }
  return new Date(dateStr).getTime();
}

const USERS_KEY = "athlete_recovery_users";
const WORKOUTS_KEY = "athlete_recovery_workouts";

export const dbService = {
  getMode() {
    return "Local CSV (Mock)";
  },

  parseCSV(text) {
    const lines = text.split('\n');
    if (lines.length === 0) return [];

    const headers = lines[0].split(',').map(h => h.trim().replace(/^"|"$/g, ''));
    const rows = [];

    for (let i = 1; i < lines.length; i++) {
      const line = lines[i];
      if (!line.trim()) continue;

      const values = [];
      let insideQuotes = false;
      let currentValue = '';

      for (let j = 0; j < line.length; j++) {
        const char = line[j];
        if (char === '"') {
          insideQuotes = !insideQuotes;
        } else if (char === ',' && !insideQuotes) {
          values.push(currentValue.trim());
          currentValue = '';
        } else {
          currentValue += char;
        }
      }
      values.push(currentValue.trim());

      const row = {};
      headers.forEach((header, idx) => {
        let val = values[idx] ? values[idx].replace(/^"|"$/g, '') : '';
        row[header] = val;
      });
      rows.push(row);
    }
    return rows;
  },

  async seedFromCSV() {
    try {
      const workouts = localStorage.getItem(WORKOUTS_KEY);
      const users = localStorage.getItem(USERS_KEY);

      if (workouts && users) {
        console.log("Mock database already seeded.");
        return { success: true };
      }

      console.log("Seeding mock database from athlete_recovery_dataset.csv...");
      const response = await fetch('/athlete_recovery_dataset.csv');
      if (!response.ok) {
        throw new Error("Failed to fetch athlete_recovery_dataset.csv");
      }
      const csvText = await response.text();
      const records = this.parseCSV(csvText);

      localStorage.setItem(WORKOUTS_KEY, JSON.stringify(records));

      const defaultUsers = {};
      const uniqueRunners = new Set();

      records.forEach(row => {
        const runnerId = row.Runner_ID;
        if (runnerId && !uniqueRunners.has(runnerId)) {
          uniqueRunners.add(runnerId);
          const numId = parseInt(runnerId.replace(/\D/g, '')) || 0;
          defaultUsers[runnerId] = {
            runnerId: runnerId,
            name: `Runner ${String(numId).padStart(2, '0')}`,
            password: runnerId,
            level: row.Runner_Level || "Beginner",
            age: 20 + (numId % 20),
            weight: 60 + (numId % 25),
          };
        }
      });

      localStorage.setItem(USERS_KEY, JSON.stringify(defaultUsers));
      console.log(`Successfully seeded ${records.length} workouts and ${Object.keys(defaultUsers).length} default runner accounts!`);
      return { success: true };
    } catch (error) {
      console.error("Error seeding mock database from CSV:", error);
      return { success: false, error: error.message };
    }
  },

  getUsers() {
    return JSON.parse(localStorage.getItem(USERS_KEY)) || {};
  },

  saveUsers(users) {
    localStorage.setItem(USERS_KEY, JSON.stringify(users));
  },

  getWorkouts() {
    return JSON.parse(localStorage.getItem(WORKOUTS_KEY)) || [];
  },

  saveWorkouts(workouts) {
    localStorage.setItem(WORKOUTS_KEY, JSON.stringify(workouts));
  },

  login(runnerId, password) {
    const users = this.getUsers();
    const user = users[runnerId];
    if (user && user.password === password) {
      return { success: true, user: { ...user, password: undefined } };
    }
    return { success: false, error: "Invalid Runner ID or password." };
  },

  register(userData) {
    const users = this.getUsers();
    if (users[userData.runnerId]) {
      return { success: false, error: "Runner ID already registered." };
    }
    users[userData.runnerId] = userData;
    this.saveUsers(users);
    return { success: true, user: { ...userData, password: undefined } };
  },

  saveWorkout(runnerId, workout) {
    const workouts = this.getWorkouts();
    const users = this.getUsers();
    const user = users[runnerId];
    const userLevel = user ? user.level : "Beginner";

    const newRecord = {
      Runner_ID: runnerId,
      Runner_Level: userLevel,
      Date: workout.Date || new Date().toISOString().split('T')[0],
      Workout_Type: workout.Workout_Type,
      Distance_km: workout.Distance_km || "",
      Actual_Pace_min_per_km: workout.Actual_Pace_min_per_km || "",
      Suggested_Pace_min_per_km: workout.Suggested_Pace_min_per_km || "",
      Workout_Completed: workout.Workout_Completed || "Yes",
      Fatigue_Score: String(workout.Fatigue_Score),
      Sleep_Hours: String(workout.Sleep_Hours),
      Perceived_Recovery_Score: String(workout.Perceived_Recovery_Score),
      Injury_Flag: workout.Injury_Flag,
      Injury_Type: workout.Injury_Type || "None",
      Runner_Notes: workout.Runner_Notes || ""
    };

    workouts.unshift(newRecord);
    this.saveWorkouts(workouts);
    return { success: true, record: newRecord };
  },

  getRunnerHistory(runnerId) {
    const workouts = this.getWorkouts();
    return workouts
      .filter(w => w.Runner_ID === runnerId)
      .sort((a, b) => parseSortDate(b.Date) - parseSortDate(a.Date));
  },

  getAllRunners() {
    const users = this.getUsers();
    return Object.values(users).map(u => ({ id: u.runnerId, name: u.name, level: u.level }));
  }
};
